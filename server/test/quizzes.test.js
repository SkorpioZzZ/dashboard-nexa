const request = require('supertest')
const app = require('../src/server')
const { pool } = require('../src/db')
const { questionsById } = require('../src/quizzes')
const { users, password } = require('./setup')

function getCookie(response) {
  return response.headers['set-cookie'][0].split(';')[0]
}

async function login(user) {
  const response = await request(app).post('/api/auth/login').send({ email: user.email, password })
  expect(response.status).toBe(200)
  return getCookie(response)
}

async function startQuiz(cookie, categoryId = 'culture') {
  return request(app).post('/api/quizzes/attempts').set('Cookie', cookie).send({ categoryId })
}

function correctAnswers(questions) {
  return questions.map(({ id }) => ({
    questionId: id,
    selectedIndex: questionsById.get(id).answer,
  }))
}

describe('quiz game', () => {
  beforeEach(async () => {
    await pool.query('TRUNCATE quiz_attempts')
  })

  test('requires an authenticated account to view quiz data', async () => {
    expect((await request(app).get('/api/quizzes')).status).toBe(401)
    expect((await request(app).get('/api/quizzes/leaderboard')).status).toBe(401)
    expect(
      (await request(app).post('/api/quizzes/attempts').send({ categoryId: 'culture' })).status
    ).toBe(401)
  })

  test('returns categories and questions without exposing the answer key', async () => {
    const cookie = await login(users.owner)
    const categories = await request(app).get('/api/quizzes').set('Cookie', cookie)
    const attempt = await startQuiz(cookie)

    expect(categories.status).toBe(200)
    expect(categories.body.categories.map(({ id }) => id)).toEqual([
      'culture',
      'numerique',
      'pause',
    ])
    expect(attempt.status).toBe(201)
    expect(attempt.body.questions).toHaveLength(5)
    expect(attempt.body.timeLimitSeconds).toBe(180)
    expect(JSON.stringify(attempt.body)).not.toContain('"answer"')
    expect(JSON.stringify(attempt.body)).not.toContain('correctIndex')
  })

  test('scores answers on the server and only counts a player’s best weekly result', async () => {
    const cookie = await login(users.owner)
    const firstAttempt = await startQuiz(cookie)
    const missed = await request(app)
      .post(`/api/quizzes/attempts/${firstAttempt.body.id}/submit`)
      .set('Cookie', cookie)
      .send({ answers: [] })
    const secondAttempt = await startQuiz(cookie, 'numerique')
    const perfect = await request(app)
      .post(`/api/quizzes/attempts/${secondAttempt.body.id}/submit`)
      .set('Cookie', cookie)
      .send({ answers: correctAnswers(secondAttempt.body.questions) })
    const leaderboard = await request(app).get('/api/quizzes/leaderboard').set('Cookie', cookie)
    const replay = await request(app)
      .post(`/api/quizzes/attempts/${secondAttempt.body.id}/submit`)
      .set('Cookie', cookie)
      .send({ answers: correctAnswers(secondAttempt.body.questions) })

    expect(missed.body).toMatchObject({ score: 0, correctCount: 0, totalQuestions: 5 })
    expect(perfect.status).toBe(200)
    expect(perfect.body).toMatchObject({ score: 500, correctCount: 5, totalQuestions: 5 })
    expect(leaderboard.body.entries).toHaveLength(1)
    expect(leaderboard.body.entries[0]).toMatchObject({
      rank: 1,
      isCurrentUser: true,
      name: users.owner.name,
      score: 500,
    })
    expect(replay.status).toBe(409)
  })

  test('does not allow another account to submit someone else’s attempt', async () => {
    const ownerCookie = await login(users.owner)
    const readerCookie = await login(users.reader)
    const attempt = await startQuiz(ownerCookie)
    const response = await request(app)
      .post(`/api/quizzes/attempts/${attempt.body.id}/submit`)
      .set('Cookie', readerCookie)
      .send({ answers: [] })

    expect(response.status).toBe(404)
  })

  test('rejects duplicate and unassigned answers without finishing the attempt', async () => {
    const cookie = await login(users.owner)
    const attempt = await startQuiz(cookie)
    const questionId = attempt.body.questions[0].id
    const duplicate = await request(app)
      .post(`/api/quizzes/attempts/${attempt.body.id}/submit`)
      .set('Cookie', cookie)
      .send({
        answers: [
          { questionId, selectedIndex: 0 },
          { questionId, selectedIndex: 1 },
        ],
      })
    const unassigned = await request(app)
      .post(`/api/quizzes/attempts/${attempt.body.id}/submit`)
      .set('Cookie', cookie)
      .send({ answers: [{ questionId: 'culture-unknown', selectedIndex: 0 }] })

    expect(duplicate.status).toBe(400)
    expect(unassigned.status).toBe(400)
  })
})
