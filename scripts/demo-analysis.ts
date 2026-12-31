import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { documents, offlineProvider } from '../demo/fixture.ts'
import { createRoute } from '../worker/route.ts'
import { errorResponse, failureMessages, successResponse } from '../shared/advanced.ts'

if (process.argv.includes('--real') || process.argv.includes('--cr033-rest-once')) {
  throw new Error('La inferencia real está deshabilitada durante CR05.')
}
const token = randomBytes(32).toString('hex')
const directory = resolve('.wrangler/cr03')
await mkdir(directory, { recursive: true })
const request = new Request('http://127.0.0.1:8787/api/development/analysis', {
  method: 'POST', redirect: 'error', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  body: JSON.stringify(documents),
})

console.info('Generando el informe simulado offline…')
const response = await createRoute()(request, { ANALYSIS_MODE: 'development', DEV_ANALYSIS_TOKEN: token }, offlineProvider)
const body = await response.json()
const result = response.ok ? successResponse.parse(body) : errorResponse.parse(body)
const path = resolve(directory, crypto.randomUUID() + '.json')
const artifact = 'report' in result ? result.report : { version: 1, error: result.error }
if ('source' in artifact && artifact.source !== 'simulada') throw new Error('Origen de informe inesperado.')
await writeFile(path, JSON.stringify(artifact, null, 2), { flag: 'wx' })
console.info('Resultado del caso ficticio guardado para revisión:', path)
console.info('Para repetirlo en el navegador, inicia el Worker local con D1 y selecciona «Analizar caso ficticio».')
if (result.requestId) console.info('Solicitud:', result.requestId)
if ('error' in artifact) {
  console.error('HTTP', response.status, failureMessages[artifact.error])
  process.exitCode = 1
}
