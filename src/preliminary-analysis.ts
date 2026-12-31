export const DOCUMENT_LIMITS = { min: 20, max: 12_000 } as const

const competencyCatalog = {
  // Competencias técnicas
  React: ['React.js', 'ReactJS'],
  TypeScript: [],
  JavaScript: ['JS', 'ECMAScript'],
  Python: [],
  Java: [],
  'C#': ['C Sharp', 'CSharp'],
  'C++': ['CPP'],
  'Node.js': ['NodeJS', 'Node JS'],
  '.NET': ['Dotnet', 'ASP.NET'],
  HTML: ['HTML5'],
  CSS: ['CSS3'],
  SQL: [],
  PostgreSQL: ['Postgres'],
  MySQL: [],
  Git: [],
  GitHub: [],
  AWS: ['Amazon Web Services'],
  Azure: ['Microsoft Azure'],
  'Google Cloud': ['GCP', 'Google Cloud Platform'],
  Docker: [],
  Kubernetes: ['K8s'],
  Linux: [],
  Excel: ['Microsoft Excel'],
  'Power BI': ['PowerBI'],
  'Análisis de datos': ['Data analysis'],
  Scrum: [],

  // Competencias transversales e idiomas
  'Trabajo en equipo': ['Trabajo colaborativo', 'Teamwork'],
  Comunicación: ['Comunicación efectiva', 'Effective communication'],
  'Resolución de problemas': ['Solución de problemas', 'Problem solving'],
  Liderazgo: ['Leadership'],
  'Gestión del tiempo': ['Time management'],
  Adaptabilidad: ['Adaptability'],
  'Inglés': ['English', 'Idioma inglés'],
}

export type PreliminaryResult = {
  matched: string[]
  missing: string[]
}

function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

const searchableCompetencies = Object.entries(competencyCatalog).map(([name, aliases]) => {
  const expressions = [name, ...aliases].map((alias) =>
    normalize(alias)
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replaceAll(' ', '[\\s\\p{Pd}]+'),
  )

  // Los puntos internos de un identificador cuentan como parte de la palabra.
  const word = '[\\p{L}\\p{N}_]'
  const pattern = new RegExp(
    `(?<!${word})(?<!${word}\\.)(?:${expressions.join('|')})(?!${word}|\\.${word})`,
    'u',
  )
  return { name, pattern }
})

export function analyzePreliminary(cv: string, job: string): PreliminaryResult {
  const normalizedCv = normalize(cv)
  const normalizedJob = normalize(job)
  const result: PreliminaryResult = { matched: [], missing: [] }

  for (const { name, pattern } of searchableCompetencies) {
    if (pattern.test(normalizedJob)) {
      const group = pattern.test(normalizedCv) ? result.matched : result.missing
      group.push(name)
    }
  }

  return result
}

export function getDocumentError(text: string) {
  const trimmedLength = text.trim().length
  if (trimmedLength === 0) return 'Este campo es obligatorio.'
  if (trimmedLength < DOCUMENT_LIMITS.min) {
    return `Ingresa al menos ${DOCUMENT_LIMITS.min} caracteres de contenido.`
  }
  if (text.length > DOCUMENT_LIMITS.max) {
    return 'Reduce el documento a un máximo de 12.000 caracteres.'
  }
  return ''
}
