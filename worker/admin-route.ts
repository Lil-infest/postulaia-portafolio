import { ADMIN_PATH } from '../shared/admin.ts'
import { readDashboard } from './admin-dashboard.ts'
import { dailyBudget } from './budget.ts'
import type { CreditSettings } from './credits-route.ts'
import { demoEnabled, digest, sameOrigin } from './demo-session.ts'

const cookieName = 'postulaia_admin'
const sessionSeconds = 3600
const tokenPattern = /^[a-f0-9]{64}$/u

function reply(data: unknown, status = 200, cookie?: string) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (cookie) headers.set('Set-Cookie', cookie)
  return Response.json(data, { status, headers })
}

function cookieHeader(request: Request, token: string, maxAge: number) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `${cookieName}=${token}; Path=${ADMIN_PATH}; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`
}

export async function adminRoute(request: Request, settings: CreditSettings) {
  const db = settings.CR04_DB
  if (!db || settings.CR04_MODE !== 'simulated' || !demoEnabled(request, settings.CR07_MODE)) {
    return reply({ error: 'disabled' }, 503)
  }
  const command = new URL(request.url).pathname.slice(ADMIN_PATH.length)
  if (request.method === 'POST' && !sameOrigin(request)) return reply({ error: 'forbidden' }, 403)
  try {
    if (request.method === 'POST' && command === 'login') {
      const code = request.headers.get('X-Admin-Code')
      if (!code || !tokenPattern.test(code)) return reply({ error: 'unauthorized' }, 401)
      const token = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '')
      const authorized = await db.prepare(`UPDATE admin_access
        SET token_hash = ?1, kind = 'session', expires_at = unixepoch() + ?2
        WHERE slot = 1 AND kind = 'code' AND token_hash = ?3 AND expires_at > unixepoch()
        RETURNING slot`).bind(await digest(token), sessionSeconds, await digest(code)).first()
      if (!authorized) return reply({ error: 'unauthorized' }, 401)
      return reply({ ok: true }, 200, cookieHeader(request, token, sessionSeconds))
    }
    const token = request.headers.get('Cookie')?.split(';').map(part => part.trim())
      .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
    if (!token || !tokenPattern.test(token)) return reply({ error: 'unauthorized' }, 401)
    const hash = await digest(token)
    const activeSession = `slot = 1 AND kind = 'session' AND token_hash = ? AND expires_at > unixepoch()`
    if (request.method === 'POST' && command === 'logout') {
      await db.prepare(`DELETE FROM admin_access WHERE ${activeSession}`).bind(hash).run()
      return reply({ ok: true }, 200, cookieHeader(request, '', 0))
    }
    if (request.method !== 'GET' || command !== 'dashboard') return reply({ error: 'not_found' }, 404)
    if (!await db.prepare(`SELECT slot FROM admin_access WHERE ${activeSession}`).bind(hash).first()) {
      return reply({ error: 'unauthorized' }, 401)
    }
    return reply(await readDashboard(db, new Date().toISOString().slice(0, 10),
      dailyBudget(settings.CR05_DAILY_NEURONS)))
  } catch {
    return reply({ error: 'storage_unavailable' }, 503)
  }
}
