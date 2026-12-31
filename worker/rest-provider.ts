import { z } from 'zod'
import { extractionSchema } from '../shared/advanced.ts'
import { INSTRUCTIONS } from './prompt.ts'
import { MODEL, MODEL_MAX_OUTPUT_TOKENS, workersAI } from './provider.ts'
import type { Provider } from './provider.ts'
import { ProviderHttpError } from './provider-http-error.ts'

export const REST_MAX_TOKENS = MODEL_MAX_OUTPUT_TOKENS
const schemaInstruction = '\nDevuelve exclusivamente un objeto JSON que cumpla este esquema. Sin bloques Markdown.\n' +
  JSON.stringify(z.toJSONSchema(extractionSchema))

const usageSchema = z.object({
  prompt_tokens: z.int().nonnegative().optional(),
  completion_tokens: z.int().nonnegative().optional(),
  total_tokens: z.int().nonnegative().optional(),
  neurons: z.number().nonnegative().finite().optional(),
  completion_tokens_details: z.object({ reasoning_tokens: z.int().nonnegative().optional() }).optional(),
})

// Zod elimina los campos ajenos al contrato, incluido cualquier reasoning_content.
const envelopeSchema = z.object({
  success: z.literal(true),
  errors: z.array(z.unknown()).max(0).optional(),
  result: z.object({
    choices: z.array(z.object({
      finish_reason: z.string(),
      message: z.object({
        role: z.literal('assistant'),
        content: z.string().max(48_000),
        refusal: z.string().nullable().optional(),
      }),
    })).length(1),
  }),
})

export function restWorkersAI(accountId: string, token: string, send: typeof fetch = fetch): Provider {
  return {
    model: MODEL,
    source: 'real',
    async infer(documents) {
      const response = await send(
        'https://api.cloudflare.com/client/v4/accounts/' + accountId + '/ai/run/' + MODEL,
        {
          method: 'POST',
          redirect: 'manual',
          signal: AbortSignal.timeout(90_000),
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: [
              { role: 'system', content: INSTRUCTIONS + schemaInstruction },
              { role: 'user', content: JSON.stringify(documents) },
            ],
            max_tokens: REST_MAX_TOKENS,
          }),
        },
      )
      if (!response.ok) {
        await response.body?.cancel()
        throw new ProviderHttpError(response.status)
      }
      // Limita también el cuerpo remoto antes de analizarlo como JSON.
      const reader = response.body?.getReader()
      if (!reader) throw new Error('empty_response')
      const decoder = new TextDecoder()
      let text = ''
      let size = 0
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          size += value.byteLength
          if (size > 512 * 1024) {
            await reader.cancel()
            throw new Error('response_size')
          }
          text += decoder.decode(value, { stream: true })
        }
      } finally {
        reader.releaseLock()
      }
      let raw: unknown
      try {
        raw = JSON.parse(text + decoder.decode())
      } catch {
        return { text: null }
      }
      const result = z.object({ result: z.object({ usage: usageSchema.optional() }) }).safeParse(raw)
      const reported = result.success ? result.data.result.usage : undefined
      const usage = reported ? {
        input_tokens: reported.prompt_tokens,
        output_tokens: reported.completion_tokens,
        total_tokens: reported.total_tokens,
        neurons: reported.neurons,
        output_tokens_details: { reasoning_tokens: reported.completion_tokens_details?.reasoning_tokens },
      } : undefined
      const envelope = envelopeSchema.safeParse(raw)
      if (!envelope.success) return { text: null, usage }
      const choice = envelope.data.result.choices[0]
      return {
        text: choice.finish_reason === 'stop' && !choice.message.refusal ? choice.message.content : null,
        usage,
      }
    },
  }
}

export type ProviderSettings = {
  ANALYSIS_PROVIDER?: string
  WORKERS_AI_ACCOUNT_ID?: string
  WORKERS_AI_TOKEN?: string
}

export function selectProvider(settings: ProviderSettings, ai?: Ai): Provider | undefined {
  if (settings.ANALYSIS_PROVIDER === 'binding') return ai ? workersAI(ai) : undefined
  if (settings.ANALYSIS_PROVIDER === 'rest' &&
    /^[a-f0-9]{32}$/iu.test(settings.WORKERS_AI_ACCOUNT_ID ?? '') &&
    settings.WORKERS_AI_TOKEN?.trim()) {
    return restWorkersAI(settings.WORKERS_AI_ACCOUNT_ID!, settings.WORKERS_AI_TOKEN)
  }
  return undefined
}
