import { historicalRun } from '../shared/admin'

const number = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 7 })
const measurements = [
  ['Estado HTTP', historicalRun.status],
  ['Tokens de entrada', historicalRun.inputTokens],
  ['Tokens de salida', historicalRun.outputTokens],
  ['Neurons', historicalRun.neurons],
  ['Latencia (ms)', historicalRun.latencyMs],
  ['Costo teórico (USD)', historicalRun.theoreticalUsd],
] as const

export function HistoricalEvidence() {
  return <section className="admin-section" aria-labelledby="history-title">
    <h2 id="history-title">Medición histórica auténtica</h2>
    <article className="admin-card">
      <h3>Ensayo controlado CR03.3</h3>
      <p>Una ejecución previa reportó 80 % (8 de 10 puntos) con el caso ficticio. El costo es una estimación basada en tokens.</p>
      <dl className="admin-data">{measurements.map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{number.format(value)}</dd></div>,
      )}</dl>
    </article>
  </section>
}
