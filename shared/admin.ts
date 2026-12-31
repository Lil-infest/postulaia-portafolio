export const ADMIN_PATH = '/api/development/admin/'

export const historicalRun = {
  status: 200, inputTokens: 676, outputTokens: 1431, neurons: 51.3181305,
  latencyMs: 10783, theoreticalUsd: 0.0005645,
}

export type Dashboard = {
  succeeded: number
  failed: number
  pending: number
  blocked: number
  samples: number
  inputTokens: number | null
  inputSamples: number
  outputTokens: number | null
  outputSamples: number
  totalTokens: number | null
  totalSamples: number
  neurons: number | null
  neuronSamples: number
  latencyMs: number | null
  theoreticalUsd: number | null
  costSamples: number
  budgetDay: string
  budgetLimit: number
  reserved: number
  consumed: number | null
  available: number
  credits: number | null
  grants: number
  reservations: number
  settlements: number
  refunds: number
  purchases: number
  rewards: number
  purchasedCredits: number
  rewardedCredits: number
  institutions: number
  institutionalCredits: number | null
  institutionalSucceeded: number
  institutionalFailed: number
  institutionalPending: number
}
