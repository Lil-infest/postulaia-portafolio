import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { documents, fixture } from '../demo/example-case'
import { makeReport } from '../worker/analysis'
import { FinancialSimulator } from './FinancialSimulator'
import { HistoricalEvidence } from './HistoricalEvidence'
import './admin.css'
import './academic.css'

const report = makeReport(fixture, documents, 'simulada')
const number = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })
const initialCredits = 2
const packCredits = 5
const rewardCredits = 1
const participants = ['Alicia Ejemplo', 'Bruno Ejemplo', 'Camila Ejemplo']
const initial = { personalRuns: 0, institutionalRuns: 0, purchased: false, rewarded: false }

function Experience({ institutional = false, credits, runs, analyze, children }: {
  institutional?: boolean; credits: number; runs: number; analyze: () => void; children?: ReactNode
}) {
  const id = institutional ? 'experiencia-institucional' : 'demostracion'
  return <section id={id} className="workspace academic-experience" aria-labelledby={id + '-title'} tabIndex={-1}>
    <div className="workspace-header">
      <div>
        <h2 id={id + '-title'}>{institutional ? 'Experiencia institucional ficticia' : 'Experiencia personal · caso ficticio'}</h2>
        <p>{institutional ? 'Institución Horizonte · participantes y saldo compartido de ejemplo.'
          : 'El resultado avanzado corresponde a los documentos de ejemplo. Tus textos se usan solo en el comparador preliminar.'}</p>
      </div>
    </div>
    <div className="document-form academic-content">
      {institutional && <details>
        <summary>Ver {participants.length} participantes de ejemplo</summary>
        <ul>{participants.map(name => <li key={name}>{name}</li>)}</ul>
      </details>}
      <details>
        <summary>Ver currículum y oferta ficticios</summary>
        <h3>Currículum de ejemplo</h3><p>{documents.cv}</p>
        <h3>Oferta de ejemplo</h3><p>{documents.job}</p>
      </details>
      <p role="status">{institutional ? 'Saldo institucional simulado' : 'Saldo personal simulado'}: {credits} {credits === 1 ? 'crédito' : 'créditos'}.</p>
      <div className="form-actions">
        <button className="button button-primary" type="button" disabled={credits === 0} onClick={analyze}>
          {institutional ? 'Analizar caso institucional ficticio' : 'Analizar caso ficticio'}
        </button>
        {children}
      </div>
      {runs > 0 && <div className="admin-card">
        <h3>Coincidencia documental del caso ficticio</h3>
        <p>{report.score.percent === null ? 'Sin requisitos evaluables'
          : `${number.format(report.score.percent)} % · ${report.score.earned} de ${report.score.possible} puntos`}</p>
        <ul>{report.requirements.map(requirement =>
          <li key={requirement.name}>{requirement.name} · {requirement.match}</li>,
        )}</ul>
      </div>}
    </div>
  </section>
}

export default function AcademicDemo() {
  const [state, setState] = useState(initial)
  const personalCredits = initialCredits + Number(state.purchased) * packCredits +
    Number(state.rewarded) * rewardCredits - state.personalRuns
  const institutionalCredits = initialCredits - state.institutionalRuns
  const runs = state.personalRuns + state.institutionalRuns
  const sampled = 4 + runs
  const consumed = sampled * 56
  const budget = 8000
  const reserved = 2440
  const cards: { title: string; entries: [string, number][] }[] = [
    { title: 'Solicitudes', entries: [
      ['Exitosas', sampled], ['Fallidas', 1], ['Bloqueadas', 2], ['Pendientes', 1], ['Análisis de esta visita', runs],
    ] },
    { title: 'Métricas sintéticas de inferencia', entries: [
      ['Latencia media de ejemplo (ms)', 840], ['Tokens de entrada', sampled * 720],
      ['Tokens de salida', sampled * 660], ['Tokens totales', sampled * (720 + 660)], ['Neurons', consumed],
    ] },
    { title: 'Presupuesto de ejemplo en neurons', entries: [
      ['Tope del período', budget], ['Reservado', reserved], ['Consumido', consumed],
      ['Disponible', budget - reserved - consumed],
    ] },
    { title: 'Créditos de esta visita', entries: [
      ['Saldo personal', personalCredits], ['Saldo institucional compartido', institutionalCredits],
      ['Créditos por compra simulada', Number(state.purchased) * packCredits],
      ['Créditos por recompensa simulada', Number(state.rewarded) * rewardCredits], ['Créditos usados', runs],
    ] },
  ]

  useEffect(() => {
    const target = window.location.hash.slice(1)
    if (['demostracion', 'experiencia-institucional', 'dashboard-academico'].includes(target)) {
      document.getElementById(target)?.scrollIntoView()
    }
  }, [])

  function analyze(scope: 'personalRuns' | 'institutionalRuns') {
    setState(previous => {
      const granted = scope === 'personalRuns'
        ? initialCredits + Number(previous.purchased) * packCredits + Number(previous.rewarded) * rewardCredits
        : initialCredits
      return previous[scope] < granted ? { ...previous, [scope]: previous[scope] + 1 } : previous
    })
  }

  return <>
    <p className="admin-highlight">Demostración académica estática. Los saldos y ajustes se guardan en memoria de esta pestaña.</p>
    <Experience credits={personalCredits} runs={state.personalRuns} analyze={() => analyze('personalRuns')}>
      <button className="button button-secondary" type="button" disabled={state.purchased}
        onClick={() => setState(previous => ({ ...previous, purchased: true }))}>
        {state.purchased ? 'Compra simulada registrada' : 'Simular compra de 5 créditos'}
      </button>
      <button className="button button-secondary" type="button" disabled={state.rewarded}
        onClick={() => setState(previous => ({ ...previous, rewarded: true }))}>
        {state.rewarded ? 'Recompensa simulada registrada' : 'Simular recompensa publicitaria de 1 crédito'}
      </button>
    </Experience>
    <Experience institutional credits={institutionalCredits} runs={state.institutionalRuns}
      analyze={() => analyze('institutionalRuns')} />
    <section id="dashboard-academico" className="admin-page academic-dashboard" aria-labelledby="academic-dashboard-title" tabIndex={-1}>
      <h2 id="academic-dashboard-title">Dashboard MLOps académico</h2>
      <p>Datos sintéticos. Las tarjetas combinan un escenario inicial de ejemplo con las acciones simuladas en esta pestaña. La latencia mostrada es ilustrativa.</p>
      <div className="admin-grid">{cards.map(({ title, entries }) => <article className="admin-card" key={title}>
        <h3>{title}</h3>
        <dl className="admin-data">{entries.map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{number.format(value)}</dd></div>,
        )}</dl>
      </article>)}</div>
      <HistoricalEvidence />
      <FinancialSimulator />
      <p className="academic-reset">
        <button className="button button-secondary" type="button" onClick={() => window.location.reload()}>Reiniciar demostración</button>
      </p>
    </section>
  </>
}
