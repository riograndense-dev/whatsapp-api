export class AppError extends Error {
  constructor(statusCode, code, message, options = {}) {
    super(message, options)
    this.name = 'AppError'
    this.statusCode = statusCode
    this.code = code
    this.details = options.details
  }
}
