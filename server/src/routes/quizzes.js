const crypto = require('node:crypto')
const express = require('express')
const { z } = require('zod')
const { pool } = require('../db')
const { asyncRoute } = require('../lib/http')
const { requireAuth } = require('../middleware/auth')
const { quizCategories, pickQuestions, questionsById, toPublicQuestion } = require('../quizzes')

const router = express.Router()
const quizTimeLimitMs = 3 * 60 * 1000
const quizAnswerInput = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(100),
        selectedIndex: z.number().int().min(0).max(3),
      })
    )
    .max(5),
})

router.get('/', requireAuth, (req, res) => {
  res.json({
    categories: quizCategories.map(({ id, name, description, icon, questions }) => ({
      id,
      name,
      description,
      icon,
      questionCount: 5,
      questionPoolSize: questions.length,
    })),
  })
})

router.get(
  '/leaderboard',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { rows: weekRows } = await pool.query(
      "SELECT date_trunc('week', now() AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'Europe/Paris' AS start"
    )
    const weekStart = weekRows[0].start
    const { rows } = await pool.query(
      `WITH best_attempts AS (
        SELECT DISTINCT ON (a.user_id)
          a.user_id, a.score, a.correct_count, a.total_questions, a.elapsed_ms, a.finished_at
        FROM quiz_attempts a
        WHERE a.finished_at >= $1 AND a.score IS NOT NULL
        ORDER BY a.user_id, a.score DESC, a.elapsed_ms ASC, a.finished_at ASC
      ),
      ranked AS (
        SELECT
          ROW_NUMBER() OVER (
            ORDER BY score DESC, elapsed_ms ASC, finished_at ASC, user_id ASC
          )::INTEGER AS rank,
          user_id, score, correct_count, total_questions, elapsed_ms, finished_at
        FROM best_attempts
      )
      SELECT
        ranked.rank,
        ranked.user_id = $2 AS "isCurrentUser",
        users.name,
        ranked.score,
        ranked.correct_count AS "correctCount",
        ranked.total_questions AS "totalQuestions",
        ranked.elapsed_ms AS "elapsedMs"
      FROM ranked
      JOIN users ON users.id = ranked.user_id
      WHERE ranked.rank <= 50 OR ranked.user_id = $2
      ORDER BY ranked.rank`,
      [weekStart, req.userId]
    )
    res.json({ weekStart, entries: rows })
  })
)

router.post(
  '/attempts',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = z.object({ categoryId: z.string().min(1).max(40) }).safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Choisissez une catégorie de quiz.' })

    const questions = pickQuestions(input.data.categoryId, 5)
    if (!questions)
      return res.status(404).json({ error: 'Cette catégorie de quiz est introuvable.' })

    const id = crypto.randomUUID()
    await pool.query(
      'INSERT INTO quiz_attempts(id,user_id,category_id,question_ids,total_questions) VALUES($1,$2,$3,$4,$5)',
      [
        id,
        req.userId,
        input.data.categoryId,
        questions.map(({ id: questionId }) => questionId),
        questions.length,
      ]
    )
    res.status(201).json({
      id,
      timeLimitSeconds: quizTimeLimitMs / 1000,
      questions: questions.map(toPublicQuestion),
    })
  })
)

router.post(
  '/attempts/:id/submit',
  requireAuth,
  asyncRoute(async (req, res) => {
    const attemptId = z.string().uuid().safeParse(req.params.id)
    const input = quizAnswerInput.safeParse(req.body)
    if (!attemptId.success || !input.success)
      return res.status(400).json({ error: 'Les réponses envoyées ne sont pas valides.' })

    const questionIds = input.data.answers.map(({ questionId }) => questionId)
    if (new Set(questionIds).size !== questionIds.length)
      return res.status(400).json({ error: 'Une question ne peut recevoir qu’une seule réponse.' })

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const { rows } = await client.query(
        `SELECT id, question_ids AS "questionIds", finished_at AS "finishedAt",
          EXTRACT(EPOCH FROM (clock_timestamp() - started_at)) * 1000 AS "elapsedMs"
        FROM quiz_attempts WHERE id=$1 AND user_id=$2 FOR UPDATE`,
        [attemptId.data, req.userId]
      )
      const attempt = rows[0]
      if (!attempt) {
        await client.query('ROLLBACK')
        return res.status(404).json({ error: 'Cette partie est introuvable.' })
      }
      if (attempt.finishedAt) {
        await client.query('ROLLBACK')
        return res.status(409).json({ error: 'Cette partie a déjà été terminée.' })
      }

      const elapsedMs = Math.max(0, Math.round(Number(attempt.elapsedMs)))
      if (elapsedMs > quizTimeLimitMs + 10_000) {
        await client.query('UPDATE quiz_attempts SET finished_at=clock_timestamp() WHERE id=$1', [
          attempt.id,
        ])
        await client.query('COMMIT')
        return res.status(410).json({ error: 'Le temps est écoulé. Lancez une nouvelle partie !' })
      }

      if (input.data.answers.some(({ questionId }) => !attempt.questionIds.includes(questionId))) {
        await client.query('ROLLBACK')
        return res.status(400).json({ error: 'Une réponse ne correspond pas à cette partie.' })
      }

      const answers = new Map(
        input.data.answers.map(({ questionId, selectedIndex }) => [questionId, selectedIndex])
      )
      const correctCount = attempt.questionIds.reduce((total, questionId) => {
        const question = questionsById.get(questionId)
        return total + (answers.get(questionId) === question.answer ? 1 : 0)
      }, 0)
      const score = correctCount * 100
      const rankedElapsedMs = Math.min(elapsedMs, quizTimeLimitMs)

      await client.query(
        `UPDATE quiz_attempts
        SET score=$2, correct_count=$3, elapsed_ms=$4, finished_at=clock_timestamp()
        WHERE id=$1`,
        [attempt.id, score, correctCount, rankedElapsedMs]
      )
      await client.query('COMMIT')
      res.json({
        score,
        correctCount,
        totalQuestions: attempt.questionIds.length,
        elapsedMs: rankedElapsedMs,
      })
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  })
)

module.exports = router
