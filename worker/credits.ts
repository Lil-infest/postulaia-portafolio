import type { Report } from '../shared/advanced.ts'
import type { DemoDetails, Scope } from '../shared/demo.ts'
import type { consumption } from './metrics.ts'
import { DAILY_ANALYSIS_LIMIT, DEFAULT_DAILY_NEURONS, RESERVED_NEURONS, reconcileStatement } from './budget.ts'

export type AnalysisRequest = {
  id: string
  account_id: string
  status: 'reserved' | 'consumed' | 'refunded'
  score_json: string | null
  error_category: string | null
  demo_details_json: string | null
}
export type UsageMetrics = ReturnType<typeof consumption>

export const eligibleAccount = `SELECT account.id, account.available
  FROM credit_accounts AS account
  LEFT JOIN institution_memberships AS membership
    ON membership.institution_id = account.institution_id
    AND membership.user_id = ?1 AND membership.active = 1 AND membership.is_default = 1
  WHERE (?2 = 'personal' AND account.user_id = ?1)
    OR (?2 = 'institutional' AND membership.user_id IS NOT NULL)`

const admission = `SELECT account.*,
  EXISTS (SELECT 1 FROM analysis_requests WHERE user_id = ?1 AND status = 'reserved') AS busy,
  (SELECT count(*) FROM analysis_budget b JOIN analysis_requests r ON r.id = b.request_id
    WHERE r.user_id = ?1 AND b.period_utc = ?3) AS daily,
  coalesce((SELECT sum(accounted_neurons) FROM analysis_budget WHERE period_utc = ?3), 0) AS used
  FROM (${eligibleAccount}) AS account`
const analysisFields = 'id, account_id, status, score_json, error_category, demo_details_json'

type AccountCheck = { id: string; available: number; busy: number; daily: number; used: number }

export async function reserveCredit(db: D1Database, userId: string, scope: Scope, key: string,
  limit = DEFAULT_DAILY_NEURONS, now = new Date()) {
  const period = now.toISOString().slice(0, 10)
  const requestId = crypto.randomUUID()
  const [insert, , eligible, previous] = await db.batch<AnalysisRequest | AccountCheck>([
    db.prepare(`WITH eligible AS (${admission})
      INSERT INTO analysis_requests (id, user_id, account_id, idempotency_key)
      SELECT ?4, ?1, id, ?5 FROM eligible
      WHERE available >= 1 AND busy = 0 AND daily < ?6 AND used + ?7 <= ?8
      ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING id`)
      .bind(userId, scope, period, requestId, key, DAILY_ANALYSIS_LIMIT, RESERVED_NEURONS, limit),
    db.prepare(`INSERT INTO analysis_budget (request_id, period_utc, reserved_neurons)
      SELECT id, ?2, ?3 FROM analysis_requests WHERE id = ?1`).bind(requestId, period, RESERVED_NEURONS),
    db.prepare(admission).bind(userId, scope, period),
    db.prepare(`SELECT ${analysisFields} FROM analysis_requests
      WHERE user_id = ?1 AND idempotency_key = ?2`).bind(userId, key),
  ])
  const account = eligible.results[0] as AccountCheck | undefined
  const analysis = previous.results[0] as AnalysisRequest | undefined
  if (!account) return { kind: 'forbidden' } as const
  if (!analysis) {
    if (account.available < 1) return { kind: 'insufficient' } as const
    if (account.busy) return { kind: 'busy' } as const
    if (account.daily >= DAILY_ANALYSIS_LIMIT) return { kind: 'daily_limit' } as const
    return { kind: 'budget_limit' } as const
  }
  if (analysis.account_id !== account.id) return { kind: 'conflict' } as const
  return { kind: insert.results.length === 1 ? 'created' : 'replay', analysis } as const
}

type Outcome = { score: Report['score']; error: null; details?: DemoDetails } | { score: null; error: string }

export async function settleCredit(db: D1Database, userId: string, analysis: AnalysisRequest, outcome: Outcome,
  metric: UsageMetrics & { model: string; promptVersion: string; latencyMs: number }) {
  const status = outcome.error === null ? 'consumed' : 'refunded'
  const identity = [analysis.id, userId, analysis.account_id] as const
  const [, , , existing] = await db.batch<AnalysisRequest>([
    db.prepare(`UPDATE analysis_requests
      SET status = ?4, score_json = ?5, error_category = ?6, demo_details_json = ?7, settled_at = CURRENT_TIMESTAMP
      WHERE id = ?1 AND user_id = ?2 AND account_id = ?3 AND status = 'reserved'`)
      .bind(...identity, status, outcome.score === null ? null : JSON.stringify(outcome.score), outcome.error,
        'details' in outcome && outcome.details ? JSON.stringify(outcome.details) : null),
    db.prepare(`INSERT INTO analysis_metrics (request_id, model, prompt_version, source, latency_ms,
        input_tokens, output_tokens, total_tokens, reasoning_tokens, neurons, theoretical_usd)
      SELECT id, ?5, ?6, 'simulada', ?7, ?8, ?9, ?10, ?11, ?12, ?13 FROM analysis_requests
      WHERE id = ?1 AND user_id = ?2 AND account_id = ?3 AND status = ?4
      ON CONFLICT (request_id) DO NOTHING`).bind(...identity, status, metric.model, metric.promptVersion,
      metric.latencyMs, metric.inputTokens, metric.outputTokens, metric.totalTokens, metric.reasoningTokens,
      metric.neurons, metric.theoreticalUsd),
    reconcileStatement(db, analysis.id, metric.neurons, userId, analysis.account_id, status),
    db.prepare(`SELECT ${analysisFields} FROM analysis_requests
      WHERE id = ?1 AND user_id = ?2 AND account_id = ?3`).bind(...identity),
  ])
  return existing.results[0]
}
