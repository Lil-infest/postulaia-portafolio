import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exampleDocuments } from '../src/example.ts'
import { analyzePreliminary, DOCUMENT_LIMITS, getDocumentError } from '../src/preliminary-analysis.ts'

test('el ejemplo ficticio devuelve las seis coincidencias y las dos ausencias esperadas', () => {
  const result = analyzePreliminary(exampleDocuments.cv, exampleDocuments.job)
  assert.deepEqual(result.matched, ['React', 'TypeScript', 'SQL', 'Git', 'AWS', 'Trabajo en equipo'])
  assert.deepEqual(result.missing, ['Docker', 'Inglés'])
})

test('normaliza mayúsculas, acentos Unicode y separadores en expresiones completas', () => {
  const result = analyzePreliminary(
    'INGLES, comunicacio\u0301n, gestión–del tiempo y TRABAJO\nEN\tEQUIPO.',
    'Inglés, comunicación efectiva, gestión del tiempo y trabajo en equipo.',
  )
  assert.deepEqual(result.matched, ['Trabajo en equipo', 'Comunicación', 'Gestión del tiempo', 'Inglés'])
  assert.deepEqual(result.missing, [])
})

test('reconoce alias y cuenta una sola vez cada competencia de la oferta', () => {
  const result = analyzePreliminary(
    'ReactJS, Postgres, Amazon Web Services, teamwork y English.',
    'React, React.js, REACTJS, PostgreSQL, AWS, Amazon Web Services, trabajo colaborativo e inglés.',
  )
  assert.deepEqual(result.matched, ['React', 'PostgreSQL', 'AWS', 'Trabajo en equipo', 'Inglés'])
  assert.deepEqual(result.missing, [])
})

test('evita subcadenas en palabras, identificadores y tecnologías distintas', () => {
  const result = analyzePreliminary(
    'Preact, GitHub, PostgreSQL, JavaScript, Node.js, SQL2, SUPER_AWS y dockerizado.',
    'React, Git, SQL, Java, AWS y Docker.',
  )
  assert.deepEqual(result.matched, [])
  assert.deepEqual(result.missing, ['React', 'Java', 'SQL', 'Git', 'AWS', 'Docker'])
})

test('reconoce símbolos significativos en C++, C#, Node.js y .NET', () => {
  const result = analyzePreliminary('C++, C#, Node.js y .NET.', 'CPP, C Sharp, NodeJS y ASP.NET.')
  assert.deepEqual(result.matched, ['C#', 'C++', 'Node.js', '.NET'])
  assert.deepEqual(analyzePreliminary('C++Builder y NodeXJS.', 'C++ y Node.js.').missing, ['C++', 'Node.js'])
})

test('omite las competencias del CV que la oferta no menciona', () => {
  assert.deepEqual(analyzePreliminary('Git y AWS.', 'AWS.'), { matched: ['AWS'], missing: [] })
})

test('conserva el significado literal incluso ante una negación', () => {
  assert.deepEqual(analyzePreliminary('Sin experiencia en Docker.', 'Docker.').matched, ['Docker'])
})

test('devuelve listas vacías para una oferta sin términos del catálogo', () => {
  assert.deepEqual(analyzePreliminary('React', 'Jornada completa, modalidad mixta.'), {
    matched: [],
    missing: [],
  })
})

test('valida documentos vacíos, demasiado cortos y demasiado largos', () => {
  assert.match(getDocumentError('  \n '), /obligatorio/)
  assert.match(getDocumentError(`  ${'a'.repeat(DOCUMENT_LIMITS.min - 1)}  `), /al menos/)
  assert.match(getDocumentError(` ${'a'.repeat(DOCUMENT_LIMITS.max)}`), /máximo/)
  assert.equal(getDocumentError('a'.repeat(DOCUMENT_LIMITS.min)), '')
  assert.equal(getDocumentError('a'.repeat(DOCUMENT_LIMITS.max)), '')
})
