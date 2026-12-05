import { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'
import { TreenviteError } from '../services/treenvite'

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      message: 'Validation error',
      errors: err.issues,
    })
  }

  if (err instanceof TreenviteError) {
    return res.status(err.status).json({ code: err.code, message: err.message })
  }

  if (err instanceof Error) {
    return res.status(500).json({ message: err.message })
  }

  return res.status(500).json({ message: 'Unexpected error' })
}
