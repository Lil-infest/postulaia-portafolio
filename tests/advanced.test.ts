import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { after, mock, test } from 'node:test'
import { documents, fixture, offlineProvider } from '../demo/fixture.ts'
import { makeReport, scoreRequirements } from '../worker/analysis.ts'
import { createRoute } from '../worker/route.ts'
import { consumption } from '../worker/metrics.ts'
import { MODEL, workersAI } from '../worker/provider.ts'
import { errorResponse, reportSchema, successResponse } from '../shared/advanced.ts'

const settings = { ANALYSIS_MODE: 'development', DEV_ANALYSIS_TOKEN: randomBytes(32).toString('hex') }
const network = mock.method(globalThis, 'fetch', () => { throw new Error('La suite se ejecuta offline.') })
after(() => {
  assert.equal(network.mock.callCount(), 0)
  network.mock.restore()
})
const url = 'http://localhost/api/development/analysis'
const headers = { Authorization: 'Bearer ' + settings.DEV_ANALYSIS_TOKEN, 'Content-Type': 'application/json' }
const post = (body = JSON.stringify(documents), requestHeaders = headers) =>
  new Request(url, { method: 'POST', headers: requestHeaders, body })
const report = (value: unknown) => makeReport(value, documents, 'simulada')
const one = (changes: object) => ({ ...fixture, requirements: [{ ...fixture.requirements[0], ...changes }] })

