import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { test } from 'node:test'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { unstable_splitSqlQuery } from 'wrangler'
import { offlineProvider } from '../demo/fixture.ts'
import { createCreditRoute } from '../worker/credits-route.ts'
import { reserveCredit, settleCredit } from '../worker/credits.ts'
import { consumption } from '../worker/metrics.ts'
import { reconcileBudget, RESERVED_NEURONS } from '../worker/budget.ts'
import { digest } from '../worker/demo-session.ts'
import { ADMIN_PATH } from '../shared/admin.ts'
import worker from '../worker/index.ts'

const alice = randomBytes(32).toString('hex')
const bruno = randomBytes(32).toString('hex')
const configured = { CR04_MODE: 'simulated', CR04_ALICE_TOKEN: alice, CR04_BRUNO_TOKEN: bruno, CR05_DAILY_NEURONS: '80000' }
const metric = { ...consumption(undefined), model: 'fake', promptVersion: 'fake', latencyMs: 0 }

function request(key: string, scope = 'personal', token = alice, extra: RequestInit = {}) {
  return new Request('http://localhost/api/development/credits/' + scope, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': key },
    ...extra,
  })
}
async function apply(db: D1Database, file: string) {
  const statements = unstable_splitSqlQuery(await readFile(file, 'utf8'))
  await db.batch(statements.map(sql => db.prepare(sql)))
}
async function seed(db: D1Database) {
  await apply(db, 'demo/credits-seed.sql')
}
async function balance(db: D1Database, account: string) {
  return db.prepare('SELECT available FROM credit_accounts WHERE id = ?').bind(account).first<number>('available')
}

async function withDatabase(run: (context: {
  db: D1Database
  dispatch: (req: Request) => ReturnType<Miniflare['dispatchFetch']>
  restart: () => Promise<D1Database>
}) => Promise<void>, seedCredits: number | null = 2) {
  const parent = resolve('.wrangler/cr04-tests')
  await mkdir(parent, { recursive: true })
  const directory = await mkdtemp(resolve(parent, 'd1-'))
  assert.equal(dirname(directory), parent)
  const bundle = await build({
    entryPoints: ['worker/index.ts'], bundle: true, write: false, format: 'esm', platform: 'browser',
  })
  const start = () => new Miniflare({ ...convertV4MiniflareOptions({
    workers: [{
      name: 'cr04-test', modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-12-07',
      d1Databases: { CR04_DB: 'credits-test' }, bindings: {
        ...configured, CR06_MODE: 'demo', CR07_MODE: 'demo', ANALYSIS_MODE: 'development', ANALYSIS_PROVIDER: 'rest',
        DEV_ANALYSIS_TOKEN: alice, WORKERS_AI_ACCOUNT_ID: 'a'.repeat(32), WORKERS_AI_TOKEN: 'ficticio',
      },
    }],
  }), resourcePersistencePath: directory, resourceTmpPath: directory })
  let runtime = start()
  const dispatch = async (req: Request) => runtime.dispatchFetch(req.url, {
    method: req.method, headers: Object.fromEntries(req.headers),
    body: req.body === null ? undefined : await req.text(),
  })
  try {
    const db = await runtime.getD1Database('CR04_DB')
    await apply(db, 'migrations/0001_credits.sql')
    await apply(db, 'migrations/0002_analysis_budget.sql')
    if (seedCredits !== null) {
      const sql = (await readFile('demo/credits-seed.sql', 'utf8')).replaceAll("'grant', 2", "'grant', " + seedCredits)
      await db.batch(unstable_splitSqlQuery(sql).map(statement => db.prepare(statement)))
    }
    await apply(db, 'migrations/0003_demo_commerce.sql')
    await apply(db, 'migrations/0004_admin_dashboard.sql')
    await run({ db, dispatch, restart: async () => {
      await runtime.dispose()
      runtime = start()
      return runtime.getD1Database('CR04_DB')
    } })
  } finally {
    await runtime.dispose()
    await rm(directory, { recursive: true, force: true })
  }
}

