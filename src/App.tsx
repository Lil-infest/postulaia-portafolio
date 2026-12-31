import { lazy, Suspense, useState } from 'react'
import type { SubmitEvent } from 'react'
import { AnalysisResult } from './AnalysisResult'
import { exampleDocuments } from './example'
import { analyzePreliminary, DOCUMENT_LIMITS, getDocumentError } from './preliminary-analysis'
import type { PreliminaryResult } from './preliminary-analysis'
import './App.css'

const fields = [
  { id: 'cv', label: 'Currículum', placeholder: 'Pega aquí tu experiencia, formación y competencias…' },
  { id: 'job', label: 'Oferta laboral', placeholder: 'Pega aquí la descripción del cargo y sus requisitos…' },
] as const
const emptyDocuments = { cv: '', job: '' }
const numberFormat = new Intl.NumberFormat('es-CL')
const sample = analyzePreliminary(exampleDocuments.cv, exampleDocuments.job)
const sampleTotal = sample.matched.length + sample.missing.length

const AdminDashboard = import.meta.env.MODE === 'academic' ? null : lazy(() => import('./AdminDashboard.tsx'))
const AdvancedSection = import.meta.env.MODE === 'academic'
  ? lazy(() => import('./AcademicDemo.tsx'))
  : lazy(() => import('./AdvancedAnalysis.tsx').then(module => ({ default: module.AdvancedAnalysis })))

