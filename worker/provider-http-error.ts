export class ProviderHttpError extends Error {
  readonly status: number

  constructor(status: number) {
    super('Workers AI HTTP ' + status)
    this.status = status
  }
}
