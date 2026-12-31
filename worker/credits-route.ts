import { documents, offlineProvider } from '../demo/fixture.ts'
import { makeReport } from './analysis.ts'
import { reserveCredit, settleCredit } from './credits.ts'
import type { AnalysisRequest } from './credits.ts'
import type { DemoDetails } from '../shared/demo.ts'
import { demoEnabled, readDemoSession, sameOrigin } from './demo-session.ts'
import { consumption } from './metrics.ts'
import { PROMPT_VERSION } from './prompt.ts'
import type { Provider } from './provider.ts'
import { dailyBudget } from './budget.ts'

export type CreditSettings = {
  CR04_DB?: D1Database
  CR04_MODE?: string
  CR04_ALICE_TOKEN?: string
  CR04_BRUNO_TOKEN?: string
  CR05_DAILY_NEURONS?: string
  CR06_MODE?: string
  CR07_MODE?: string
}

function json(data: unknown, status: number) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

function responseFor(analysis: AnalysisRequest) {
  return json({
    requestId: analysis.id,
    status: analysis.status,
    score: analysis.score_json === null ? null : JSON.parse(analysis.score_json),
    error: analysis.error_category,
    details: analysis.demo_details_json === null ? null : JSON.parse(analysis.demo_details_json),
  }, analysis.status === 'reserved' ? 202 : 200)
}

function identify(header: string | null, settings: CreditSettings) {
  const { CR04_ALICE_TOKEN: alice, CR04_BRUNO_TOKEN: bruno } = settings
  if (alice && alice === bruno) return null
  if (alice && alice.length >= 32 && header === 'Bearer ' + alice) return 'alice'
  if (bruno && bruno.length >= 32 && header === 'Bearer ' + bruno) return 'bruno'
  return null
}

async function hasBody(request: Request) {
  const reader = request.body?.getReader()
  if (!reader) return false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return false
      if (value.byteLength > 0) {
        await reader.cancel()
        return true
      }
    }
  } finally {
    reader.releaseLock()
  }
}

export const CREDIT_PATH = '/api/development/credits/'

export function createCreditRoute(provider: Provider = offlineProvider, now = () => new Date(),
  log: (event: object) => void = console.info) {
  return async (request: Request, settings: CreditSettings) => {
    const scope = new URL(request.url).pathname.slice(CREDIT_PATH.length)
    if (scope !== 'personal' && scope !== 'institutional') return json({ error: 'not_found' }, 404)
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
    const db = settings.CR04_DB
    async function blocked(reason: string, status: number) {
      log({ event: 'blocked', reason, status })
      if (db && reason !== 'disabled' && demoEnabled(request, settings.CR07_MODE)) {
        try {
          await db.prepare(`INSERT INTO analysis_block_counts (period_utc, blocked) VALUES (?, 1)
            ON CONFLICT(period_utc) DO UPDATE SET blocked = blocked + 1`)
            .bind(now().toISOString().slice(0, 10)).run()
        } catch {
          log({ event: 'monitoring_unavailable' })
        }
      }
      return json({ error: reason }, status)
    }
    if (settings.CR04_MODE !== 'simulated' || !db || provider.source !== 'simulada') {
      return blocked('disabled', 503)
    }
    const key = request.headers.get('Idempotency-Key')
    let requestId: string | undefined
    try {
      let user: string | null = identify(request.headers.get('Authorization'), settings)
      if (!user && demoEnabled(request, settings.CR06_MODE) && sameOrigin(request)) {
        const session = await readDemoSession(request, db)
        if (session && session.scope !== scope) return blocked('no_account', 403)
        user = session?.user_id ?? null
      }
      if (!user) return blocked('unauthorized', 401)
      if (!key || !/^[a-zA-Z0-9_-]{1,100}$/u.test(key)) return blocked('invalid_input', 400)
      if (await hasBody(request)) return blocked('invalid_input', 400)
      const reservation = await reserveCredit(db, user, scope, key, dailyBudget(settings.CR05_DAILY_NEURONS), now())
      switch (reservation.kind) {
        case 'forbidden': return blocked('no_account', 403)
        case 'insufficient': return blocked('insufficient_credits', 402)
        case 'conflict': return blocked('idempotency_conflict', 409)
        case 'busy': return blocked('inference_in_progress', 429)
        case 'daily_limit': return blocked('daily_analysis_limit', 429)
        case 'budget_limit': return blocked('daily_budget_limit', 429)
        case 'replay':
          log({ event: 'blocked', reason: 'duplicate', requestId: reservation.analysis.id })
          return responseFor(reservation.analysis)
      }

      requestId = reservation.analysis.id
      const started = Date.now()
      let usage: unknown
      let score = null
      let details: DemoDetails | undefined
      let error: string | null = 'provider_unavailable'
      try {
        const output = await provider.infer(documents)
        usage = output.usage
        error = 'invalid_output'
        if (output.text && output.text.length <= 48_000) {
          const report = makeReport(JSON.parse(output.text), documents, provider.source)
          if (report.score.status === 'evaluado') {
            score = report.score
            details = {
              strengths: report.strengths,
              gaps: report.gaps,
              questions: report.requirements.map(req => req.match === 'demostrada'
                ? `¿Qué problema resolviste con ${req.name} y cómo mediste el resultado?`
                : `¿Qué experiencia puedes documentar con ${req.name} y qué practicarías para reforzarla?`),
            }
            error = null
          } else {
            error = 'insufficient_evidence'
          }
        }
      } catch {
        // Solo se guarda la categoría controlada, incluso si el proveedor devuelve datos sensibles.
      }
      const result = await settleCredit(db, user, reservation.analysis,
        score ? { score, error: null, details } : { score: null, error: error ?? 'invalid_output' },
        { ...consumption(usage), model: provider.model, promptVersion: PROMPT_VERSION, latencyMs: Date.now() - started })
      if (!result) throw new Error('settlement_missing')
      return responseFor(result)
    } catch {
      if (!requestId) return blocked('storage_unavailable', 503)
      log({ event: 'failed', reason: 'storage_unavailable', requestId })
      return json({ error: 'storage_unavailable' }, 503)
    }
  }
}