function PublicApp() {
  const [documents, setDocuments] = useState(emptyDocuments)
  const [errors, setErrors] = useState(emptyDocuments)
  const [result, setResult] = useState<PreliminaryResult | null>(null)
  const [notice, setNotice] = useState('')

  function replaceDocuments(next: typeof emptyDocuments, message: string) {
    setDocuments(next)
    setErrors(emptyDocuments)
    setResult(null)
    setNotice(message)
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = {
      cv: getDocumentError(documents.cv),
      job: getDocumentError(documents.job),
    }
    setErrors(nextErrors)
    setNotice('')
    const invalidField = fields.find(({ id }) => nextErrors[id])

    if (invalidField) {
      setResult(null)
      requestAnimationFrame(() => document.getElementById(invalidField.id)?.focus())
      return
    }

    setResult(analyzePreliminary(documents.cv, documents.job))
    requestAnimationFrame(() => document.getElementById('result-title')?.focus())
  }

  return (
    <>
      <a className="skip-link" href="#contenido">Saltar al contenido</a>
      <header className="site-header" id="inicio">
        <div className="layout header-inner">
          <a className="brand" href="#inicio" aria-label="PostulaIA, inicio">
            <span className="brand-mark" aria-hidden="true">P</span>
            <span>Postula<span className="brand-accent">IA</span></span>
          </a>
          <nav aria-label="Navegación principal">
            {import.meta.env.MODE === 'academic' && <a href="#inicio">Inicio</a>}
            <a href="#demostracion">Personas</a>
            <a href={import.meta.env.MODE === 'academic' ? '#experiencia-institucional' : '#instituciones'}>Instituciones</a>
            {import.meta.env.MODE === 'academic' && <a href="#dashboard-academico">Dashboard</a>}
          </nav>
        </div>
      </header>

      <main id="contenido" className="layout" tabIndex={-1}>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">Prepara tu próxima <span>postulación.</span></h1>
            <p>Compara tu currículum con una oferta laboral. Identifica las competencias que ambos textos mencionan y cuáles no aparecen en tu CV.</p>
            <a className="button button-primary" href="#analisis">Comparar documentos <span aria-hidden="true">↓</span></a>
          </div>
          <aside className="sample" aria-labelledby="sample-title">
            <div className="sample-header">
              <span className="sample-dot" aria-hidden="true" />
              <h2 id="sample-title">Ejemplo ficticio</h2>
            </div>
            <div className="sample-body">
              <p className="sample-score">{sample.matched.length}<span> / {sampleTotal}</span></p>
              <p className="sample-label">competencias coinciden textualmente</p>
              <progress value={sample.matched.length} max={sampleTotal} aria-label="Competencias coincidentes en el ejemplo ficticio" />
              <p className="sample-missing">Por revisar en el CV <strong>{sample.missing.join(' · ')}</strong></p>
            </div>
          </aside>
        </section>

        <section className="workspace" id="analisis" aria-labelledby="analysis-title">
          <div className="workspace-header">
            <div>
              <h2 id="analysis-title">Análisis preliminar</h2>
              <p>Los documentos se procesan en tu navegador.</p>
            </div>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => replaceDocuments(exampleDocuments, 'Ejemplo ficticio cargado. Ya puedes analizar los documentos.')}
            >
              Cargar ejemplo ficticio
            </button>
          </div>

          <form className="document-form" noValidate onSubmit={handleSubmit}>
            <p className="document-limits">Cada campo es obligatorio y admite de {DOCUMENT_LIMITS.min} a {numberFormat.format(DOCUMENT_LIMITS.max)} caracteres.</p>
            <div className="document-grid">
              {fields.map(({ id, label, placeholder }) => (
                <div className="document-field" key={id}>
                  <label htmlFor={id}>{label}</label>
                  <textarea
                    id={id}
                    rows={7}
                    placeholder={placeholder}
                    required
                    aria-invalid={Boolean(errors[id])}
                    aria-describedby={errors[id] ? `${id}-hint ${id}-error` : `${id}-hint`}
                    value={documents[id]}
                    onChange={(event) => {
                      setDocuments({ ...documents, [id]: event.target.value })
                      setErrors({ ...errors, [id]: '' })
                      setResult(null)
                      setNotice('')
                    }}
                  />
                  <div className="field-meta">
                    <span id={`${id}-error`} className="field-error">{errors[id]}</span>
                    <span id={`${id}-hint`}>
                      {numberFormat.format(documents[id].length)} / {numberFormat.format(DOCUMENT_LIMITS.max)} caracteres
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="form-actions">
              <button className="button button-primary" type="submit">Analizar documentos <span aria-hidden="true">→</span></button>
              <button
                className="button button-quiet"
                type="button"
                onClick={() => replaceDocuments(emptyDocuments, 'Documentos y resultado borrados.')}
              >
                Limpiar documentos
              </button>
            </div>
            <p className="form-status" role="status">{notice}</p>
          </form>

          <AnalysisResult result={result} />
        </section>

        <Suspense fallback={<p role="status">Cargando análisis avanzado…</p>}><AdvancedSection /></Suspense>

        <section className="plans" id="planes" aria-labelledby="plans-title">
          <div className="section-heading">
            <h2 id="plans-title">Acceso para personas e instituciones</h2>
            <p>El análisis preliminar está disponible. Los precios y condiciones comerciales están por validar.</p>
          </div>
          <div className="plan-grid">
            <article className="plan">
              <h3>Acceso gratuito</h3>
              <p className="plan-price">$0 <small>CLP</small></p>
              <p>Análisis preliminar en el navegador, sin cuenta.</p>
              <a href="#analisis">Usar análisis preliminar <span aria-hidden="true">↗</span></a>
            </article>
            <article className="plan">
              <h3>Pack personal</h3>
              <p className="plan-price">$1.990 <small>CLP</small></p>
              <p>Propuesta de cinco análisis avanzados por pack, sin suscripción.</p>
            </article>
            <article className="plan" id="instituciones">
              <h3>Piloto institucional</h3>
              <p className="plan-price">$79.900 <small>CLP</small></p>
              <p>Piloto hipotético para 50 participantes con 150 análisis compartidos durante 30 días, sin publicidad.</p>
              <a href={import.meta.env.MODE === 'academic' ? '#experiencia-institucional' : '#demostracion'}>
                Probar acceso institucional <span aria-hidden="true">↗</span>
              </a>
            </article>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="layout footer-inner">
          <span className="footer-brand">PostulaIA 2.0</span>
          <span>Prototipo académico · INACAP</span>
        </div>
      </footer>
    </>
  )
}

export default function App() {
  return AdminDashboard && window.location.pathname.replace(/\/$/u, '') === '/admin'
    ? <Suspense fallback={<p role="status">Cargando panel local…</p>}><AdminDashboard /></Suspense>
    : <PublicApp />
}
