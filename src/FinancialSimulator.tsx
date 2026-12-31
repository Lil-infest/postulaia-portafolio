import { useState } from 'react'
import { assumptions, initialScenarios, launchAssumptions, launchScenarios, project, projectAds, projectLaunch } from './finance'

const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 2 })
const count = new Intl.NumberFormat('es-CL')
const wholeClp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' })
const launchFields: { title: string; fields: [keyof typeof launchAssumptions, string, number?][] }[] = [
  { title: 'Caja y pack personal', fields: [
    ['fixedCosts', 'Gastos fijos mensuales (CLP)'],
    ['cashBudget', 'Presupuesto mensual máximo (CLP)'],
    ['packPrice', 'Precio del pack con IVA (CLP)'],
    ['packAnalyses', 'Análisis por pack'],
    ['vat', 'IVA referencial (%)', 100],
    ['commission', 'Comisión hipotética (%)', 100],
    ['analysisCost', 'Costo presupuestado por análisis (CLP)'],
    ['acquisitionSpend', 'Desembolso mensual de captación (CLP)'],
    ['founderWork', 'Valorización mensual del trabajo fundador (CLP)'],
  ] },
  { title: 'Validación gratuita', fields: [
    ['freeUsers', 'Usuarios individuales'],
    ['analysesPerUser', 'Análisis avanzados gratuitos por usuario'],
    ['trials', 'Pruebas institucionales gratuitas'],
    ['trialDays', 'Duración de cada prueba (días)'],
    ['trialParticipants', 'Participantes por prueba'],
    ['trialAnalyses', 'Análisis por prueba'],
  ] },
  { title: 'Pilotos pagados · hipótesis posterior', fields: [
    ['paidPilots', 'Pilotos pagados al mes'],
    ['pilotPrice', 'Precio neto por piloto pagado (CLP)'],
    ['pilotAnalyses', 'Análisis por piloto pagado'],
    ['pilotCashCost', 'Otros desembolsos por piloto pagado (CLP)'],
  ] },
]
const fields: [keyof typeof assumptions, string, number?][] = [
  ['packPrice', 'Precio pack con IVA (CLP)'],
  ['packAnalyses', 'Análisis por pack'],
  ['pilotPrice', 'Precio neto por piloto (CLP)'],
  ['pilotAnalyses', 'Análisis por piloto'],
  ['participants', 'Participantes por piloto'],
  ['pilotDays', 'Duración del piloto (días)'],
  ['vat', 'IVA (%)', 100],
  ['commission', 'Comisión sobre precio final (%)', 100],
  ['analysisCost', 'Costo por análisis (CLP)'],
  ['support', 'Soporte por piloto (CLP)'],
  ['buyerAcquisition', 'Captación por comprador (CLP)'],
  ['pilotAcquisition', 'Captación por piloto (CLP)'],
  ['fixedCosts', 'Costos fijos mensuales (CLP)'],
]

function NumericField({ label, value, onChange, max = 1_000_000_000 }: {
  label: string; value: number; onChange: (value: number) => void; max?: number
}) {
  return <label>{label}
    <input type="number" min={0} max={max} step={max === 100 ? 'any' : 1} defaultValue={value}
      onChange={event => {
        const input = event.currentTarget
        const number = input.valueAsNumber
        const valid = Number.isFinite(number) && input.validity.valid
        input.setAttribute('aria-invalid', String(!valid))
        onChange(valid ? number : NaN)
      }} required />
  </label>
}

export function FinancialSimulator() {
  const [input, setInput] = useState(launchAssumptions)
  const valid = Object.values(input).every(Number.isFinite)

  return <>
    <section className="admin-section" aria-labelledby="launch-title">
      <h2 id="launch-title">Simulador de lanzamiento</h2>
      <p>Proyección mensual en CLP con captación orgánica inicial. Los precios, la demanda y los costos son hipótesis por validar.</p>
      <div className="admin-grid">
        {launchScenarios.map(({ name, packs }) => {
          const result = valid ? projectLaunch(input, packs) : null
          return <article className="admin-card" key={name}>
            <h3>{name}</h3>
            {result ? <>
              <dl className="admin-data">
                <div><dt>Gastos presupuestados</dt><dd>{wholeClp.format(result.cashExpenses)}</dd></div>
                <div><dt>Ingresos netos</dt><dd>{wholeClp.format(result.netRevenue)}</dd></div>
                <div><dt>Resultado de caja</dt><dd>{wholeClp.format(result.cashResult)}</dd></div>
                <div><dt>Presupuesto disponible</dt><dd>{wholeClp.format(result.budgetAvailable)}</dd></div>
                <div><dt>Análisis totales</dt><dd>{count.format(result.analyses)}</dd></div>
                <div><dt>Punto de equilibrio en packs</dt>
                  <dd>{result.breakEvenPacks === null ? 'Inalcanzable con el margen del pack' : count.format(result.breakEvenPacks)}</dd></div>
              </dl>
              <p role="status" className="admin-budget-status">
                {result.budgetAvailable < 0 ? 'Excede el límite de caja' : result.budgetAvailable === 0 ? 'Límite de caja alcanzado' : ''}
              </p>
            </> : <p role="status">Proyección no disponible. Revisa los supuestos.</p>}
          </article>
        })}
      </div>
      <p>El tope de caja limita los desembolsos presupuestados del mes antes de descontar ingresos. La valorización del trabajo fundador se registra aparte de la caja.</p>
      {launchFields.map(({ title, fields }) => <fieldset className="admin-fields" key={title}>
        <legend>{title}</legend>
        {fields.map(([key, label, max]) => <NumericField key={key} label={label} value={launchAssumptions[key]}
          max={max} onChange={value => setInput(previous => ({ ...previous, [key]: value }))} />)}
      </fieldset>)}
    </section>
    <details className="admin-card admin-professional">
      <summary>Operación profesionalizada futura</summary>
      <ProfessionalProjection />
    </details>
  </>
}

