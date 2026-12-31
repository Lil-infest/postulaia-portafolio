import type { Scope } from '../shared/demo.ts'

export type DemoSession = { token_hash: string; user_id: string; scope: Scope }
const cookie = 'postulaia_demo'
const duration = 3600

export function isLoopback(request: Request) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname)
}

export function demoEnabled(request: Request, mode?: string) {
  return mode === 'demo' && isLoopback(request)
}

export function sameOrigin(request: Request) {
  return request.headers.get('Origin') === new URL(request.url).origin
}

export async function digest(token: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

function cookieHeader(request: Request, token: string, maxAge: number) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return cookie + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + secure
}

export async function readDemoSession(request: Request, db: D1Database) {
  const value = request.headers.get('Cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1)
  if (!value || !/^[a-f0-9]{64}$/u.test(value)) return null
  return db.prepare(`SELECT token_hash, user_id, scope FROM demo_sessions
    WHERE token_hash = ? AND expires_at > unixepoch()`).bind(await digest(value)).first<DemoSession>()
}

export async function openDemoSession(request: Request, db: D1Database, scope: Scope, previous: DemoSession | null) {
  const token = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '')
  const hash = await digest(token)
  await db.batch([
    db.prepare('DELETE FROM demo_sessions WHERE expires_at <= unixepoch() OR token_hash = ?')
      .bind(previous?.token_hash ?? ''),
    db.prepare('INSERT INTO demo_sessions VALUES (?, ?, ?, unixepoch() + ?)').bind(
      hash, scope === 'personal' ? 'alice' : 'bruno', scope, duration),
  ])
  return cookieHeader(request, token, duration)
}

export async function closeDemoSession(request: Request, db: D1Database, session: DemoSession | null) {
  if (session) await db.prepare('DELETE FROM demo_sessions WHERE token_hash = ?').bind(session.token_hash).run()
  return cookieHeader(request, '', 0)
}
