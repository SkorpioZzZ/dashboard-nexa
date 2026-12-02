const express = require('express')
const { z } = require('zod')
const { pool, withTransaction } = require('../db')
const { createRateLimiter } = require('../rateLimit')
const { asyncRoute } = require('../lib/http')
const { hashPassword, verifyPassword } = require('../lib/password')
const {
  COOKIE,
  secret,
  clearCookieOptions,
  parseCookies,
  requireAuth,
  sessionCookie,
  verify,
} = require('../middleware/auth')

const router = express.Router()

// Limites anti-abus : nombre de tentatives autorisées par IP (ou par utilisateur) et par période.
const loginRateLimit = createRateLimiter({
  pool,
  secret,
  operation: 'auth-login-ip',
  maxRequests: 20,
  windowSeconds: 15 * 60,
  getIdentifier: (req) => req.ip,
})
const registrationRateLimit = createRateLimiter({
  pool,
  secret,
  operation: 'auth-register-ip',
  maxRequests: 5,
  windowSeconds: 60 * 60,
  getIdentifier: (req) => req.ip,
})
const passwordChangeRateLimit = createRateLimiter({
  pool,
  secret,
  operation: 'auth-change-password-user-ip',
  maxRequests: 5,
  windowSeconds: 15 * 60,
  getIdentifier: (req) => `${req.userId}:${req.ip}`,
})
const accountDeletionRateLimit = createRateLimiter({
  pool,
  secret,
  operation: 'auth-delete-account-user-ip',
  maxRequests: 5,
  windowSeconds: 15 * 60,
  getIdentifier: (req) => `${req.userId}:${req.ip}`,
})