test('CR07 protege el panel y agrega métricas de D1 sin exponer cuentas ni documentos', async () => {
  await withDatabase(async ({ db, dispatch }) => {
    const origin = 'http://localhost'
    const admin = (command: string, headers: HeadersInit = {}, method = 'GET') =>
      dispatch(new Request(origin + ADMIN_PATH + command, { method, headers }))
    assert.equal((await admin('dashboard')).status, 401)
    assert.equal((await admin('dashboard', { Authorization: 'Bearer ' + alice })).status, 401)
    const localSettings = { ...configured, CR04_DB: db, CR07_MODE: 'demo' }
    assert.equal((await worker.fetch(new Request('http://example.com' + ADMIN_PATH + 'dashboard'), localSettings)).status, 503)
    const remoteCredit = new Request(request('remote').url.replace('localhost', 'example.com'), request('remote'))
    assert.equal((await worker.fetch(remoteCredit, localSettings)).status, 503)
    assert.equal((await worker.fetch(new Request(origin + ADMIN_PATH + 'dashboard'), configured)).status, 503)

    const code = randomBytes(32).toString('hex')
    await db.prepare("INSERT INTO admin_access VALUES (1, ?, 'code', unixepoch() - 1)").bind(await digest(code)).run()
    const login = () => admin('login', { Origin: origin, 'X-Admin-Code': code }, 'POST')
    assert.equal((await login()).status, 401)
    await db.prepare('UPDATE admin_access SET expires_at = unixepoch() + 600').run()
    assert.equal((await admin('login', { Origin: 'http://example.com', 'X-Admin-Code': code }, 'POST')).status, 403)
    const claims = await Promise.all([login(), login()])
    assert.deepEqual(claims.map(response => response.status).sort(), [200, 401])
    const setCookie = claims.find(response => response.ok)?.headers.get('Set-Cookie') ?? ''
    assert.match(setCookie, /HttpOnly; SameSite=Strict/u)
    const headers = { Cookie: setCookie.split(';')[0] }
    const emptyReply = await admin('dashboard', headers)
    assert.equal(emptyReply.headers.get('Cache-Control'), 'no-store')
    const empty = await emptyReply.json()
    assert.equal(empty.blocked, 0)
    assert.equal(empty.succeeded, 0)
    assert.equal(empty.failed, 0)
    assert.equal(empty.reserved, 0)
    assert.equal(empty.available, 80000)
    for (const field of ['inputTokens', 'outputTokens', 'totalTokens', 'neurons', 'latencyMs', 'theoreticalUsd',
      'consumed', 'credits', 'institutionalCredits']) assert.equal(empty[field], null, field)
    assert.equal(await db.prepare('SELECT slot FROM admin_access WHERE token_hash = ?').bind(code).first(), null)

    await seed(db)
    const demo = (command: string, cookie = '') => dispatch(new Request(origin + '/api/development/demo/' + command, {
      method: 'POST', headers: { Origin: origin, Cookie: cookie, 'Idempotency-Key': 'award' },
    }))
    const personal = (await demo('personal')).headers.get('Set-Cookie')?.split(';')[0] ?? ''
    assert.equal((await demo('purchase', personal)).status, 200)
    assert.equal((await admin('dashboard', { Cookie: personal })).status, 401)
    const institution = (await demo('institutional')).headers.get('Set-Cookie')?.split(';')[0] ?? ''
    assert.equal((await admin('dashboard', { Cookie: institution })).status, 401)

    const withUsage = createCreditRoute({ ...offlineProvider, async infer(docs) {
      return { ...await offlineProvider.infer(docs),
        usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30, neurons: 12.25 } }
    } })
    assert.equal((await withUsage(request('north', 'institutional'), localSettings)).status, 200)
    const withFailure = createCreditRoute({ ...offlineProvider, async infer() { throw new Error('fake failure') } })
    assert.equal((await withFailure(request('south', 'institutional', bruno), localSettings)).status, 200)
    assert.equal((await dispatch(request('personal', 'personal'))).status, 200)
    assert.equal((await dispatch(request('personal', 'personal'))).status, 200)
    assert.equal((await dispatch(request('blocked', 'institutional', 'invalid'))).status, 401)
    const monitored = await (await admin('dashboard?institution=norte', headers)).json()
    assert.equal(monitored.succeeded, 2)
    assert.equal(monitored.failed, 1)
    assert.equal(monitored.blocked, 1)
    assert.equal(monitored.inputTokens, 10)
    assert.equal(monitored.inputSamples, 1)
    assert.equal(monitored.samples, 3)
    assert.equal(monitored.neurons, 12.25)
    assert.equal(monitored.consumed, 13)
    assert.equal(monitored.reserved, RESERVED_NEURONS * 2)
    assert.equal(monitored.available, 80000 - 13 - RESERVED_NEURONS * 2)
    assert.equal(monitored.purchases, 1)
    assert.equal(monitored.purchasedCredits, 5)
    assert.equal(monitored.refunds, 1)
    assert.equal(monitored.institutions, 2)
    assert.equal(monitored.institutionalCredits, 3)
    assert.equal(monitored.institutionalSucceeded, 1)
    assert.equal(monitored.institutionalFailed, 1)
    assert.doesNotMatch(JSON.stringify(monitored), /alice|bruno|norte|south|demo_details|token_hash/u)

    await db.prepare('UPDATE admin_access SET expires_at = unixepoch() - 1').run()
    assert.equal((await admin('dashboard', headers)).status, 401)
    await db.prepare('UPDATE admin_access SET expires_at = unixepoch() + 600').run()
    assert.equal((await admin('logout', { ...headers, Origin: 'http://example.com' }, 'POST')).status, 403)
    assert.equal((await admin('logout', { ...headers, Origin: origin }, 'POST')).status, 200)
    assert.equal((await admin('dashboard', headers)).status, 401)
  }, null)
})

