import type { PreliminaryResult } from './preliminary-analysis'

function CompetencyList({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <div className="competency-group">
      <h4>{title}</h4>
      {items.length > 0 ? (
        <ul className="competencies">
          {items.map((item) => <li key={item}>{item}</li>)}
        </ul>
      ) : <p>{empty}</p>}
    </div>
  )
}

export function AnalysisResult({ result }: { result: PreliminaryResult | null }) {
  const total = result ? result.matched.length + result.missing.length : 0

  return (
    <section className="result" aria-labelledby="result-title">
      <div className="result-header">
        <h3 id="result-title" tabIndex={-1}>Resultado preliminar</h3>
        <ul className="usage">
          <li>0 llamadas a IA</li>
          <li>$0 CLP en inferencia</li>
        </ul>
      </div>

      {result === null && <p>Los resultados aparecerán aquí después de analizar ambos documentos.</p>}

      {result !== null && (
        <>
          <div role="status">
            {total === 0 ? (
              <p>El catálogo no detectó competencias en el texto de la oferta.</p>
            ) : (
              <p className="result-summary">
                <strong>{result.matched.length} de {total}</strong> competencias con coincidencia textual.
              </p>
            )}
          </div>

          {total > 0 && (
            <div className="result-grid">
              <CompetencyList title="Coincidencias textuales" items={result.matched} empty="El catálogo no encontró coincidencias en el CV." />
              <CompetencyList title="No encontradas en el CV" items={result.missing} empty="Todas las competencias detectadas en la oferta aparecen en el CV." />
            </div>
          )}

          <p className="method-note">
            Una coincidencia textual no demuestra dominio de una competencia. Si una mención no aparece en tu CV, tu nivel sigue siendo desconocido.
          </p>
        </>
      )}
    </section>
  )
}
