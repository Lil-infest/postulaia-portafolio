import { MODEL_MAX_CONTEXT_TOKENS, MODEL_MAX_OUTPUT_TOKENS } from './provider.ts'

export const DEFAULT_DAILY_NEURONS = 8000
export const DAILY_ANALYSIS_LIMIT = 5
// Los máximos se suman por separado para sobreestimar el costo de una petición.
export const RESERVED_NEURONS = Math.ceil(
  (MODEL_MAX_CONTEXT_TOKENS * 18_182 + MODEL_MAX_OUTPUT_TOKENS * 27_273) / 1_000_000,
)

export function dailyBudget(value?: string) {
  if (value === undefined) return DEFAULT_DAILY_NEURONS
  if (!/^\d+$/u.test(value) || !Number.isSafeInteger(Number(value))) throw new Error('invalid_daily_budget')
  return Number(value)
}

export function reconcileStatement(db: D1Database, requestId: string, neurons: number | null,
  userId?: string, accountId?: string, status?: string) {
  const observed = neurons !== null && Number.isFinite(neurons) && neurons >= 0 && neurons <= 1_000_000_000
    ? neurons : null
  return db.prepare(`UPDATE analysis_budget SET actual_neurons = ?2
    WHERE request_id = ?1 AND ?2 IS NOT NULL AND actual_neurons IS NULL
      AND EXISTS (SELECT 1 FROM analysis_requests WHERE id = ?1 AND status <> 'reserved'
        AND (?3 IS NULL OR (user_id = ?3 AND account_id = ?4 AND status = ?5)))
    RETURNING request_id`).bind(requestId, observed, userId ?? null, accountId ?? null, status ?? null)
}

// Operación interna para una medición confiable recibida después del cierre.
export async function reconcileBudget(db: D1Database, requestId: string, neurons: number) {
  return (await reconcileStatement(db, requestId, neurons).all()).results.length === 1
}
