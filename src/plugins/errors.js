import { AppError } from '../utils/app-error.js'

export const errorResponseSchema = {
  type: 'object',
  required: ['statusCode', 'code', 'message', 'requestId'],
  properties: {
    statusCode: { type: 'integer' },
    code: { type: 'string' },
    message: { type: 'string' },
    requestId: { type: 'string' },
    details: {
      type: 'array',
      items: { type: 'object', additionalProperties: true }
    }
  }
}

export function registerErrorHandlers(app) {
  app.setNotFoundHandler((request, reply) => {
    return reply.code(404).send({
      statusCode: 404,
      code: 'ROUTE_NOT_FOUND',
      message: 'Route not found',
      requestId: request.id
    })
  })

  app.setErrorHandler((error, request, reply) => {
    const isValidationError = Array.isArray(error.validation)
    const statusCode = isValidationError ? 400 : (error.statusCode ?? 500)
    // AppError carries a deliberate, safe message (e.g. provider not connected);
    // only unexpected errors are masked.
    const publicMessage = statusCode >= 500 && !(error instanceof AppError)
      ? 'Internal server error'
      : error.message
    const code = isValidationError
      ? 'VALIDATION_ERROR'
      : (error.code ?? (statusCode === 429 ? 'RATE_LIMITED' : 'INTERNAL_ERROR'))

    if (statusCode >= 500) {
      request.log.error({ err: error }, 'request failed')
    }

    return reply.code(statusCode).send({
      statusCode,
      code,
      message: publicMessage,
      requestId: request.id,
      ...(!isValidationError && error.details && { details: error.details }),
      ...(isValidationError && {
        details: error.validation.map(({ instancePath, keyword, message, params }) => ({
          path: instancePath,
          keyword,
          message,
          params
        }))
      })
    })
  })
}
