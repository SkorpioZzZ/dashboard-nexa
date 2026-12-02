const request = require('supertest')
const app = require('../src/server')
const { pool } = require('../src/db')
const { decrypt, encrypt } = require('../src/lib/secretBox')
const { users, password } = require('./setup')

const json = (body, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) })

let fetchMock
let googleOverrides

function installGoogleMock() {
  fetchMock = jest.spyOn(global, 'fetch').mockImplementation((url) => {
    const target = String(url)
    for (const [fragment, handler] of Object.entries(googleOverrides)) {
      if (target.includes(fragment)) return handler(target)
    }
    if (target.includes('oauth2.googleapis.com/token')) {
      return json({ access_token: 'access-1', refresh_token: 'refresh-secret-1' })
    }
    if (target.includes('/profile')) return json({ emailAddress: 'owner@gmail.test' })
    if (target.includes('/messages?')) return json({ messages: [{ id: 'm1' }, { id: 'm2' }] })
    if (target.includes('/messages/m1')) {
      return json({
        id: 'm1',
        snippet: 'Rendez-vous &amp; compte rendu',
        internalDate: '1767225600000',
        labelIds: ['INBOX', 'UNREAD'],
        payload: {
          headers: [
            { name: 'From', value: '"Camille Bernard" <camille@example.test>' },
            { name: 'Subject', value: 'Maquettes' },
          ],
        },
      })
    }
    if (target.includes('/messages/m2')) {
      return json({
        id: 'm2',
        snippet: '',
        internalDate: '1767139200000',
        labelIds: ['INBOX'],
        payload: { headers: [{ name: 'From', value: 'noreply@example.test' }] },
      })
    }
    if (target.includes('/revoke')) return json({})
    return json({ error: 'unexpected' }, 500)
  })
}

async function login(user) {
  const response = await request(app).post('/api/auth/login').send({ email: user.email, password })
  return response.headers['set-cookie'][0].split(';')[0]
}

async function connect(cookie) {
  const start = await request(app).get('/api/mail/connect').set('Cookie', cookie)
  const state = new URL(start.headers.location).searchParams.get('state')
  return request(app).get('/api/mail/callback').query({ code: 'code-1', state })
}

beforeAll(() => {
  process.env.GOOGLE_CLIENT_ID = 'client-id.test'
  process.env.GOOGLE_CLIENT_SECRET = 'client-secret-test'
})

beforeEach(() => {
  googleOverrides = {}
  installGoogleMock()
})

afterEach(() => fetchMock.mockRestore())

describe('secretBox', () => {
  test('round-trips and rejects tampered payloads', () => {
    const encrypted = encrypt('refresh-token')
    expect(encrypted).not.toContain('refresh-token')
    expect(decrypt(encrypted)).toBe('refresh-token')
    const [iv, tag, data] = encrypted.split('.')
    const tampered = [iv, tag, Buffer.from('autre').toString('base64')].join('.')
    expect(() => decrypt(tampered)).toThrow()
    expect(data).toBeTruthy()
  })
})

describe('mail API', () => {
  test('requires authentication', async () => {
    for (const path of ['/status', '/connect', '/messages']) {
      expect((await request(app).get(`/api/mail${path}`)).status).toBe(401)
    }
  })

  test('connects, stores the token encrypted and lists messages', async () => {
    const cookie = await login(users.owner)

    const before = await request(app).get('/api/mail/status').set('Cookie', cookie)
    expect(before.body).toEqual({ configured: true, connected: false, email: null })

    const start = await request(app).get('/api/mail/connect').set('Cookie', cookie)
    expect(start.status).toBe(302)
    const authUrl = new URL(start.headers.location)
    expect(authUrl.origin + authUrl.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(authUrl.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/gmail.readonly')

    const callback = await request(app)
      .get('/api/mail/callback')
      .query({ code: 'code-1', state: authUrl.searchParams.get('state') })
    expect(callback.status).toBe(302)
    expect(callback.headers.location).toContain('/email?mail=connected')

    const { rows } = await pool.query('SELECT email,refresh_token_enc FROM mail_connections')
    expect(rows[0].email).toBe('owner@gmail.test')
    expect(rows[0].refresh_token_enc).not.toContain('refresh-secret-1')
    expect(decrypt(rows[0].refresh_token_enc)).toBe('refresh-secret-1')

    const messages = await request(app).get('/api/mail/messages').set('Cookie', cookie)
    expect(messages.status).toBe(200)
    expect(messages.body).toEqual([
      {
        id: 'm1',
        sender: 'Camille Bernard',
        subject: 'Maquettes',
        preview: 'Rendez-vous & compte rendu',
        date: '2026-01-01T00:00:00.000Z',
        unread: true,
      },
      {
        id: 'm2',
        sender: 'noreply@example.test',
        subject: '(sans objet)',
        preview: '',
        date: '2025-12-31T00:00:00.000Z',
        unread: false,
      },
    ])
  })

  test('rejects forged or tampered callback states', async () => {
    const forged = await request(app)
      .get('/api/mail/callback')
      .query({ code: 'code-1', state: 'abc.def' })
    expect(forged.status).toBe(400)
    expect((await pool.query('SELECT 1 FROM mail_connections')).rowCount).toBe(0)
  })

  test('does not store anything when the user denies access', async () => {
    const cookie = await login(users.owner)
    const start = await request(app).get('/api/mail/connect').set('Cookie', cookie)
    const state = new URL(start.headers.location).searchParams.get('state')
    const denied = await request(app)
      .get('/api/mail/callback')
      .query({ error: 'access_denied', state })
    expect(denied.headers.location).toContain('mail=denied')
    expect((await pool.query('SELECT 1 FROM mail_connections')).rowCount).toBe(0)
  })

  test('deletes the connection and asks to reconnect when Google revokes access', async () => {
    const cookie = await login(users.owner)
    await connect(cookie)
    googleOverrides['oauth2.googleapis.com/token'] = () => json({ error: 'invalid_grant' }, 400)

    const messages = await request(app).get('/api/mail/messages').set('Cookie', cookie)
    expect(messages.status).toBe(409)
    expect((await pool.query('SELECT 1 FROM mail_connections')).rowCount).toBe(0)
  })

  test('reports a Gmail outage as 502 and keeps the connection', async () => {
    const cookie = await login(users.owner)
    await connect(cookie)
    googleOverrides['/messages?'] = () => json({}, 503)

    const messages = await request(app).get('/api/mail/messages').set('Cookie', cookie)
    expect(messages.status).toBe(502)
    expect((await pool.query('SELECT 1 FROM mail_connections')).rowCount).toBe(1)
  })

  test('disconnects and revokes the token', async () => {
    const cookie = await login(users.owner)
    await connect(cookie)

    const removed = await request(app).delete('/api/mail').set('Cookie', cookie)
    expect(removed.status).toBe(204)
    expect((await pool.query('SELECT 1 FROM mail_connections')).rowCount).toBe(0)
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/revoke'))).toBe(true)

    const messages = await request(app).get('/api/mail/messages').set('Cookie', cookie)
    expect(messages.status).toBe(404)
  })
})
