import { extractionSchema } from '../shared/advanced.ts'
import type { Documents, Report, Requirement } from '../shared/advanced.ts'

const weights = { esencial: 3, deseable: 2, complementario: 1 }
const matches = { demostrada: 1, parcial: 0.5, 'sin evidencia': 0 }

export function scoreRequirements(requirements: Pick<Requirement, 'importance' | 'match'>[]): Report['score'] {
  let earned = 0
  let possible = 0
  for (const { importance, match } of requirements) {
    if (!Object.hasOwn(weights, importance) || !Object.hasOwn(matches, match)) throw new Error('category')
    possible += weights[importance]
    earned += weights[importance] * matches[match]
  }
  if (!possible) return { status: 'insuficiente', earned: 0, possible: 0, percent: null }
  return { status: 'evaluado', earned, possible, percent: Math.round(earned / possible * 1000) / 10 }
}

function normalize(value: string) {
  return value.normalize('NFC').toLowerCase().replace(/\s+/gu, ' ').trim()
}

function hasQuote(document: string, quote: string, positive = false) {
  const phrase = normalize(quote)
  const negative = /\b(?:sin (?:experiencia|conocimientos?|dominio)|no (?:tengo|manejo|domino|conozco|he trabajado|cuento con))\b/u
  for (let start = document.indexOf(phrase); start >= 0; start = document.indexOf(phrase, start + 1)) {
    const end = start + phrase.length
    if (/[\p{L}\p{N}_]/u.test(document.charAt(start - 1)) && /^[\p{L}\p{N}_]/u.test(phrase)) continue
    if (/[\p{L}\p{N}_]/u.test(document.charAt(end)) && /[\p{L}\p{N}_]$/u.test(phrase)) continue
    const prefix = document.slice(Math.max(0, start - 90), start).split(/[.;!?\n]/u).at(-1) ?? ''
    if (positive && (negative.test(prefix + phrase) || /^\s*[:(–-]\s*sin experiencia\b/u.test(document.slice(end)))) continue
    return true
  }
  return false
}

export function makeReport(value: unknown, docs: Documents, source: Report['source']): Report {
  const parsed = extractionSchema.parse(value)
  if (parsed.exceedsLimit) throw new Error('too_many_requirements')
  const names = new Set<string>()
  const cv = normalize(docs.cv)
  const job = normalize(docs.job)
  for (const req of parsed.requirements) {
    const name = normalize(req.name).normalize('NFD').replace(/\p{M}/gu, '')
    if (names.has(name)) throw new Error('duplicate')
    names.add(name)
    if (!hasQuote(job, req.jobQuote)) throw new Error('job_evidence')
    if (req.cvQuote === null) {
      if (req.match !== 'sin evidencia') throw new Error('missing_evidence')
    } else if (!hasQuote(cv, req.cvQuote, req.match !== 'sin evidencia')) throw new Error('cv_evidence')
  }
  const requirements = parsed.requirements.map(req => ({ ...req, weight: weights[req.importance] }))
  return {
    version: 1, source, requirements, warnings: parsed.warnings, score: scoreRequirements(requirements),
    strengths: requirements.filter(r => r.match === 'demostrada').map(r => r.name),
    gaps: requirements.filter(r => r.match !== 'demostrada').map(r => r.name),
    recommendations: [...new Set(requirements.flatMap(r => r.recommendation ? [r.recommendation] : []))],
  }
}
