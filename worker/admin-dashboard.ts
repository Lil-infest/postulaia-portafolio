import type { Dashboard } from '../shared/admin.ts'

export async function readDashboard(db: D1Database, budgetDay: string, budgetLimit: number) {
  return db.prepare(`WITH
    requests AS (
      SELECT count(*) FILTER (WHERE r.status = 'consumed') AS succeeded,
        count(*) FILTER (WHERE r.status = 'refunded') AS failed,
        count(*) FILTER (WHERE r.status = 'reserved') AS pending,
        count(*) FILTER (WHERE a.institution_id IS NOT NULL AND r.status = 'consumed') AS institutionalSucceeded,
        count(*) FILTER (WHERE a.institution_id IS NOT NULL AND r.status = 'refunded') AS institutionalFailed,
        count(*) FILTER (WHERE a.institution_id IS NOT NULL AND r.status = 'reserved') AS institutionalPending
      FROM analysis_requests r JOIN credit_accounts a ON a.id = r.account_id
    ), metrics AS (
      SELECT count(*) AS samples, sum(input_tokens) AS inputTokens, count(input_tokens) AS inputSamples,
        sum(output_tokens) AS outputTokens, count(output_tokens) AS outputSamples,
        sum(total_tokens) AS totalTokens, count(total_tokens) AS totalSamples,
        sum(neurons) AS neurons, count(neurons) AS neuronSamples, avg(latency_ms) AS latencyMs,
        sum(theoretical_usd) AS theoreticalUsd, count(theoretical_usd) AS costSamples
      FROM analysis_metrics WHERE source = 'simulada'
    ), budget AS (
      SELECT coalesce(sum(reserved_neurons) FILTER (WHERE actual_neurons IS NULL), 0) AS reserved,
        sum(accounted_neurons) FILTER (WHERE actual_neurons IS NOT NULL) AS consumed,
        max(0, ?2 - coalesce(sum(accounted_neurons), 0)) AS available
      FROM analysis_budget WHERE period_utc = ?1
    ), accounts AS (
      SELECT sum(available) AS credits, count(institution_id) AS institutions,
        sum(available) FILTER (WHERE institution_id IS NOT NULL) AS institutionalCredits
      FROM credit_accounts
    ), transactions AS (
      SELECT count(*) FILTER (WHERE kind = 'grant') AS grants,
        count(*) FILTER (WHERE kind = 'reserve') AS reservations,
        count(*) FILTER (WHERE kind = 'consume') AS settlements,
        count(*) FILTER (WHERE kind = 'refund') AS refunds,
        count(*) FILTER (WHERE kind = 'purchase') AS purchases,
        count(*) FILTER (WHERE kind = 'reward') AS rewards,
        coalesce(sum(delta) FILTER (WHERE kind = 'purchase'), 0) AS purchasedCredits,
        coalesce(sum(delta) FILTER (WHERE kind = 'reward'), 0) AS rewardedCredits
      FROM credit_transactions
    )
    SELECT requests.*, metrics.*, budget.*, accounts.*, transactions.*,
      coalesce((SELECT sum(blocked) FROM analysis_block_counts), 0) AS blocked,
      ?1 AS budgetDay, ?2 AS budgetLimit
    FROM requests, metrics, budget, accounts, transactions`)
    .bind(budgetDay, budgetLimit).first<Dashboard>()
}
