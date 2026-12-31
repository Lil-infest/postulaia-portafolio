import { useEffect, useRef, useState } from 'react'
import type { DemoDetails, Scope } from '../shared/demo'

type Session = { scope: Scope; available: number }
type Result = {
  status: 'reserved' | 'consumed' | 'refunded'
  score: { percent: number; earned: number; possible: number } | null
  details: DemoDetails | null
}

const demo = '/api/development/demo/'
const messages: Record<string, string> = {
  disabled: 'La demostración requiere el servidor local con D1.',
  unauthorized: 'La sesión expiró. Vuelve a entrar a la demostración.',
  insufficient_credits: 'Saldo insuficiente para un análisis avanzado.',
  daily_budget_limit: 'El presupuesto global de análisis de hoy está agotado.',
  daily_analysis_limit: 'Alcanzaste los cinco intentos diarios.',
  inference_in_progress: 'Ya hay un análisis en curso.',
  no_account: 'La cuenta o membresía ya no está disponible.',
  demo_limit: 'Ya usaste esta simulación hoy. Puedes volver a probar mañana (UTC).',
  storage_unavailable: 'El servidor local no pudo completar la operación.',
}

async function call<T>(path: string, method = 'GET', key?: string): Promise<T> {
  const response = await fetch(path, { method, headers: key ? { 'Idempotency-Key': key } : undefined })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'unknown')
  return data
}

