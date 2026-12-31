import { eligibleAccount } from './credits.ts'
import type { CreditSettings } from './credits-route.ts'
import { closeDemoSession, demoEnabled, openDemoSession, readDemoSession, sameOrigin } from './demo-session.ts'

export const DEMO_PATH = '/api/development/demo/'

function reply(data: unknown, status = 200, cookie?: string) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (cookie) headers.set('Set-Cookie', cookie)
  return Response.json(data, { status, headers })
}

export async function demoRoute(request: Request, settings: CreditSettings) {
  const db = settings.CR04_DB
  if (settings.CR04_MODE !== 'simulated' || !db || !demoEnabled(request, settings.CR06_MODE)) {
    return reply({ error: 'disabled' }, 503)
  }
  const command = new URL(request.url).pathname.slice(DEMO_PATH.length)
  if (request.method === 'POST' && !sameOrigin(request)) return reply({ error: 'forbidden' }, 403)
  try {
    const session = await readDemoSession(request, db)
    if (request.method === 'GET' && command === 'session') {
      if (!session) return reply({ session: null })
      const account = await db.prepare(eligibleAccount).bind(session.user_id, session.scope).first<{ available: number }>()
      if (!account) return reply({ error: 'no_account' }, 403)
      return reply({ session: { scope: session.scope, available: account.available } })
    }
    if (request.method !== 'POST') return reply({ error: 'not_found' }, 404)
    if (command === 'personal' || command === 'institutional') {
      return reply({ ok: true }, 201, await openDemoSession(request, db, command, session))
    }
    if (command === 'logout') return reply({ ok: true }, 200, await closeDemoSession(request, db, session))
    if (command !== 'purchase' && command !== 'reward') return reply({ error: 'not_found' }, 404)
    if (!session) return reply({ error: 'unauthorized' }, 401)
    if (session.scope !== 'personal') return reply({ error: 'forbidden' }, 403)
    const key = request.headers.get('Idempotency-Key')
    if (!key || !/^[a-zA-Z0-9_-]{1,100}$/u.test(key)) return reply({ error: 'invalid_input' }, 400)
    const [insert, prior, balance] = await db.batch<{ kind: string; available: number }>([
      db.prepare(`INSERT INTO demo_credit_awards (id, user_id, account_id, idempotency_key, kind, period_utc)
        SELECT ?1, ?2, a.id, ?3, ?4, date('now') FROM credit_accounts a
        JOIN demo_sessions s ON s.token_hash = ?5 AND s.user_id = a.user_id
          AND s.scope = 'personal' AND s.expires_at > unixepoch()
        WHERE a.user_id = ?2 ON CONFLICT DO NOTHING RETURNING kind`)
        .bind(crypto.randomUUID(), session.user_id, key, command, session.token_hash),
      db.prepare('SELECT kind FROM demo_credit_awards WHERE user_id = ? AND idempotency_key = ?')
        .bind(session.user_id, key),
      db.prepare('SELECT available FROM credit_accounts WHERE user_id = ?').bind(session.user_id),
    ])
    if (!prior.results[0]) return reply({ error: 'demo_limit' }, 429)
    if (prior.results[0].kind !== command) return reply({ error: 'idempotency_conflict' }, 409)
    return reply({ available: balance.results[0].available, repeated: insert.results.length === 0 })
  } catch {
    return reply({ error: 'storage_unavailable' }, 503)
  }
}
