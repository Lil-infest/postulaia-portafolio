import { z } from 'zod'

export const MAX_REQUIREMENTS = 16
const shortText = (max: number) => z.string().trim().min(1).max(max)
export const requirementSchema = z.strictObject({
  name: shortText(90),
  description: shortText(240),
  importance: z.enum(['esencial', 'deseable', 'complementario']),
  match: z.enum(['demostrada', 'parcial', 'sin evidencia']),
  jobQuote: shortText(320),
  cvQuote: shortText(320).nullable(),
  justification: shortText(320),
  recommendation: shortText(240).nullable(),
})

export const extractionSchema = z.strictObject({
  exceedsLimit: z.boolean(),
  requirements: z.array(requirementSchema).max(MAX_REQUIREMENTS),
  warnings: z.array(shortText(240)).max(6),
})

export type Requirement = z.infer<typeof requirementSchema>
export type Documents = { cv: string; job: string }
export const reportSchema = z.strictObject({
  version: z.literal(1),
  source: z.enum(['real', 'simulada']),
  requirements: z.array(requirementSchema.extend({ weight: z.int().min(1).max(3) })).max(MAX_REQUIREMENTS),
  warnings: extractionSchema.shape.warnings,
  strengths: z.array(shortText(90)).max(MAX_REQUIREMENTS),
  gaps: z.array(shortText(90)).max(MAX_REQUIREMENTS),
  recommendations: z.array(shortText(240)).max(MAX_REQUIREMENTS),
  score: z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('insuficiente'), earned: z.literal(0), possible: z.literal(0), percent: z.null() }),
    z.strictObject({ status: z.literal('evaluado'), earned: z.number().nonnegative(), possible: z.int().positive(), percent: z.number().min(0).max(100) }),
  ]),
})
export type Report = z.infer<typeof reportSchema>

export const failureMessages = {
  disabled: 'La inferencia está deshabilitada en este entorno.',
  unauthorized: 'La autorización de desarrollo no es válida.',
  development_limit: 'Hay una consulta en curso o se alcanzó el límite de desarrollo.',
  provider_unavailable: 'Workers AI no pudo completar la consulta.',
  invalid_output: 'La salida no superó la validación de estructura o evidencias.',
  too_many_requirements: 'La oferta supera el límite de requisitos. Usa una oferta más acotada.',
  body_size: 'El cuerpo de la solicitud supera el límite permitido.',
  invalid_input: 'Revisa los campos y la longitud de ambos documentos.',
  content_type: 'La solicitud debe usar application/json.',
}
export const failureSchema = z.strictObject({
  version: z.literal(1),
  error: z.enum(Object.keys(failureMessages) as (keyof typeof failureMessages)[]),
})
export const successResponse = z.strictObject({ requestId: z.uuid(), report: reportSchema })
export const errorResponse = z.strictObject({ requestId: z.uuid().optional(), error: failureSchema.shape.error })
