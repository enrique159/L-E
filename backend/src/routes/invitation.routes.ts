import { Router } from 'express'
import { z } from 'zod'
import { validateBody } from '../middleware/validate'
import { requireOpenRsvp } from '../middleware/rsvp-deadline'
import {
  getTreenviteGuest,
  TreenviteError,
  TreenviteGuest,
  updateTreenviteGuest,
} from '../services/treenvite'

const invitationIdSchema = z.object({
  id: z.string().uuid('El identificador de la invitación no es válido.'),
})

const confirmSchema = z.object({
  rsvp: z.enum(['confirmed', 'declined']),
  version: z.number().int().min(1),
})

export const invitationRouter = Router()

interface InvitationCompanion {
  id: string
  name: string
  rsvp: TreenviteGuest['rsvp']
}

interface InvitationPayload {
  id: string
  name: string
  rsvp: TreenviteGuest['rsvp']
  companions_count: number
  companions: InvitationCompanion[]
  version: number
}

function toInvitationPayload(guest: TreenviteGuest): InvitationPayload {
  // Los acompañantes vienen dentro del invitado (companionNames) y comparten
  // el estado de la invitación. El árbol de parentesco (parentId) es solo
  // familiar y no define acompañantes.
  const companions = (guest.companionNames ?? []).map((name, index) => ({
    id: `${guest.id}:companion:${index}`,
    name,
    rsvp: guest.rsvp,
  }))

  return {
    id: guest.id,
    name: guest.name,
    rsvp: guest.rsvp,
    companions_count: guest.companions,
    companions,
    version: guest.version,
  }
}

async function loadInvitation(id: string): Promise<InvitationPayload> {
  return toInvitationPayload(await getTreenviteGuest(id))
}

invitationRouter.get('/:id', async (req, res, next) => {
  try {
    const { id } = invitationIdSchema.parse({ id: req.params.id })
    return res.json(await loadInvitation(id))
  } catch (error) {
    return next(error)
  }
})

invitationRouter.post('/:id/confirm', requireOpenRsvp, validateBody(confirmSchema), async (req, res, next) => {
  try {
    const { id } = invitationIdSchema.parse({ id: req.params.id })

    const current = await getTreenviteGuest(id)

    if (current.rsvp === req.body.rsvp) {
      return res.json(toInvitationPayload(current))
    }

    let saved: TreenviteGuest
    try {
      saved = await updateTreenviteGuest(id, {
        rsvp: req.body.rsvp,
        companions: current.companions,
        companionNames: current.companionNames,
        version: req.body.version,
      })
    } catch (error) {
      if (error instanceof TreenviteError && error.code === 'INVITATION_VERSION_CONFLICT') {
        const fresh = await loadInvitation(id)
        return res.status(409).json({
          code: error.code,
          message: error.message,
          invitation: fresh,
        })
      }
      throw error
    }

    return res.json(toInvitationPayload(saved))
  } catch (error) {
    return next(error)
  }
})
