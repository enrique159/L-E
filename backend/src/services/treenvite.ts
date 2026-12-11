import { env } from '../config/env'

export type TreenviteRsvp = 'pending' | 'confirmed' | 'declined'

export interface TreenviteGuest {
  id: string
  eventId: string
  parentId: string | null
  name: string
  email: string | null
  phone: string | null
  groupName: string
  relationLabel: string
  invitedBySide: 'groom' | 'bride' | null
  rsvp: TreenviteRsvp
  companions: number
  companionNames: string[] | null
  companionRsvps: TreenviteRsvp[] | null
  seating: unknown
  dietary: string | null
  notes: string | null
  version: number
  createdAt: string
  updatedAt: string
}

export interface TreenviteListParams {
  page?: number
  limit?: number
  search?: string
  rsvp?: TreenviteRsvp
  group?: string
  sort?: 'name' | 'groupName' | 'rsvp' | 'createdAt'
  direction?: 'asc' | 'desc'
}

export interface TreenviteListResponse {
  items: TreenviteGuest[]
  page: number
  limit: number
  total: number
  totalPages: number
}

export class TreenviteError extends Error {
  status: number
  code: string
  upstreamStatus?: number

  constructor(status: number, code: string, message: string, upstreamStatus?: number) {
    super(message)
    this.name = 'TreenviteError'
    this.status = status
    this.code = code
    this.upstreamStatus = upstreamStatus
  }
}

function requireToken(): string {
  const token = env.treenvite.apiToken
  if (!token) {
    throw new TreenviteError(
      503,
      'TREENVITE_NOT_CONFIGURED',
      'La integración con treenvite no está configurada.',
    )
  }
  return token
}

async function treenviteFetch(path: string, init: RequestInit = {}): Promise<unknown> {
  const token = requireToken()
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  let response: Response
  try {
    response = await fetch(`${env.treenvite.baseUrl}${path}`, { ...init, headers })
  } catch {
    throw new TreenviteError(
      502,
      'TREENVITE_UNREACHABLE',
      'No pudimos comunicarnos con treenvite. Inténtalo de nuevo.',
    )
  }

  if (response.status === 204) return null
  const payload = (await response.json().catch(() => null)) as {
    code?: string
    message?: string
  } | null

  if (response.ok) return payload

  const code = payload?.code ?? 'HTTP_ERROR'
  const upstreamMessage = payload?.message

  switch (response.status) {
    case 400:
      throw new TreenviteError(
        502,
        code,
        upstreamMessage ?? 'Treenvite rechazó la solicitud por datos inválidos.',
        response.status,
      )
    case 401:
      throw new TreenviteError(
        502,
        'TREENVITE_AUTH_FAILED',
        'El token de treenvite es inválido o venció.',
        response.status,
      )
    case 403:
      throw new TreenviteError(
        502,
        'TREENVITE_FORBIDDEN',
        'El token de treenvite no tiene permiso de escritura.',
        response.status,
      )
    case 404:
      throw new TreenviteError(
        404,
        'INVITATION_NOT_FOUND',
        'No encontramos tu invitación. Revisa que el enlace esté completo.',
        response.status,
      )
    case 409:
      throw new TreenviteError(
        409,
        'INVITATION_VERSION_CONFLICT',
        'Tu invitación cambió mientras la veías. La actualizamos, revísala e inténtalo de nuevo.',
        response.status,
      )
    case 429:
      throw new TreenviteError(
        503,
        'TREENVITE_RATE_LIMITED',
        'Hay muchas confirmaciones en este momento. Espera un poco e inténtalo de nuevo.',
        response.status,
      )
    default:
      throw new TreenviteError(
        502,
        code,
        upstreamMessage ?? 'Treenvite respondió con un error inesperado.',
        response.status,
      )
  }
}

export async function getTreenviteGuest(id: string): Promise<TreenviteGuest> {
  return (await treenviteFetch(`/integrations/guests/${id}`)) as TreenviteGuest
}

export async function listTreenviteGuests(
  params: TreenviteListParams = {},
): Promise<TreenviteListResponse> {
  const search = new URLSearchParams()
  if (params.page !== undefined) search.set('page', String(params.page))
  if (params.limit !== undefined) search.set('limit', String(params.limit))
  if (params.search) search.set('search', params.search)
  if (params.rsvp) search.set('rsvp', params.rsvp)
  if (params.group) search.set('group', params.group)
  if (params.sort) search.set('sort', params.sort)
  if (params.direction) search.set('direction', params.direction)

  const query = search.toString()
  return (await treenviteFetch(`/integrations/guests${query ? `?${query}` : ''}`)) as TreenviteListResponse
}

/** Recorre todas las páginas del listado (máx. 200 por página según el API). */
export async function listAllTreenviteGuests(): Promise<TreenviteGuest[]> {
  const items: TreenviteGuest[] = []
  let page = 1

  for (;;) {
    const response = await listTreenviteGuests({ page, limit: 200 })
    items.push(...response.items)
    if (page >= response.totalPages || response.items.length === 0) break
    page += 1
  }

  return items
}

export interface UpdateTreenviteGuestInput {
  rsvp?: TreenviteRsvp
  companions?: number
  companionNames?: string[] | null
  companionRsvps?: TreenviteRsvp[] | null
  version: number
}

export async function updateTreenviteGuest(
  id: string,
  input: UpdateTreenviteGuestInput,
): Promise<TreenviteGuest> {
  return (await treenviteFetch(`/integrations/guests/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })) as TreenviteGuest
}
