import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { restWorkersAI, REST_MAX_TOKENS, selectProvider } from '../worker/rest-provider.ts'
import { consumption } from '../worker/metrics.ts'
import { createRoute } from '../worker/route.ts'
import { documents, fixture } from '../demo/fixture.ts'
import { INSTRUCTIONS } from '../worker/prompt.ts'
import { z } from 'zod'
import { extractionSchema, successResponse } from '../shared/advanced.ts'

const account = 'a'.repeat(32)
const token = randomBytes(32).toString('hex')
const envelope = (changes: object = {}) => ({
  success: true,
  result: {
    choices: [{ finish_reason: 'stop', message: {
      role: 'assistant', content: JSON.stringify(fixture), reasoning_content: 'Contenido interno descartado.',
    } }],
    usage: { prompt_tokens: 76, completion_tokens: 30, total_tokens: 106, neurons: 2.1999978 },
    ...changes,
  },
})

test('REST usa messages, esquema textual, max_tokens y normaliza uso sin razonamiento', async () => {
  let calls = 0
  const send: typeof fetch = async (url, init) => {
    calls++
    assert.equal(url, 'https://api.cloudflare.com/client/v4/accounts/' + account + '/ai/run/@cf/openai/gpt-oss-20b')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ' + token)
    assert.equal(init?.redirect, 'manual')
    const body = JSON.parse(String(init?.body))
    assert.deepEqual(Object.keys(body).sort(), ['max_tokens', 'messages'])
    assert.equal(body.max_tokens, REST_MAX_TOKENS)
    assert.ok(body.messages[0].content.startsWith(INSTRUCTIONS))
    assert.ok(body.messages[0].content.includes(JSON.stringify(z.toJSONSchema(extractionSchema))))
    assert.equal(body.messages[1].content, JSON.stringify(documents))
    return Response.json(envelope())
  }
  const output = await restWorkersAI(account, token, send).infer(documents)
  assert.equal(calls, 1)
  assert.equal(output.text, JSON.stringify(fixture))
  assert.ok(!JSON.stringify(output).includes('reasoning_content'))
  const metrics = consumption(output.usage)
  assert.equal(metrics.inputTokens, 76)
  assert.equal(metrics.outputTokens, 30)
  assert.equal(metrics.totalTokens, 106)
  assert.equal(metrics.neurons, 2.1999978)
  assert.equal(metrics.theoreticalUsd, (76 * 0.2 + 30 * 0.3) / 1e6)
  assert.equal(metrics.reasoningTokens, null)
})

test('rechaza errores, truncamientos, estructuras incompletas y JSON del modelo inválido', async () => {
  for (const body of [
    { ...envelope(), success: false },
    envelope({ choices: [] }),
    envelope({ choices: [{ finish_reason: 'length', message: { role: 'assistant', content: '{}' } }] }),
    envelope({ choices: [{ message: { role: 'assistant', content: '{}' } }] }),
    envelope({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '{' } }] }),
    envelope({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ ...fixture, percent: 100 }) } }] }),
    envelope({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ ...fixture, requirements: [{ ...fixture.requirements[0], cvQuote: 'Inventado' }] }) } }] }),
  ]) {
    const provider = restWorkersAI(account, token, async () => Response.json(body))
    const request = new Request('http://localhost/api/development/analysis', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(documents),
    })
    const response = await createRoute(() => {})(request, {
      ANALYSIS_MODE: 'development', DEV_ANALYSIS_TOKEN: token, ANALYSIS_PROVIDER: 'rest',
    }, provider)
    assert.equal(response.status, 422)
  }
})

test('HTTP fallido, red y JSON remoto malformado no provocan reintentos ni filtran errores', async () => {
  for (const failure of ['http', 'network', 'json']) {
    let calls = 0
    const provider = restWorkersAI(account, token, async () => {
      calls++
      if (failure === 'network') throw new Error('red')
      return new Response('contenido remoto privado', { status: failure === 'http' ? 429 : 200 })
    })
    if (failure === 'json') assert.equal((await provider.infer(documents)).text, null)
    else await assert.rejects(provider.infer(documents))
    assert.equal(calls, 1)
  }
})

test('selección explícita, ausencia de credenciales y límite REST de un intento', async () => {
  assert.equal(selectProvider({}), undefined)
  assert.equal(selectProvider({ ANALYSIS_PROVIDER: 'rest' }), undefined)
  assert.equal(selectProvider({ ANALYSIS_PROVIDER: 'otro' }), undefined)
  assert.equal(selectProvider({ ANALYSIS_PROVIDER: 'binding' }), undefined)
  assert.equal(selectProvider({ ANALYSIS_PROVIDER: 'rest', WORKERS_AI_ACCOUNT_ID: '../otro', WORKERS_AI_TOKEN: token }), undefined)
  assert.equal(selectProvider({ ANALYSIS_PROVIDER: 'rest', WORKERS_AI_ACCOUNT_ID: account, WORKERS_AI_TOKEN: token })?.source, 'real')
  let calls = 0
  const provider = restWorkersAI(account, token, async () => { calls++; return Response.json(envelope()) })
  const route = createRoute(() => {})
  const request = () => new Request('http://localhost/api/development/analysis', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(documents),
  })
  const settings = { ANALYSIS_MODE: 'development', ANALYSIS_PROVIDER: 'rest', DEV_ANALYSIS_TOKEN: token }
  assert.equal((await route(request(), {}, provider)).status, 503)
  const valid = await route(request(), settings, provider)
  assert.equal(valid.status, 200)
  assert.equal(successResponse.parse(await valid.json()).report.score.percent, 72.7)
  assert.equal((await route(request(), settings, provider)).status, 429)
  assert.equal(calls, 1)
})
