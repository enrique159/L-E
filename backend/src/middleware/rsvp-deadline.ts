import { NextFunction, Request, Response } from 'express'

// Medianoche del 21 de diciembre de 2026 en Mazatlán (UTC-7).
export const RSVP_CLOSES_AT = Date.parse('2026-12-21T07:00:00Z')

export function requireOpenRsvp(_req: Request, res: Response, next: NextFunction) {
  if (Date.now() >= RSVP_CLOSES_AT) {
    return res.status(403).json({
      code: 'RSVP_CLOSED',
      message: 'El plazo para confirmar terminó el 20 de diciembre. Si tienes dudas, comunícate con los novios.',
    })
  }

  return next()
}