test('fórmula de referencia 8/11', () => {
  assert.deepEqual(scoreRequirements(fixture.requirements), { status: 'evaluado', earned: 8, possible: 11, percent: 72.7 })
})
for (const [match, expected] of [['demostrada', 100], ['sin evidencia', 0], ['parcial', 50]] as const) {
  test('todos los requisitos con coincidencia ' + match, () => {
    assert.equal(scoreRequirements(fixture.requirements.map(r => ({ ...r, match }))).percent, expected)
  })
}
test('oferta sin requisitos tiene un estado explícito y porcentaje nulo', () => {
  const result = report({ ...fixture, requirements: [] })
  assert.deepEqual(result.score, { status: 'insuficiente', earned: 0, possible: 0, percent: null })
  assert.ok(reportSchema.safeParse(result).success)
})
test('esquema estricto rechaza categorías, puntajes del modelo, campos largos y desbordamiento declarado', () => {
  for (const changes of [{ importance: 'alta' }, { match: 'probable' }, { weight: 9 }, { cvQuote: null },
    { name: '   ' }, { description: 'a'.repeat(241) }]) assert.throws(() => report(one(changes)))
  assert.throws(() => report({ ...fixture, percent: 90 }))
  assert.throws(() => report({ ...fixture, exceedsLimit: true }), /too_many_requirements/)
  assert.throws(() => report({ ...fixture, requirements: Array(17).fill(fixture.requirements[0]) }))
})
test('rechaza duplicados normalizados y citas inexistentes en ambos documentos', () => {
  assert.throws(() => report({ ...fixture, requirements: [...fixture.requirements, { ...fixture.requirements[0], name: ' Sql ' }] }), /duplicate/)
  for (const changes of [{ cvQuote: 'Programé robots.' }, { jobQuote: 'Administración de empresas' }, { cvQuote: 'onsultas' }]) {
    assert.throws(() => report(one(changes)))
  }
  assert.equal(report(one({ jobQuote: 'CONSULTAS   SQL' })).requirements.length, 1)
})
test('una negación explícita o recortada no acredita experiencia demostrada ni parcial', () => {
  for (const cvQuote of ['Sin experiencia en Docker.', 'Docker']) {
    for (const match of ['demostrada', 'parcial']) assert.throws(() => report(one({ cvQuote, match })), /cv_evidence/)
  }
  assert.equal(report(fixture).requirements[3].match, 'sin evidencia')
})
test('métricas de tarifa completa y conversión referencial sin duplicar razonamiento', () => {
  const result = consumption({ input_tokens: 1000, output_tokens: 2000, output_tokens_details: { reasoning_tokens: 400 } }, '900')
  assert.equal(result.theoreticalUsd, 0.0008)
  assert.equal(result.theoreticalClp, 0.0008 * 900)
  assert.equal(result.reasoningTokens, 400)
  assert.equal(result.billedUsd, null)
})
test('métricas desconocidas, parciales y cero declarado conservan su significado', () => {
  assert.equal(consumption(undefined).inputTokens, null)
  assert.equal(consumption({ input_tokens: 0 }).inputTokens, 0)
  assert.equal(consumption({ input_tokens: 0 }).theoreticalUsd, null)
  assert.equal(consumption({ output_tokens: -1 }).outputTokens, null)
})
test('modo deshabilitado, secreto ausente y solicitudes anónimas nunca invocan al proveedor', async () => {
  let calls = 0
  const provider = { ...offlineProvider, infer: async () => { calls++; throw new Error() } }
  const route = createRoute(() => assert.fail('Se registró una inferencia sin autorización.'))
  assert.equal((await route(post(), {}, provider)).status, 503)
  assert.equal((await route(post(), { ANALYSIS_MODE: 'development' }, provider)).status, 503)
  assert.equal((await route(post(), settings)).status, 503)
  assert.equal((await route(new Request(url, { method: 'POST' }), settings, provider)).status, 401)
  assert.equal((await route(post('{}', { ...headers, Authorization: 'Bearer incorrecto' }), settings, provider)).status, 401)
  assert.equal(calls, 0)
})
test('valida método, tipo, JSON, tamaño del flujo y longitud de los documentos antes de inferir', async () => {
  const route = createRoute(() => assert.fail('Se registró una inferencia para una solicitud inválida.'))
  const run = (r: Request) => route(r, settings, { ...offlineProvider, infer: () => assert.fail('Solicitud inválida.') })
  assert.equal((await run(new Request(url))).status, 405)
  assert.equal((await run(post('{}', { ...headers, 'Content-Type': 'text/plain' }))).status, 415)
  for (const body of ['{', '{}', JSON.stringify({ ...documents, cv: ' ' }), JSON.stringify({ ...documents, cv: 'a'.repeat(12001) }),
    JSON.stringify({ ...documents, other: true })]) assert.equal((await run(post(body))).status, 400)
  assert.equal((await run(post('x'.repeat(100_000)))).status, 413)
})
test('informe simulado identificable y métricas sin documentos ni secretos', async () => {
  const metrics: object[] = []
  const response = await createRoute(m => metrics.push(m))(post(), settings, offlineProvider)
  assert.equal(response.status, 200)
  const parsed = successResponse.parse(await response.json()).report
  assert.equal(parsed.source, 'simulada')
  assert.deepEqual(parsed.gaps, ['Python', 'Docker'])
  assert.equal(parsed.score.percent, 72.7)
  assert.deepEqual(metrics.length, 1)
  for (const secret of [documents.cv, documents.job, settings.DEV_ANALYSIS_TOKEN]) assert.ok(!JSON.stringify(metrics).includes(secret))
  assert.match(JSON.stringify(metrics), /"inputTokens":null/)
})
test('JSON del modelo malformado conserva uso observado y descarta el contenido', async () => {
  const metrics: object[] = []
  const provider = { ...offlineProvider, infer: async () => ({ text: '{', usage: { input_tokens: 12 } }) }
  const res = await createRoute(m => metrics.push(m))(post(), settings, provider)
  assert.equal(res.status, 422)
  assert.equal(errorResponse.parse(await res.json()).error, 'invalid_output')
  assert.match(JSON.stringify(metrics), /"inputTokens":12/)
})
test('indisponibilidad del proveedor produce un error seguro sin reintentos', async () => {
  let calls = 0
  const provider = { ...offlineProvider, infer: async () => { calls++; throw new Error(documents.cv) } }
  const res = await createRoute(() => {})(post(), settings, provider)
  assert.equal(res.status, 503)
  assert.equal(errorResponse.parse(await res.json()).error, 'provider_unavailable')
  assert.equal(calls, 1)
})
test('la política de tres intentos y la exclusión concurrente se prueban con un doble local', async () => {
  let release!: () => void
  let started!: () => void
  const pending = new Promise<void>(r => { release = r })
  const firstCall = new Promise<void>(r => { started = r })
  const provider = { ...offlineProvider, source: 'real' as const, async infer() {
    started()
    await pending
    return { text: JSON.stringify(fixture) }
  } }
  const route = createRoute(() => {})
  const first = route(post(), settings, provider)
  await firstCall
  assert.equal((await route(post(), settings, provider)).status, 429)
  release()
  assert.equal((await first).status, 200)
  for (const status of [200, 200, 429]) assert.equal((await route(post(), settings, provider)).status, status)
})
test('contrato Responses en binding simulado: toma solo output_text del asistente y rechaza salidas incompletas', async () => {
  let incomplete = false
  const binding = { run: async (model: string, input: ResponsesInput) => {
    assert.equal(model, MODEL)
    assert.deepEqual(input.reasoning, { effort: 'low' })
    assert.equal(input.text?.format?.type, 'json_schema')
    assert.equal(input.stream, false)
    assert.equal(input.tools, undefined)
    assert.equal(input.input, JSON.stringify(documents))
    return { status: incomplete ? 'incomplete' : 'completed', usage: { output_tokens: 7 }, output: [
      { type: 'reasoning', summary: ['interno'] },
      { type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: JSON.stringify(fixture) }] },
    ] }
  } }
  const provider = workersAI(binding as unknown as Ai)
  assert.equal((await provider.infer(documents)).text, JSON.stringify(fixture))
  incomplete = true
  assert.deepEqual(await provider.infer(documents), { text: null, usage: { output_tokens: 7 } })
})
