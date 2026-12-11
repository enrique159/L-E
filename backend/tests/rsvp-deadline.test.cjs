const assert = require('node:assert/strict')
const { test } = require('node:test')
const treenvite = require('../src/services/treenvite')
const { AppDataSource } = require('../src/config/data-source')
const { RSVP_CLOSES_AT } = require('../src/middleware/rsvp-deadline')
const { invitationRouter } = require('../src/routes/invitation.routes')
const { rsvpsRouter } = require('../src/routes/rsvps.routes')

function runRoute(router, method, path, request) {
  const route = router.stack.find((layer) => layer.route?.path === path && layer.route.methods[method]).route
  return new Promise((resolve, reject) => {
    let index = 0
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this },
      json(body) { resolve({ status: this.statusCode, body }); return this },
    }
    const next = (error) => {
      if (error) return reject(error)
      const handler = route.stack[index++]?.handle
      if (!handler) return reject(new Error('La ruta terminó sin respuesta'))
      try {
        Promise.resolve(handler(request, response, next)).catch(reject)
      } catch (error) {
        reject(error)
      }
    }
    next()
  })
}

test('el RSVP cierra al terminar el 20 de diciembre en Mazatlán', async (t) => {
  assert.equal(RSVP_CLOSES_AT, Date.parse('2026-12-21T07:00:00Z'))
  const guest = {
    id: 'b65418ea-15d4-49a3-9fb1-7d70b7e8f9f2',
    name: 'Invitado', rsvp: 'pending', companions: 0, companionNames: [], version: 1,
  }
  let updates = 0
  let saves = 0
  t.mock.method(treenvite, 'getTreenviteGuest', async () => guest)
  t.mock.method(treenvite, 'updateTreenviteGuest', async (_id, input) => {
    updates++
    return { ...guest, rsvp: input.rsvp }
  })
  t.mock.method(AppDataSource, 'getRepository', () => ({
    create: (response) => response,
    save: async (response) => {
      saves++
      return { ...response, id: 1, createdAt: new Date() }
    },
  }))
  const clock = t.mock.method(Date, 'now', () => RSVP_CLOSES_AT - 1)
  const confirm = (rsvp) => runRoute(invitationRouter, 'post', '/:id/confirm', {
    params: { id: guest.id }, body: { rsvp, version: 1 },
  })
  const legacy = () => runRoute(rsvpsRouter, 'post', '/', {
    body: { name: 'Invitado', phone: '6121234567', attendance: 'yes', guest_count: 1 },
  })

  assert.equal((await confirm('confirmed')).status, 200)
  assert.equal((await confirm('declined')).status, 200)
  assert.equal((await legacy()).status, 201)
  clock.mock.mockImplementation(() => RSVP_CLOSES_AT)
  for (const response of [await confirm('confirmed'), await confirm('declined'), await legacy()]) {
    assert.equal(response.status, 403)
    assert.equal(response.body.code, 'RSVP_CLOSED')
  }
  assert.equal(updates, 2)
  assert.equal(saves, 1)
  guest.rsvp = 'confirmed'
  const invitation = await runRoute(invitationRouter, 'get', '/:id', { params: { id: guest.id } })
  assert.equal(invitation.status, 200)
  assert.equal(invitation.body.rsvp, 'confirmed')
})

test('consulta y guarda respuestas independientes de acompañantes', async (t) => {
  t.mock.method(Date, 'now', () => RSVP_CLOSES_AT - 1)
  const guest = {
    id: 'b65418ea-15d4-49a3-9fb1-7d70b7e8f9f2', name: 'Invitado', rsvp: 'confirmed',
    companions: 3, companionNames: ['Ana', 'Luis'], companionRsvps: ['confirmed', 'declined'], version: 2,
  }
  let sent
  t.mock.method(treenvite, 'getTreenviteGuest', async () => guest)
  t.mock.method(treenvite, 'updateTreenviteGuest', async (_id, input) => {
    sent = input
    return { ...guest, ...input, version: 3 }
  })
  const initial = await runRoute(invitationRouter, 'get', '/:id', { params: { id: guest.id } })
  assert.deepEqual(initial.body.companions.map(({ name, rsvp }) => [name, rsvp]), [
    ['Ana', 'confirmed'], ['Luis', 'declined'], ['Acompañante 3', 'pending'],
  ])
  const confirm = (body) => runRoute(invitationRouter, 'post', '/:id/confirm', { params: { id: guest.id }, body })
  const response = await confirm({ rsvp: 'confirmed', companionRsvps: ['declined', 'declined', 'confirmed'], version: 2 })
  assert.deepEqual(sent, { rsvp: 'confirmed', companionRsvps: ['declined', 'declined', 'confirmed'], version: 2 })
  assert.deepEqual(response.body.companions.map((person) => person.rsvp), ['declined', 'declined', 'confirmed'])
  assert.equal((await confirm({ rsvp: 'confirmed', companionRsvps: ['confirmed'], version: 2 })).status, 400)
})

test('devuelve el estado actualizado ante una versión obsoleta', async (t) => {
  t.mock.method(Date, 'now', () => RSVP_CLOSES_AT - 1)
  const guest = {
    id: 'b65418ea-15d4-49a3-9fb1-7d70b7e8f9f2', name: 'Invitado', rsvp: 'confirmed',
    companions: 1, companionNames: ['Ana'], companionRsvps: ['declined'], version: 3,
  }
  t.mock.method(treenvite, 'getTreenviteGuest', async () => guest)
  t.mock.method(treenvite, 'updateTreenviteGuest', async () => {
    throw new treenvite.TreenviteError(409, 'INVITATION_VERSION_CONFLICT', 'Conflicto')
  })
  const response = await runRoute(invitationRouter, 'post', '/:id/confirm', {
    params: { id: guest.id }, body: { rsvp: 'confirmed', companionRsvps: ['confirmed'], version: 2 },
  })
  assert.equal(response.status, 409)
  assert.equal(response.body.invitation.companions[0].rsvp, 'declined')
  assert.equal(response.body.invitation.version, 3)
})