test('D1 local: persistencia, idempotencia, contención, aislamiento y devolución', async t => {
  await withDatabase(async ({ db: initial, dispatch, restart }) => {
    let db = initial
    await t.test('ruta Worker, semilla repetible y relectura tras reiniciar workerd', async () => {
      const legacy = new Request('http://localhost/api/development/analysis', { method: 'POST' })
      assert.equal((await dispatch(legacy)).status, 503)
      const original = await dispatch(request('persist'))
      const report = await original.json() as { status: string; score: { percent: number } }
      assert.equal(original.status, 200)
      assert.equal(report.status, 'consumed')
      assert.equal(report.score.percent, 72.7)
      assert.equal(await balance(db, 'personal-alice'), 1)
      db = await restart()
      await seed(db)
      assert.equal(await balance(db, 'personal-alice'), 1)
      assert.deepEqual(await (await dispatch(request('persist'))).json(), report)
      const stored = await db.prepare(`SELECT m.* FROM analysis_metrics m
        JOIN analysis_requests r ON r.id = m.request_id WHERE r.idempotency_key = 'persist'`).first()
      assert.equal(stored?.source, 'simulada')
      assert.equal(stored?.input_tokens, null)
      assert.equal(stored?.prompt_version, 'resume-analysis-v1')
    })

    await t.test('solicitudes concurrentes al último crédito no sobregiran ni duplican inferencia', async () => {
      let calls = 0
      const provider = { ...offlineProvider, infer: async (input: Parameters<typeof offlineProvider.infer>[0]) => {
        calls++
        return offlineProvider.infer(input)
      } }
      const routes = [createCreditRoute(provider), createCreditRoute(provider)]
      const settings = { ...configured, CR04_DB: db }
      const results = await Promise.all([
        routes[0](request('race'), settings), routes[1](request('race'), settings), routes[1](request('other'), settings),
      ])
      assert.equal(await balance(db, 'personal-alice'), 0)
      assert.equal(calls, 1)
      const statuses = results.map(r => r.status)
      assert.ok(statuses.includes(402))
      assert.ok(statuses.includes(200))
      assert.equal((await routes[0](request('new'), settings)).status, 402)
      assert.equal(await db.prepare(`SELECT count(*) AS n FROM credit_transactions
        WHERE account_id = 'personal-alice' AND kind = 'reserve'`).first('n'), 2)
    })

    await t.test('identidad desde servidor, cuentas aisladas y conflicto entre ámbitos', async () => {
      assert.equal((await dispatch(request('forged', 'institutional', 'wrong'))).status, 401)
      assert.equal((await dispatch(request('override', 'institutional', alice, {
        body: JSON.stringify({ userId: 'bruno', institutionId: 'sur', role: 'admin' }),
      }))).status, 400)
      const north = await dispatch(request('organization', 'institutional'))
      assert.equal(north.status, 200)
      assert.equal((await dispatch(request('organization'))).status, 409)
      const south = await dispatch(request('organization', 'institutional', bruno))
      assert.equal(south.status, 200)
      assert.notDeepEqual(await north.json(), await south.json())
      assert.equal(await balance(db, 'institucion-norte'), 1)
      assert.equal(await balance(db, 'institucion-sur'), 1)
      await db.prepare("UPDATE institution_memberships SET active = 0 WHERE user_id = 'alice'").run()
      assert.equal((await dispatch(request('organization', 'institutional'))).status, 403)
      assert.equal((await dispatch(request('after-revoke', 'institutional'))).status, 403)
    })

    await t.test('fallo de análisis devuelve una vez y el cierre repetido conserva métricas', async () => {
      let calls = 0
      const route = createCreditRoute({ ...offlineProvider, infer: async () => { calls++; throw new Error('ficticio') } })
      const settings = { ...configured, CR04_DB: db }
      const first = await (await route(request('failure', 'personal', bruno), settings)).json() as { status: string }
      assert.equal(first.status, 'refunded')
      assert.deepEqual(await (await route(request('failure', 'personal', bruno), settings)).json(), first)
      assert.equal(calls, 1)
      const reserved = await reserveCredit(db, 'bruno', 'personal', 'settle-race', 80000)
      assert.equal(reserved.kind, 'created')
      if (reserved.kind !== 'created') throw new Error('reservation_expected')
      const failed = { score: null, error: 'invalid_output' } as const
      const wrongUser = await settleCredit(db, 'alice', reserved.analysis, failed, metric)
      assert.equal(wrongUser, undefined)
      await assert.rejects(settleCredit(db, 'bruno', reserved.analysis, failed, { ...metric, latencyMs: -1 }))
      assert.equal(await balance(db, 'personal-bruno'), 1)
      assert.equal(await db.prepare('SELECT status FROM analysis_requests WHERE id = ?')
        .bind(reserved.analysis.id).first('status'), 'reserved')
      const outcomes = await Promise.all([
        settleCredit(db, 'bruno', reserved.analysis, failed, metric),
        settleCredit(db, 'bruno', reserved.analysis, failed, { ...metric, latencyMs: 9 }),
      ])
      assert.deepEqual(outcomes[0], outcomes[1])
      assert.equal(await balance(db, 'personal-bruno'), 2)
      const history = await db.prepare('SELECT kind, delta FROM credit_transactions WHERE request_id = ? ORDER BY id')
        .bind(reserved.analysis.id).all()
      assert.deepEqual(history.results, [{ kind: 'reserve', delta: -1 }, { kind: 'refund', delta: 1 }])
      assert.equal(await db.prepare('SELECT count(*) AS n FROM analysis_metrics WHERE request_id = ?')
        .bind(reserved.analysis.id).first('n'), 1)
      const reconciliation = await db.prepare(`SELECT a.id FROM credit_accounts a
        LEFT JOIN credit_transactions t ON t.account_id = a.id GROUP BY a.id
        HAVING a.available <> coalesce(sum(t.delta), 0)`).all()
      assert.deepEqual(reconciliation.results, [])
    })
  })
})

