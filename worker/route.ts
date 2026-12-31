import { z } from 'zod'
import { DOCUMENT_LIMITS } from '../src/preliminary-analysis.ts'
import { makeReport } from './analysis.ts'
import { consumption } from './metrics.ts'
import { PROMPT_VERSION } from './prompt.ts'
import type { Provider } from './provider.ts'
import { ProviderHttpError } from './provider-http-error.ts'

const document = z.string().max(DOCUMENT_LIMITS.max).trim().min(DOCUMENT_LIMITS.min)
const inputSchema = z.strictObject({ cv: document, job: document })
const MAX_BYTES = 96 * 1024
export type Settings = { ANALYSIS_MODE?: string; DEV_ANALYSIS_TOKEN?: string; CLP_PER_USD?: string; ANALYSIS_PROVIDER?: string }
class BodyTooLarge extends Error {}

async function readDocuments(request: Request) {
  if (Number(request.headers.get('Content-Length')) > MAX_BYTES) throw new BodyTooLarge()
  const reader = request.body?.getReader()
  if (!reader) throw new Error('input')
  let size = 0
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
  let body = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) {
        await reader.cancel()
        throw new BodyTooLarge()
      }
      body += decoder.decode(value, { stream: true })
    }
    return inputSchema.parse(JSON.parse(body + decoder.decode()))
  } finally {
    reader.releaseLock()
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

export function createRoute(log: (metric: object) => void = console.info) {
  let attempts = 0
  let busy = false
  return async (request: Request, settings: Settings, provider?: Provider) => {
    if (new URL(request.url).pathname !== '/api/development/analysis') return new Response(null, { status: 404 })
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
    const token = settings.DEV_ANALYSIS_TOKEN
    if (settings.ANALYSIS_MODE !== 'development' || !provider || !token || token.length < 32) {
      return json({ error: 'disabled' }, 503)
    }
    if (request.headers.get('Authorization') !== 'Bearer ' + token) return json({ error: 'unauthorized' }, 401)
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json({ error: 'content_type' }, 415)
    }
    let documents
    try {
      documents = await readDocuments(request)
    } catch (error) {
      return error instanceof BodyTooLarge ? json({ error: 'body_size' }, 413) : json({ error: 'invalid_input' }, 400)
    }
    const attemptLimit = settings.ANALYSIS_PROVIDER === 'rest' ? 1 : 3
    if (busy || (provider.source === 'real' && attempts >= attemptLimit)) return json({ error: 'development_limit' }, 429)
    const requestId = crypto.randomUUID()
    const start = Date.now()
    let category: string | null = 'provider_unavailable'
    let usage: unknown
    let status = 'error'
    busy = true
    if (provider.source === 'real') attempts++
    try {
      const output = await provider.infer(documents)
      usage = output.usage
      category = 'invalid_output'
      if (!output.text || output.text.length > 48_000) throw new Error('incomplete')
      const report = makeReport(JSON.parse(output.text), documents, provider.source)
      status = report.score.status
      category = null
      return json({ requestId, report })
    } catch (error) {
      if (category === 'provider_unavailable' && provider.source === 'real' && error instanceof Error) {
        const code = /(?:^|:\s*)(\d{4})\s*:/u.exec(error.message)?.[1]
        const details = error.message.match(/\b(?:schema|truncation|instructions|tool_choice|response_format|text\.format|max_output_tokens|unsupported|authorization|quota|invalid|fetch failed|timeout)\b/giu)
        const providerHttpStatus = error instanceof ProviderHttpError ? error.status : null
        const providerFailure = providerHttpStatus === null ? null :
          providerHttpStatus >= 300 && providerHttpStatus < 400 ? 'redirect_blocked' : 'http_error'
        log({ requestId, providerCode: code ?? null, providerDetails: [...new Set(details)],
          providerHttpStatus, providerFailure })
      }
      if (category === 'invalid_output' && error instanceof Error && error.message === 'too_many_requirements') {
        category = 'too_many_requirements'
      }
      return json({ requestId, error: category }, category === 'provider_unavailable' ? 503 : 422)
    } finally {
      busy = false
      log({ requestId, model: provider.model, source: provider.source, promptVersion: PROMPT_VERSION,
        status, latencyMs: Date.now() - start, errorCategory: category, ...consumption(usage, settings.CLP_PER_USD) })
    }
  }
}