// Format attendu pour l'email et le mot de passe.
const credentials = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
})
// Inscription : crée le compte et ouvre la session.
router.post(
  '/register',
  registrationRateLimit,
  asyncRoute(async (req, res) => {
    const input = credentials
      .extend({
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().min(1).max(80),
        username: z
          .string()
          .trim()
          .min(3)
          .max(30)
          .regex(/^[a-zA-Z0-9_.-]+$/),
      })
      .safeParse(req.body)
    if (!input.success)
      return res.status(400).json({
        error:
          'Vérifiez votre prénom, votre nom, votre nom d’utilisateur (3 à 30 caractères) et votre mot de passe (8 caractères minimum).',
      })
    const { firstName, lastName, username, email, password } = input.data
    const name = `${firstName} ${lastName}`
    const passwordHash = await hashPassword(password)
    try {
      const { rows } = await pool.query(
        'INSERT INTO users(name,first_name,last_name,username,email,password_hash) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,name,first_name AS "firstName",last_name AS "lastName",username,email,session_version',
        [name, firstName, lastName, username, email.toLowerCase(), passwordHash]
      )
      const user = rows[0]
      const publicUser = {
        id: user.id,
        name: user.name,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        email: user.email,
      }
      res.setHeader('Set-Cookie', sessionCookie(user))
      res.status(201).json({ user: publicUser })
    } catch (error) {
      if (error.code === '23505') {
        if (error.constraint === 'users_username_lower_unique_idx')
          return res.status(409).json({ error: 'Ce nom d’utilisateur est déjà utilisé.' })
        return res.status(409).json({ error: 'Cette adresse e-mail possède déjà un compte.' })
      }
      throw error
    }
  })
)
// Connexion : vérifie email + mot de passe et ouvre la session.
router.post(
  '/login',
  loginRateLimit,
  asyncRoute(async (req, res) => {
    const input = credentials.safeParse(req.body)
    if (!input.success)
      return res.status(400).json({ error: 'Adresse e-mail ou mot de passe invalide.' })
    const { rows } = await pool.query(
      'SELECT id,name,first_name AS "firstName",last_name AS "lastName",username,email,password_hash,session_version FROM users WHERE email=$1',
      [input.data.email.toLowerCase()]
    )
    const user = rows[0]
    const valid = await verifyPassword(input.data.password, user?.password_hash)
    if (!valid) return res.status(401).json({ error: 'Adresse e-mail ou mot de passe incorrect.' })
    res.setHeader('Set-Cookie', sessionCookie(user))
    res.json({
      user: {
        id: user.id,
        name: user.name,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        email: user.email,
      },
    })
  })
)
// Changement de mot de passe (invalide les autres sessions).
router.post(
  '/change-password',
  requireAuth,
  passwordChangeRateLimit,
  asyncRoute(async (req, res) => {
    const input = z
      .object({
        currentPassword: z.string().min(1).max(128),
        newPassword: z.string().min(8).max(128),
      })
      .safeParse(req.body)
    if (!input.success)
      return res
        .status(400)
        .json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' })
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id=$1', [req.userId])
    if (!rows[0]) return res.status(401).json({ error: 'Session invalide.' })
    if (!(await verifyPassword(input.data.currentPassword, rows[0].password_hash))) {
      return res.status(400).json({ error: 'Le mot de passe actuel est incorrect.' })
    }
    const newPasswordHash = await hashPassword(input.data.newPassword)
    const updated = await pool.query(
      'UPDATE users SET password_hash=$2,session_version=session_version+1 WHERE id=$1 AND session_version=$3 RETURNING session_version',
      [req.userId, newPasswordHash, req.sessionVersion]
    )
    if (!updated.rows[0]) return res.status(401).json({ error: 'Session invalide.' })
    res.setHeader(
      'Set-Cookie',
      sessionCookie({ id: req.userId, session_version: updated.rows[0].session_version })
    )
    res.json({ message: 'Mot de passe modifié avec succès.' })
  })
)
// Champs modifiables du profil.
const profileInput = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  username: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_.-]+$/),
})
// Met à jour le profil de l'utilisateur connecté.
router.patch(
  '/profile',
  requireAuth,
  asyncRoute(async (req, res) => {
    const input = profileInput.safeParse(req.body)
    if (!input.success)
      return res.status(400).json({
        error: 'Vérifiez votre prénom, votre nom et votre nom d’utilisateur (3 à 30 caractères).',
      })
    const { firstName, lastName, username } = input.data
    try {
      const { rows } = await pool.query(
        'UPDATE users SET first_name=$2,last_name=$3,username=$4,name=$5 WHERE id=$1 RETURNING id,name,first_name AS "firstName",last_name AS "lastName",username,email',
        [req.userId, firstName, lastName, username, `${firstName} ${lastName}`]
      )
      if (!rows[0]) return res.status(401).json({ error: 'Session invalide.' })
      res.json({ user: rows[0] })
    } catch (error) {
      if (error.code === '23505' && error.constraint === 'users_username_lower_unique_idx')
        return res.status(409).json({ error: 'Ce nom d’utilisateur est déjà utilisé.' })
      throw error
    }
  })
)
// Supprime définitivement le compte de l'utilisateur connecté.
router.delete(
  '/account',
  requireAuth,
  accountDeletionRateLimit,
  asyncRoute(async (req, res) => {
    const input = z.object({ password: z.string().min(1).max(128) }).safeParse(req.body)
    if (!input.success)
      return res
        .status(400)
        .json({ error: 'Saisissez votre mot de passe pour confirmer la suppression.' })
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id=$1', [req.userId])
    if (!rows[0]) return res.status(401).json({ error: 'Session invalide.' })
    if (!(await verifyPassword(input.data.password, rows[0].password_hash)))
      return res.status(400).json({ error: 'Le mot de passe est incorrect.' })
    await withTransaction(async (db) => {
      await db.query('DELETE FROM activity_events WHERE actor_user_id=$1 OR user_id=$1', [
        req.userId,
      ])
      await db.query('DELETE FROM users WHERE id=$1', [req.userId])
    })
    res.setHeader('Set-Cookie', `${COOKIE}=; ${clearCookieOptions()}`)
    res.status(204).end()
  })
)
// Déconnexion : supprime le cookie de session.
router.post(
  '/logout',
  asyncRoute(async (req, res) => {
    const session = verify(parseCookies(req.headers.cookie)[COOKIE])
    if (session && z.string().uuid().safeParse(session.sub).success) {
      await pool.query(
        'UPDATE users SET session_version=session_version+1 WHERE id=$1 AND session_version=$2',
        [session.sub, session.sessionVersion]
      )
    }
    res.setHeader('Set-Cookie', `${COOKIE}=; ${clearCookieOptions()}`)
    res.status(204).end()
  })
)
// Renvoie l'utilisateur connecté (sert au front pour savoir s'il est authentifié).
router.get(
  '/me',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      'SELECT id,name,first_name AS "firstName",last_name AS "lastName",username,email FROM users WHERE id=$1',
      [req.userId]
    )
    if (!rows[0]) return res.status(401).json({ error: 'Session invalide.' })
    res.json({ user: rows[0] })
  })
)

module.exports = router
