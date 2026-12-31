import type { Provider } from '../worker/provider.ts'
import { documents, fixture } from './example-case.ts'

export { documents, fixture }

export const offlineProvider: Provider = {
  source: 'simulada', model: 'fixture-cr03-v1',
  async infer(input) {
    if (input.cv !== documents.cv || input.job !== documents.job) throw new Error('fixture_only')
    return { text: JSON.stringify(fixture) }
  },
}
