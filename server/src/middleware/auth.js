const crypto = require('node:crypto')
const { z } = require('zod')
const { pool } = require('../db')

// Session par cookie signé (HMAC) : le serveur ne stocke pas la session, il vérifie la signature.
const COOKIE = 'nexa_session'
const SESSION_DAYS = 7
const secret = process.env.SESSION_SECRET

// Options du cookie : inaccessible au JavaScript, et « Secure » (HTTPS) en production.
function cookieOptions() {
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
}
// Même cookie avec Max-Age=0 : sert à supprimer la session (déconnexion).
function clearCookieOptions() {
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
}
// Crée un jeton « contenu.signature » à partir des données de session.
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64url')
  return `${body}.${signature}`
}
// Vérifie la signature et l'expiration du jeton ; renvoie les données ou null.
function verify(token) {
  if (!token) return null
  const [body, signature] = token.split('.')
  if (!body || !signature) return null
  const expected = crypto.createHmac('sha256', secret).update(body).digest()
  let supplied
  try {
    supplied = Buffer.from(signature, 'base64url')
  } catch {
    return null
  }
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected))
    return null
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString())
    return payload.exp > Date.now() && Number.isInteger(payload.sessionVersion) ? payload : null
  } catch {
    return null
  }
}
// Transforme l'en-tête « Cookie » en objet { nom: valeur }.
function parseCookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim().split(/=(.*)/s).slice(0, 2))
      .filter(([key, value]) => key && value)
  )
}
// Middleware : refuse (401) si pas connecté. Sinon place l'id utilisateur dans `req.userId`.
// Le `session_version` permet d'invalider toutes les sessions d'un compte (ex. changement de mot de passe).
function requireAuth(req, res, next) {
  const session = verify(parseCookies(req.headers.cookie)[COOKIE])
  if (!session || !z.string().uuid().safeParse(session.sub).success)
    return res.status(401).json({ error: 'Connectez-vous pour continuer.' })
  pool
    .query('SELECT session_version FROM users WHERE id=$1', [session.sub])
    .then(({ rows }) => {
      if (!rows[0] || rows[0].session_version !== session.sessionVersion) {
        return res.status(401).json({ error: 'Connectez-vous pour continuer.' })
      }
      req.userId = session.sub
      req.sessionVersion = session.sessionVersion
      next()
    })
    .catch(next)
}
// Construit le cookie de session à envoyer après une connexion réussie.
function sessionCookie(user) {
  const token = sign({
    sub: user.id,
    sessionVersion: user.session_version,
    exp: Date.now() + SESSION_DAYS * 86400000,
  })
  return `${COOKIE}=${token}; ${cookieOptions()}`
}

module.exports = {
  COOKIE,
  secret,
  clearCookieOptions,
  parseCookies,
  requireAuth,
  sessionCookie,
  sign,
  verify,
}