export function AdvancedAnalysis() {
  const [session, setSession] = useState<Session | null>(null)
  const [busy, setBusy] = useState('Cargando demostración…')
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [confirmation, setConfirmation] = useState<'purchase' | 'reward' | null>(null)
  const lock = useRef(false)
  const keys = useRef<Record<string, string>>({})

  useEffect(() => {
    let active = true
    call<{ session: Session | null }>(demo + 'session')
      .then(data => { if (active) setSession(data.session) })
      .catch(() => { if (active) setProblem('Abre la aplicación desde el servidor local de demostración para iniciar sesión.') })
      .finally(() => { if (active) setBusy('') })
    return () => { active = false }
  }, [])

  async function refresh() {
    setSession((await call<{ session: Session | null }>(demo + 'session')).session)
  }

  async function run(label: string, work: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(label)
    setNotice('')
    setProblem('')
    try {
      await work()
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      if (code === 'unauthorized' || code === 'no_account') {
        setSession(null)
        setResult(null)
        setConfirmation(null)
      }
      setProblem(messages[code] ?? 'No pudimos completar la operación. Puedes volver a intentarlo.')
    } finally {
      lock.current = false
      setBusy('')
    }
  }

  function login(scope: Scope) {
    void run('Abriendo sesión…', async () => {
      await call(demo + scope, 'POST')
      keys.current = {}
      setConfirmation(null)
      setResult(null)
      await refresh()
    })
  }

  function analyze() {
    if (!session) return
    void run('Analizando el caso ficticio…', async () => {
      keys.current.analysis ??= crypto.randomUUID()
      const outcome = await call<Result>('/api/development/credits/' + session.scope, 'POST', keys.current.analysis)
      setResult(outcome)
      if (outcome.status !== 'reserved') delete keys.current.analysis
      setNotice(outcome.status === 'consumed' ? 'Análisis completado. Se consumió un crédito.' :
        outcome.status === 'reserved' ? 'Análisis en curso. Consulta de nuevo para recuperar el resultado.' :
        'El análisis falló y se devolvió el crédito.')
      await refresh()
    })
  }

  function award(kind: 'purchase' | 'reward') {
    void run('Registrando la simulación…', async () => {
      keys.current[kind] ??= crypto.randomUUID()
      const data = await call<{ available: number }>(demo + kind, 'POST', keys.current[kind])
      delete keys.current[kind]
      setSession(current => current ? { ...current, available: data.available } : null)
      setConfirmation(null)
      setNotice(kind === 'purchase' ? 'Compra simulada registrada. Se otorgaron cinco créditos.' :
        'Recompensa simulada registrada. Se otorgó un crédito.')
    })
  }

  return (
    <section id="demostracion" className="advanced-report workspace" aria-labelledby="advanced-title">
      <div className="workspace-header">
        <div>
          <h2 id="advanced-title">Análisis avanzado · caso ficticio</h2>
          <p>El proveedor simulado evalúa un currículum y una oferta de ejemplo. Los textos del comparador preliminar se usan solo en ese comparador.</p>
        </div>
        {session && <button type="button" className="button button-quiet" disabled={Boolean(busy)} onClick={() => {
          void run('Cerrando sesión…', async () => {
            await call(demo + 'logout', 'POST')
            setSession(null)
            setConfirmation(null)
            setResult(null)
            keys.current = {}
          })
        }}>Cerrar sesión</button>}
      </div>
      {!session ? <div className="form-actions">
        <button type="button" className="button button-primary" disabled={Boolean(busy)} onClick={() => login('personal')}>Entrar como persona</button>
        <button type="button" className="button button-secondary" disabled={Boolean(busy)} onClick={() => login('institutional')}>Entrar como institución</button>
      </div> : <div className="demo-grid">
        <div className="demo-panel">
          <p>{session.scope === 'personal' ? 'Cuenta personal de demostración' : 'Institución Sur · cuenta de demostración'}</p>
          <h3>{session.available} {session.available === 1 ? 'crédito disponible' : 'créditos disponibles'}</h3>
          {session.scope === 'institutional' && <p>Saldo compartido · acceso sin publicidad</p>}
          <button type="button" className="button button-primary" disabled={Boolean(busy)} onClick={analyze}>
            {result?.status === 'reserved' ? 'Consultar análisis' : 'Analizar caso ficticio'}
          </button>
          {session.available === 0 && <p>Saldo insuficiente para iniciar un análisis nuevo.</p>}
        </div>
        {session.scope === 'personal' && <div className="demo-panel">
          <h3>Créditos de demostración</h3>
          <p>Una compra simulada y una recompensa voluntaria por día UTC.</p>
          <div className="form-actions">
            <button type="button" className="button button-secondary" disabled={Boolean(busy)} onClick={() => setConfirmation('purchase')}>Simular compra · $1.990 CLP</button>
            <button type="button" className="button button-quiet" disabled={Boolean(busy)} onClick={() => setConfirmation('reward')}>Simular anuncio voluntario</button>
          </div>
          {confirmation && <div className="demo-confirm">
            <p>{confirmation === 'purchase' ? 'Confirma la simulación de una compra de cinco créditos. Importe real: $0.' :
              'Confirma la simulación de una recompensa de un crédito. Puedes cancelar.'}</p>
            <button type="button" className="button button-primary" disabled={Boolean(busy)} onClick={() => award(confirmation)}>Confirmar simulación</button>
            <button type="button" className="button button-quiet" disabled={Boolean(busy)} onClick={() => setConfirmation(null)}>Cancelar</button>
          </div>}
        </div>}
      </div>}
      <p className="demo-status" role="status">{busy || notice}</p>
      {problem && <p className="demo-error" role="alert">{problem}</p>}
      {result?.score && <article className="demo-result" aria-labelledby="demo-result-title">
        <h3 id="demo-result-title">{result.score.percent.toLocaleString('es-CL')} % de coincidencia documental ponderada</h3>
        <p>{result.score.earned} de {result.score.possible} puntos en el caso ficticio. El indicador no representa una probabilidad de contratación.</p>
        {result.details && <>
          <p><strong>Fortalezas</strong> · {result.details.strengths.join(', ') || 'Sin coincidencias demostradas'}</p>
          <p><strong>Brechas documentales</strong> · {result.details.gaps.join(', ') || 'Sin brechas identificadas'}</p>
          <details>
            <summary>Preparar entrevista</summary>
            <ol>{result.details.questions.map((question, index) => <li key={index}>{question}</li>)}</ol>
          </details>
        </>}
      </article>}
    </section>
  )
}
