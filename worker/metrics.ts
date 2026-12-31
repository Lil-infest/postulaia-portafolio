function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
}
function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

export function consumption(raw: unknown, exchange?: string) {
  const usage = record(raw)
  const inputTokens = count(usage.input_tokens)
  const outputTokens = count(usage.output_tokens)
  const reasoningTokens = count(record(usage.output_tokens_details).reasoning_tokens)
  const theoreticalUsd = inputTokens === null || outputTokens === null ? null :
    (inputTokens * 0.20 + outputTokens * 0.30) / 1_000_000
  const rate = Number(exchange)
  const referenceClpPerUsd = Number.isFinite(rate) && rate > 0 ? rate : null
  const totalTokens = count(usage.total_tokens)
  const neurons = typeof usage.neurons === 'number' && Number.isFinite(usage.neurons) && usage.neurons >= 0
    ? usage.neurons : null
  return { inputTokens, outputTokens, totalTokens, reasoningTokens, neurons, theoreticalUsd, referenceClpPerUsd,
    theoreticalClp: theoreticalUsd !== null && referenceClpPerUsd !== null ? theoreticalUsd * referenceClpPerUsd : null,
    billedUsd: null,
  }
}