test('CR05: presupuesto global y recuperación idempotente sin liberar consumo desconocido', async () => {
  assert.equal(RESERVED_NEURONS, 2440)
  // Simula la configuración histórica sin D1. Un 401 revelaría que se seleccionó el binding.
  const legacy = await worker.fetch(new Request('http://localhost/api/development/analysis', { method: 'POST' }), {
    ANALYSIS_MODE: 'development', ANALYSIS_PROVIDER: 'binding', DEV_ANALYSIS_TOKEN: alice,
    AI: { run: () => assert.fail('La ruta histórica no debe invocar el binding.') } as unknown as Ai,
  })
  assert.equal(legacy.status, 503)
  await withDatabase(async ({ db: initial, restart }) => {
    let db = initial
    let calls = 0
    const log: object[] = []
    let period = new Date('2026-12-09T23:59:59Z')
    let release!: () => void
    let entered!: () => void
    const started = new Promise<void>(resolve => { entered = resolve })
    const paused = new Promise<void>(resolve => { release = resolve })
    const provider = { ...offlineProvider, async infer() {
      calls++
      entered()
      await paused
      throw new Error('mensaje privado ficticio')
    } }
    const route = createCreditRoute(provider, () => period, event => log.push(event))
    const run = (key: string, scope = 'personal', token = alice) =>
      route(request(key, scope, token), { ...configured, CR04_DB: db, CR05_DAILY_NEURONS: '8000' })
    const first = run('inflight')
    try {
      await Promise.race([started, first.then(() => { throw new Error('El proveedor debía quedar en curso') })])
      assert.equal((await run('inflight')).status, 202)
      assert.deepEqual(await (await run('another', 'institutional')).json(), { error: 'inference_in_progress' })
      assert.equal((await run('unauthorized', 'personal', 'wrong')).status, 401)
      assert.equal(calls, 1)
    } finally {
      release()
    }
    const failed = await (await first).json() as { status: string; requestId: string }
    assert.equal(failed.status, 'refunded')
    assert.equal(await balance(db, 'personal-alice'), 8)
    assert.equal(await db.prepare('SELECT accounted_neurons FROM analysis_budget WHERE request_id = ?')
      .bind(failed.requestId).first('accounted_neurons'), RESERVED_NEURONS)
    assert.equal((await run('inflight')).status, 200)
    await Promise.all([run('second'), run('third', 'personal', bruno)])
    assert.equal(calls, 3)
    assert.deepEqual(await (await run('over-budget', 'personal', bruno)).json(), { error: 'daily_budget_limit' })
    assert.equal(calls, 3)
    assert.equal(await balance(db, 'personal-bruno'), 8)
    assert.ok(!JSON.stringify(log).includes('mensaje privado ficticio'))

    const reconciliations = await Promise.all([
      reconcileBudget(db, failed.requestId, 51.3181305), reconcileBudget(db, failed.requestId, 2),
    ])
    assert.equal(reconciliations.filter(Boolean).length, 1)
    assert.equal(await reconcileBudget(db, failed.requestId, 0), false)
    const measured = await db.prepare('SELECT actual_neurons, accounted_neurons FROM analysis_budget WHERE request_id = ?')
      .bind(failed.requestId).first<{ actual_neurons: number; accounted_neurons: number }>()
    assert.ok(measured)
    assert.equal(measured.accounted_neurons, Math.ceil(measured.actual_neurons))

    const orphan = await reserveCredit(db, 'bruno', 'personal', 'orphan', 8000, period)
    assert.equal(orphan.kind, 'created')
    if (orphan.kind !== 'created') throw new Error('reservation_expected')
    assert.equal(await reconcileBudget(db, orphan.analysis.id, 0), false)
    db = await restart()
    assert.equal((await run('orphan', 'personal', bruno)).status, 202)
    assert.equal(calls, 3)
    await apply(db, 'demo/cr05-recover.sql')
    await apply(db, 'demo/cr05-recover.sql')
    assert.equal(await balance(db, 'personal-bruno'), 8)
    const recovered = await (await run('orphan', 'personal', bruno)).json() as { error: string }
    assert.equal(recovered.error, 'interrupted')
    assert.deepEqual(await (await run('still-blocked', 'personal', bruno)).json(), { error: 'daily_budget_limit' })
    period = new Date('2026-12-10T00:00:00Z')
    assert.equal((await run('new-day', 'personal', bruno)).status, 200)
    assert.equal(calls, 4)
    assert.equal(await db.prepare("SELECT count(*) AS n FROM analysis_budget WHERE period_utc = '2026-12-09'").first('n'), 4)
    assert.equal(await db.prepare("SELECT count(*) AS n FROM analysis_audit WHERE event = 'reconciled'").first('n'), 1)
    assert.equal(await db.prepare("SELECT count(*) AS n FROM analysis_audit WHERE category = 'interrupted'").first('n'), 1)
  }, 8)
})

