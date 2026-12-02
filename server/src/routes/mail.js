const crypto = require('node:crypto')
const express = require('express')
const { pool } = require('../db')
const { createRateLimiter } = require('../rateLimit')
const { asyncRoute } = require('../lib/http')
const gmail = require('../lib/gmail')
const { decrypt, encrypt } = require('../lib/secretBox')
const { requireAuth, secret, sign, verify } = require('../middleware/auth')

// Connexion Gmail : OAuth avec Google, puis lecture des derniers mails.
const router = express.Router()
const STATE_MINUTES = 10

// Limite le nombre de lectures de mails par utilisateur.
const messagesRateLimit = createRateLimiter({
  pool,
  secret,
  operation: 'mail-messages-user',
  maxRequests: 30,
  windowSeconds: 60,
  getIdentifier: (req) => req.userId,
})

// URL de la page Mail du front, avec le résultat de la connexion.
const emailPageUrl = (outcome) =>
  `${process.env.CLIENT_URL || 'http://localhost:5173'}/email?mail=${outcome}`

// Indique si Gmail est configuré / connecté pour l'utilisateur.
router.get(
  '/status',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query('SELECT email FROM mail_connections WHERE user_id=$1', [
      req.userId,
    ])
    res.json({
      configured: gmail.isConfigured(),
      connected: Boolean(rows[0]),
      email: rows[0]?.email ?? null,
    })
  })
)

// Démarre la connexion : redirige vers Google.
router.get('/connect', requireAuth, (req, res) => {
  if (!gmail.isConfigured()) {
    return res.status(503).json({ error: 'La connexion Gmail n’est pas configurée.' })
  }
  const state = sign({
    purpose: 'gmail-oauth',
    sub: req.userId,
    sessionVersion: req.sessionVersion,
    nonce: crypto.randomBytes(8).toString('hex'),
    exp: Date.now() + STATE_MINUTES * 60 * 1000,
  })
  res.redirect(gmail.buildAuthUrl(state))
})

// Google redirige ici : l'identité de l'utilisateur vient du paramètre `state` signé par le serveur
// (le cookie de session peut manquer si l'API et l'interface sont sur des hôtes différents).
// Retour de Google : vérifie le `state`, enregistre le jeton (chiffré), puis redirige vers le front.
router.get(
  '/callback',
  asyncRoute(async (req, res) => {
    const state = verify(String(req.query.state || ''))
    if (!state || state.purpose !== 'gmail-oauth') {
      return res.status(400).json({ error: 'Demande de connexion Gmail invalide ou expirée.' })
    }
    if (req.query.error || typeof req.query.code !== 'string') {
      return res.redirect(emailPageUrl('denied'))
    }
    const { rows: users } = await pool.query('SELECT session_version FROM users WHERE id=$1', [
      state.sub,
    ])
    if (!users[0] || users[0].session_version !== state.sessionVersion) {
      return res.redirect(emailPageUrl('error'))
    }
    try {
      const tokens = await gmail.exchangeCode(req.query.code)
      if (!tokens.refresh_token) return res.redirect(emailPageUrl('error'))
      const email = await gmail.getProfileEmail(tokens.access_token)
      await pool.query(
        `INSERT INTO mail_connections(user_id,email,refresh_token_enc) VALUES($1,$2,$3)
         ON CONFLICT (user_id) DO UPDATE SET email=$2,refresh_token_enc=$3,created_at=now()`,
        [state.sub, email, encrypt(tokens.refresh_token)]
      )
      res.redirect(emailPageUrl('connected'))
    } catch (error) {
      if (error instanceof gmail.GmailAuthError || error instanceof gmail.GmailError) {
        return res.redirect(emailPageUrl('error'))
      }
      throw error
    }
  })
)

// Renvoie les derniers mails de la boîte de réception.
router.get(
  '/messages',
  requireAuth,
  messagesRateLimit,
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      'SELECT refresh_token_enc FROM mail_connections WHERE user_id=$1',
      [req.userId]
    )
    if (!rows[0]) return res.status(404).json({ error: 'Aucun compte Gmail connecté.' })
    try {
      let refreshToken
      try {
        refreshToken = decrypt(rows[0].refresh_token_enc)
      } catch {
        throw new gmail.GmailAuthError('Jeton illisible.')
      }
      const accessToken = await gmail.refreshAccessToken(refreshToken)
      res.json(await gmail.listInbox(accessToken))
    } catch (error) {
      if (error instanceof gmail.GmailAuthError) {
        await pool.query('DELETE FROM mail_connections WHERE user_id=$1', [req.userId])
        return res
          .status(409)
          .json({ error: 'La connexion Gmail a expiré. Reconnectez votre compte.' })
      }
      if (error instanceof gmail.GmailError) {
        return res.status(502).json({ error: 'Gmail est momentanément indisponible.' })
      }
      throw error
    }
  })
)

// Déconnecte Gmail : révoque et supprime le jeton.
router.delete(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query(
      'DELETE FROM mail_connections WHERE user_id=$1 RETURNING refresh_token_enc',
      [req.userId]
    )
    if (rows[0]) {
      try {
        await gmail.revoke(decrypt(rows[0].refresh_token_enc))
      } catch {
        // La révocation est faite au mieux : la connexion locale est déjà supprimée.
      }
    }
    res.status(204).end()
  })
)

module.exports = router
