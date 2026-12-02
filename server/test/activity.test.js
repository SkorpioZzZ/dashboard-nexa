const request = require('supertest')
const app = require('../src/server')
const { pool } = require('../src/db')
const { users, projectIds, password } = require('./setup')

async function login(user) {
  const response = await request(app).post('/api/auth/login').send({ email: user.email, password })
  return response.headers['set-cookie'][0].split(';')[0]
}

describe('activity pagination', () => {
  test('returns pages ordered from newest to oldest using a cursor', async () => {
    for (let index = 0; index < 5; index += 1) {
      await pool.query(
        "INSERT INTO activity_events(user_id,actor_user_id,project_id,entity_name,action) VALUES($1,$1,$2,$3,'a créé la tâche')",
        [users.owner.id, projectIds.shared, `Tâche ${index}`]
      )
    }
    const cookie = await login(users.owner)

    const first = await request(app).get('/api/activity?limit=3').set('Cookie', cookie)
    expect(first.status).toBe(200)
    expect(first.body).toHaveLength(3)
    expect(first.body[0].entityName).toBe('Tâche 4')

    const next = await request(app)
      .get(`/api/activity?limit=3&before=${first.body.at(-1).id}`)
      .set('Cookie', cookie)
    const ids = [...first.body, ...next.body].map(({ id }) => Number(id))
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual([...ids].sort((a, b) => b - a))
    expect(next.body.length).toBeGreaterThan(0)
  })

  test('rejects invalid pagination parameters', async () => {
    const cookie = await login(users.owner)
    for (const query of ['limit=0', 'limit=500', 'limit=abc', 'before=abc']) {
      const response = await request(app).get(`/api/activity?${query}`).set('Cookie', cookie)
      expect(response.status).toBe(400)
    }
  })
})