test('CR05: máximo de cinco intentos por usuario y conciliación automática de uso conocido', async () => {
  await withDatabase(async ({ db }) => {
    let calls = 0
    let period = new Date('2026-12-09T00:00:00Z')
    const provider = { ...offlineProvider, async infer(input: Parameters<typeof offlineProvider.infer>[0]) {
      calls++
      return { ...await offlineProvider.infer(input), usage: { neurons: 2.2 } }
    } }
    const route = createCreditRoute(provider, () => period, () => {})
    const run = (key: string, scope = 'personal') =>
      route(request(key, scope), { ...configured, CR04_DB: db, CR05_DAILY_NEURONS: undefined })
    for (let i = 1; i <= 5; i++) assert.equal((await run('attempt-' + i)).status, 200)
    assert.deepEqual(await (await run('sixth', 'institutional')).json(), { error: 'daily_analysis_limit' })
    assert.equal((await run('attempt-1')).status, 200)
    assert.equal(calls, 5)
    assert.equal(await db.prepare('SELECT sum(accounted_neurons) AS n FROM analysis_budget').first('n'), 15)
    period = new Date('2026-12-10T00:00:00Z')
    assert.equal((await run('new-period')).status, 200)
    assert.equal(calls, 6)
  }, 8)
})

test('CR06: sesiones, comercio personal idempotente y análisis institucional aislado', async () => {
  await withDatabase(async ({ db, dispatch }) => {
    const origin = 'http://localhost'
    const path = '/api/development/demo/'
    let cookie = ''
    const send = (url: string, method = 'POST', key?: string, source = origin) =>
      dispatch(new Request(origin + url, { method, headers: {
        Origin: source, Cookie: cookie, ...(key ? { 'Idempotency-Key': key } : {}),
      } }))
    async function login(scope: string) {
      const response = await send(path + scope)
      assert.equal(response.status, 201)
      const header = response.headers.get('Set-Cookie')
      assert.match(header ?? '', /HttpOnly; SameSite=Strict/)
      cookie = header!.split(';')[0]
    }
    assert.equal((await send(path + 'purchase', 'POST', 'anonymous')).status, 401)
    assert.equal((await send(path + 'personal', 'POST', undefined, 'http://external.test')).status, 403)
    await login('personal')
    const [purchase, duplicate] = await Promise.all([
      send(path + 'purchase', 'POST', 'buy'), send(path + 'purchase', 'POST', 'buy'),
    ])
    assert.equal(purchase.status, 200)
    assert.equal(duplicate.status, 200)
    assert.equal((await send(path + 'purchase', 'POST', 'second-buy')).status, 429)
    assert.equal((await send(path + 'reward', 'POST', 'buy')).status, 409)
    assert.equal((await send(path + 'reward', 'POST', 'reward')).status, 200)
    assert.equal((await send(path + 'reward', 'POST', 'another-reward')).status, 429)
    assert.equal(await balance(db, 'personal-alice'), 8)
    const first = await send('/api/development/credits/personal', 'POST', 'personal-analysis')
    assert.equal(first.status, 200)
    const result = await first.json() as { details: { questions: string[] }; score: { percent: number } }
    assert.equal(result.score.percent, 72.7)
    assert.equal(result.details.questions.length, 5)
    assert.deepEqual(await (await send('/api/development/credits/personal', 'POST', 'personal-analysis')).json(), result)
    assert.equal(await balance(db, 'personal-alice'), 7)
    const personalCookie = cookie
    await login('institutional')
    assert.equal((await send(path + 'purchase', 'POST', 'institution-buy')).status, 403)
    assert.equal((await send('/api/development/credits/personal', 'POST', 'personal-analysis')).status, 403)
    assert.equal((await send('/api/development/credits/institutional', 'POST', 'institution-analysis')).status, 200)
    assert.equal(await balance(db, 'institucion-sur'), 1)
    assert.equal(await balance(db, 'institucion-norte'), 2)
    assert.equal((await send(path + 'logout')).status, 200)
    assert.equal((await send('/api/development/credits/institutional', 'POST', 'institution-analysis')).status, 401)
    cookie = personalCookie
    assert.deepEqual(await (await send(path + 'session', 'GET')).json(), { session: null })
    await login('personal')
    await db.prepare('UPDATE demo_sessions SET expires_at = 0').run()
    assert.equal((await send(path + 'reward', 'POST', 'expired-session')).status, 401)
    const count = await db.prepare("SELECT count(*) AS n FROM credit_transactions WHERE kind IN ('purchase', 'reward')").first('n')
    assert.equal(count, 2)
  })
})
