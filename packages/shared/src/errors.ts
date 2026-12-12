export type NomiErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CONFLICT'
  | 'INVOICE_EXPIRED'
  | 'INVOICE_NOT_OPEN'
  | 'QUOTE_EXPIRED'
  | 'POLICY_CHANGED'
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_RATE_LIMITED'
  | 'PROVIDER_BAD_RESPONSE'
  | 'RPC_ERROR'
  | 'TRANSACTION_REJECTED'
  | 'SIMULATION_FAILED'
  | 'SETTLEMENT_UNVERIFIED'
  | 'CONFIG'
  | 'INTERNAL'

export class NomiError extends Error {
  override name = 'NomiError'
  constructor(
    readonly code: NomiErrorCode,
    message: string,
    readonly details?: unknown,
    readonly httpStatus: number = defaultStatus(code),
  ) {
    super(message)
  }
  toJSON() {
    return { code: this.code, message: this.message, details: this.details }
  }
}

function defaultStatus(code: NomiErrorCode): number {
  switch (code) {
    case 'VALIDATION':
      return 400
    case 'UNAUTHORIZED':
      return 401
    case 'FORBIDDEN':
      return 403
    case 'NOT_FOUND':
      return 404
    case 'CONFLICT':
    case 'INVOICE_NOT_OPEN':
    case 'POLICY_CHANGED':
      return 409
    case 'INVOICE_EXPIRED':
    case 'QUOTE_EXPIRED':
      return 410
    case 'TRANSACTION_REJECTED':
    case 'SIMULATION_FAILED':
      return 422
    case 'PROVIDER_RATE_LIMITED':
      return 429
    case 'PROVIDER_UNAVAILABLE':
    case 'PROVIDER_BAD_RESPONSE':
    case 'RPC_ERROR':
      return 502
    default:
      return 500
  }
}
