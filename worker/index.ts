import { createRoute } from './route.ts'
import type { Settings } from './route.ts'
import { CREDIT_PATH, createCreditRoute } from './credits-route.ts'
import type { CreditSettings } from './credits-route.ts'
import { DEMO_PATH, demoRoute } from './demo-route.ts'
import { ADMIN_PATH } from '../shared/admin.ts'
import { adminRoute } from './admin-route.ts'
import { isLoopback } from './demo-session.ts'

const route = createRoute()
const creditRoute = createCreditRoute()
export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname
    if (!isLoopback(request)) {
      return Response.json({ error: 'disabled' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    }
    if (path.startsWith(CREDIT_PATH)) return creditRoute(request, env)
    if (path.startsWith(DEMO_PATH)) return demoRoute(request, env)
    if (path.startsWith(ADMIN_PATH)) return adminRoute(request, env)
    return route(request, env)
  },
} satisfies ExportedHandler<Env & Settings & CreditSettings>
