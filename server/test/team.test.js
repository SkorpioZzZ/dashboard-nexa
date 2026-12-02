const request = require('supertest')
const app = require('../src/server')
const { users, password } = require('./setup')

async function login(user) {
  const response = await request(app).post('/api/auth/login').send({ email: user.email, password })
  expect(response.status).toBe(200)
  return response.headers['set-cookie'][0].split(';')[0]
}

describe('team API', () => {
  test('works as an address book without roles', async () => {
    const cookie = await login(users.owner)

    const added = await request(app)
      .post('/api/team')
      .set('Cookie', cookie)
      .send({ email: users.reader.email, role: 'administrateur' })
    expect(added.status).toBe(201)
    expect(added.body).toEqual({
      id: users.reader.id,
      name: users.reader.name,
      email: users.reader.email,
    })

    const duplicate = await request(app)
      .post('/api/team')
      .set('Cookie', cookie)
      .send({ email: users.reader.email })
    expect(duplicate.status).toBe(409)

    const list = await request(app).get('/api/team').set('Cookie', cookie)
    expect(list.body).toHaveLength(1)
    expect(list.body[0]).not.toHaveProperty('role')

    const removed = await request(app).delete(`/api/team/${users.reader.id}`).set('Cookie', cookie)
    expect(removed.status).toBe(204)
  })

  test('rejects adding yourself or unknown accounts', async () => {
    const cookie = await login(users.owner)
    const self = await request(app)
      .post('/api/team')
      .set('Cookie', cookie)
      .send({ email: users.owner.email })
    expect(self.status).toBe(400)
    const unknown = await request(app)
      .post('/api/team')
      .set('Cookie', cookie)
      .send({ email: 'nobody@example.test' })
    expect(unknown.status).toBe(404)
  })
})

describe('rôles dans l’équipe', () => {
  test('liste les projets partagés avec le rôle du membre', async () => {
    const { users, projectIds, password } = require('./setup')
    const request = require('supertest')
    const app = require('../src/server')
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: users.owner.email, password })
    const cookie = login.headers['set-cookie'][0].split(';')[0]
    await request(app).post('/api/team').set('Cookie', cookie).send({ email: users.reader.email })
    const res = await request(app).get('/api/team').set('Cookie', cookie)
    const member = res.body.find(({ id }) => id === users.reader.id)
    expect(member.projects).toEqual([
      expect.objectContaining({ id: projectIds.shared, role: 'lecteur' }),
    ])
  })
})