function ProfessionalProjection() {
  const [input, setInput] = useState(assumptions)
  const [scenarios, setScenarios] = useState(initialScenarios)
  const [ads, setAds] = useState({ completed: 1000, revenuePerThousand: 1000, redemption: 100 })
  const validInput = Object.values(input).every(Number.isFinite)
  const fivePilotBreakEven = validInput ? project(input, 5, 0).breakEvenPacks : null
  const adProjection = projectAds(ads.completed, ads.revenuePerThousand, ads.redemption, input.analysisCost)

  return <section className="admin-section" aria-labelledby="finance-title">
    <h2 id="finance-title">Proyección económica mensual</h2>
    <p>Este escenario futuro incorpora $250.000 CLP de costos fijos mensuales como supuesto inicial. Se asume un pack por comprador, uso completo de los análisis incluidos y costos del piloto imputados al mes de inicio.</p>
    <fieldset className="admin-fields">
      <legend>Supuestos editables</legend>
      {fields.map(([key, label, max]) => <NumericField key={key} label={label} value={assumptions[key]}
        max={max} onChange={value => setInput(previous => ({ ...previous, [key]: value }))} />)}
    </fieldset>
    {!validInput && <p role="status">Revisa los supuestos. Los montos y cantidades se ingresan como enteros.</p>}
    <div className="admin-grid">
      {scenarios.map(({ name, pilots, packs }, index) => {
        const result = validInput && Number.isFinite(pilots) && Number.isFinite(packs)
          ? project(input, pilots, packs) : null
        const update = (change: Partial<{ pilots: number; packs: number }>) => setScenarios(previous =>
          previous.map((scenario, at) => at === index ? { ...scenario, ...change } : scenario))
        return <article key={name} className="admin-card">
          <h3>{name}</h3>
          <div className="admin-fields">
            <NumericField label={`Pilotos · ${name}`} value={initialScenarios[index].pilots} onChange={pilots => update({ pilots })} />
            <NumericField label={`Packs · ${name}`} value={initialScenarios[index].packs} onChange={packs => update({ packs })} />
          </div>
          {result ? <dl className="admin-data">
            <div><dt>Capacidad institucional ({count.format(input.pilotDays)} días por piloto)</dt>
              <dd>{count.format(pilots * input.participants)} participantes</dd></div>
            <div><dt>Ingresos netos</dt><dd>{clp.format(result.netRevenue)}</dd></div>
            <div><dt>Costos variables</dt><dd>{clp.format(result.variableCosts)}</dd></div>
            <div><dt>Costos totales</dt><dd>{clp.format(result.totalCosts)}</dd></div>
            <div><dt>Margen de contribución</dt><dd>{clp.format(result.contribution)}</dd></div>
            <div><dt>Resultado operacional</dt><dd>{clp.format(result.operatingResult)}</dd></div>
            <div><dt>Packs para punto de equilibrio</dt><dd>{result.breakEvenPacks === null ? 'Inalcanzable con packs' : count.format(result.breakEvenPacks)}</dd></div>
          </dl> : <p role="status">Proyección no disponible. Revisa los campos del escenario y los supuestos.</p>}
        </article>
      })}
    </div>
    <p className="admin-highlight">Con cinco pilotos, el punto de equilibrio requiere {fivePilotBreakEven === null
      ? (validInput ? 'un margen personal positivo' : 'supuestos válidos') : `${count.format(fivePilotBreakEven)} packs`}.</p>
    <article className="admin-card">
      <h3>Simulación complementaria de publicidad recompensada</h3>
      <p>Alternativa futura condicionada a una contribución positiva y a validar ingresos y canje. Cada anuncio completado representa un crédito en la proyección. Su resultado queda fuera de los escenarios de lanzamiento y profesionalización.</p>
      <div className="admin-fields">
        <NumericField label="Anuncios completados al mes" value={1000} onChange={completed => setAds(previous => ({ ...previous, completed }))} />
        <NumericField label="Ingreso neto por mil anuncios (CLP)" value={1000} onChange={revenuePerThousand => setAds(previous => ({ ...previous, revenuePerThousand }))} />
        <NumericField label="Créditos canjeados (%)" value={100} max={100} onChange={redemption => setAds(previous => ({ ...previous, redemption }))} />
      </div>
      {Number.isFinite(adProjection.contribution) ? <dl className="admin-data">
        <div><dt>Ingresos publicitarios proyectados</dt><dd>{clp.format(adProjection.revenue)}</dd></div>
        <div><dt>Costo de análisis por canje</dt><dd>{clp.format(adProjection.cost)}</dd></div>
        <div><dt>Contribución publicitaria</dt><dd>{clp.format(adProjection.contribution)}</dd></div>
      </dl> : <p role="status">Proyección publicitaria no disponible. Revisa los campos y el costo por análisis.</p>}
    </article>
  </section>
}
