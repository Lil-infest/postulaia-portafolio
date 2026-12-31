import { useEffect, useState } from 'react'
import type { SubmitEvent } from 'react'
import { ADMIN_PATH } from '../shared/admin'
import type { Dashboard } from '../shared/admin'
import { FinancialSimulator } from './FinancialSimulator'
import { HistoricalEvidence } from './HistoricalEvidence'
import './admin.css'

const numbers = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 7 })
const unavailable = 'No disponible'
const number = (value: number | null) => value === null ? unavailable : numbers.format(value)
const usd = (value: number | null) => value === null ? unavailable : `USD ${number(value)}`

function DataCard({ title, rows, note }: {
  title: string; rows: [string, string | number | null][]; note?: string
}) {
  return <article className="admin-card">
    <h3>{title}</h3>
    {note && <p>{note}</p>}
    <dl className="admin-data">{rows.map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd>{typeof value === 'string' ? value : number(value)}</dd></div>,
    )}</dl>
  </article>
}

function Monitoring({ data }: { data: Dashboard }) {
  const coverage = (value: number | null, samples: number, format = number) =>
    value === null ? unavailable : `${format(value)} (${number(samples)} de ${number(data.samples)})`
  return <>
    <HistoricalEvidence />
    <section className="admin-section" aria-labelledby="monitoring-title">
      <h2 id="monitoring-title">Operación simulada en D1 local</h2>
      <p>El historial acumula eventos de la demo. El presupuesto se calcula por día UTC.</p>
      <div className="admin-grid">
        <DataCard title="Solicitudes" note="Bloqueos registrados desde CR07. Las repeticiones idempotentes quedan fuera."
          rows={[
            ['Exitosas', data.succeeded], ['Fallidas', data.failed],
            ['Bloqueadas', data.blocked], ['Pendientes de cierre', data.pending],
          ]} />
        <DataCard title="Métricas del proveedor simulado" note="Los totales muestran cuántos registros aportaron el dato."
          rows={[
            ['Tokens de entrada', coverage(data.inputTokens, data.inputSamples)],
            ['Tokens de salida', coverage(data.outputTokens, data.outputSamples)],
            ['Tokens totales', coverage(data.totalTokens, data.totalSamples)],
            ['Neurons', coverage(data.neurons, data.neuronSamples)],
            ['Latencia media (ms)', data.latencyMs],
            ['Costo teórico', coverage(data.theoreticalUsd, data.costSamples, usd)],
          ]} />
        <DataCard title="Presupuesto en neurons" note={`${data.budgetDay} UTC. La reserva incluye consumos aún desconocidos.`}
          rows={[
            ['Tope diario', data.budgetLimit], ['Reservado', data.reserved],
            ['Consumido conciliado', data.consumed], ['Disponible', data.available],
          ]} />
        <DataCard title="Créditos y transacciones simuladas" rows={[
          ['Créditos disponibles', data.credits], ['Asignaciones iniciales', data.grants],
          ['Reservas', data.reservations], ['Consumos', data.settlements], ['Devoluciones', data.refunds],
          ['Compras', data.purchases], ['Créditos por compras', data.purchasedCredits],
          ['Recompensas', data.rewards], ['Créditos por recompensas', data.rewardedCredits],
        ]} />
        <DataCard title="Uso institucional agregado" note="Totales de cuentas institucionales, sin detalle de organizaciones o personas."
          rows={[
            ['Instituciones con cuenta', data.institutions], ['Créditos compartidos disponibles', data.institutionalCredits],
            ['Análisis exitosos', data.institutionalSucceeded], ['Análisis fallidos', data.institutionalFailed],
            ['Análisis pendientes de cierre', data.institutionalPending],
          ]} />
      </div>
    </section>
  </>
}

async function fetchDashboard(signal?: AbortSignal): Promise<Dashboard | null> {
  const response = await fetch(ADMIN_PATH + 'dashboard', { signal, cache: 'no-store' })
  if (response.status === 401) return null
  if (!response.ok) throw new Error('dashboard_unavailable')
  return response.json()
}

export default function AdminDashboard() {
  const [data, setData] = useState<Dashboard | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetchDashboard(controller.signal).then(setData).catch(() => {
      if (!controller.signal.aborted) setError('El panel local no está disponible. Revisa la configuración del Worker y las migraciones.')
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false)
    })
    return () => controller.abort()
  }, [])

  async function run(action: 'login' | 'logout' | 'refresh', code?: string) {
    setBusy(true)
    setError('')
    try {
      if (action !== 'refresh') {
        const response = await fetch(ADMIN_PATH + action, {
          method: 'POST', headers: code ? { 'X-Admin-Code': code } : undefined,
        })
        if (action === 'login' && response.status === 401) {
          setError('El código es inválido, venció o ya fue utilizado.')
          return
        }
        if (!response.ok && !(action === 'logout' && response.status === 401)) throw new Error('admin_request_failed')
      }
      const next = action === 'logout' ? null : await fetchDashboard()
      setData(next)
      if (action !== 'refresh' || !next) {
        requestAnimationFrame(() => document.getElementById(next ? 'admin-title' : 'admin-code')?.focus())
      }
    } catch {
      setData(null)
      setError('No se pudo completar la operación. Verifica que el Worker local esté disponible.')
    } finally {
      setBusy(false)
    }
  }

  function login(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = new FormData(event.currentTarget).get('code')
    event.currentTarget.reset()
    if (typeof code === 'string') void run('login', code)
  }

  return <>
    <a className="skip-link" href="#contenido">Saltar al contenido</a>
    <header className="site-header">
      <div className="layout header-inner">
        <a className="brand" href="/"><span className="brand-mark" aria-hidden="true">P</span>
          <span>Postula<span className="brand-accent">IA</span></span></a>
        <a href="/">Volver al inicio</a>
      </div>
    </header>
    <main id="contenido" tabIndex={-1} className="layout admin-page">
      <h1 id="admin-title" tabIndex={-1}>Panel MLOps y viabilidad financiera</h1>
      {data ? <>
        <div className="admin-actions">
          <button className="button button-secondary" type="button" disabled={busy} onClick={() => void run('refresh')}>Actualizar monitoreo</button>
          <button className="button button-quiet" type="button" disabled={busy} onClick={() => void run('logout')}>Cerrar sesión</button>
        </div>
        <Monitoring data={data} />
        <FinancialSimulator />
      </> : <form className="admin-card admin-login" onSubmit={login}>
        <h2>Acceso administrativo local</h2>
        <label htmlFor="admin-code">Código de un solo uso</label>
        <input id="admin-code" name="code" type="password" autoComplete="off" required
          minLength={64} maxLength={64} pattern="[0-9a-f]{64}" />
        <button className="button button-primary" type="submit" disabled={busy}>Entrar</button>
      </form>}
      <p role="status">{busy ? 'Consultando el Worker local…' : ''}</p>
      {error && <p className="field-error" role="alert">{error}</p>}
    </main>
  </>
}
