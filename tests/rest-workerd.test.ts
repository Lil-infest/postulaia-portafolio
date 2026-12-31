import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'

test('workerd rechaza redirect error y el adaptador bloquea el salto 307', async () => {
  const requests: { path?: string; authorization?: string }[] = []
  const server = createServer((request, response) => {
    requests.push({ path: request.url, authorization: request.headers.authorization })
    if (request.url === '/start') response.writeHead(307, { Location: '/destination' })
    response.end()
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  try {
    const bundle = await build({
      stdin: { resolveDir: process.cwd(), contents: `
        import { restWorkersAI } from './worker/rest-provider.ts'
        export default {
          async fetch(request, env) {
            try {
              if (new URL(request.url).pathname === '/error') {
                await fetch(env.ORIGIN + '/start', { redirect: 'error' })
                return new Response('unexpected')
              }
              const provider = restWorkersAI('a'.repeat(32), 'dummy', (_, init) =>
                fetch(env.ORIGIN + '/start', init))
              await provider.infer({ cv: 'Ficticio', job: 'Ficticio' })
              return new Response('unexpected')
            } catch (error) {
              return Response.json({ name: error.name, message: error.message, status: error.status })
            }
          }
        }` },
      bundle: true, write: false, format: 'esm', platform: 'browser',
    })
    const runtime = new Miniflare(convertV4MiniflareOptions({ workers: [{
      name: 'redirect-test', modules: true, script: bundle.outputFiles[0].text,
      compatibilityDate: '2026-12-07', bindings: { ORIGIN: 'http://127.0.0.1:' + address.port },
    }] }))
    try {
      const rejected = await (await runtime.dispatchFetch('http://localhost/error')).json()
      assert.equal(rejected.name, 'TypeError')
      assert.match(rejected.message, /invalid|redirect/i)
      assert.deepEqual(requests, [])
      const blocked = await (await runtime.dispatchFetch('http://localhost/manual')).json()
      assert.equal(blocked.status, 307)
      assert.deepEqual(requests, [{ path: '/start', authorization: 'Bearer dummy' }])
    } finally {
      await runtime.dispose()
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})
