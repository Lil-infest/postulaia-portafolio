import { z } from 'zod'
import { extractionSchema } from '../shared/advanced.ts'
import type { Documents, Report } from '../shared/advanced.ts'
import { INSTRUCTIONS } from './prompt.ts'

export const MODEL = '@cf/openai/gpt-oss-20b'
export const MODEL_MAX_CONTEXT_TOKENS = 128_000
export const MODEL_MAX_OUTPUT_TOKENS = 4096
const format = { name: 'resume_analysis', type: 'json_schema' as const, strict: true, schema: z.toJSONSchema(extractionSchema) }

export interface Provider {
  model: string
  source: Report['source']
  infer(documents: Documents): Promise<{ text: string | null; usage?: unknown }>
}

export function workersAI(ai: Ai): Provider {
  return {
    model: MODEL, source: 'real',
    async infer(documents) {
      const result = await ai.run(MODEL, {
        instructions: INSTRUCTIONS, input: JSON.stringify(documents),
        reasoning: { effort: 'low' }, text: { format }, max_output_tokens: MODEL_MAX_OUTPUT_TOKENS,
        stream: false, tool_choice: 'none', truncation: 'disabled',
      }, { signal: AbortSignal.timeout(90_000) })
      const { usage } = result
      if (result.error || result.incomplete_details || (result.status && result.status !== 'completed')) {
        return { text: null, usage }
      }
      const parts: string[] = []
      for (const item of result.output ?? []) {
        if (item.type === 'reasoning') continue
        if (item.type !== 'message' || item.status !== 'completed' || item.role !== 'assistant') return { text: null, usage }
        for (const part of item.content) {
          if (part.type !== 'output_text') return { text: null, usage }
          parts.push(part.text)
        }
      }
      return { text: parts.length ? parts.join('') : result.output_text ?? null, usage }
    },
  }
}
