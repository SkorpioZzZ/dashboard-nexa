const crypto = require('node:crypto')
const { promisify } = require('node:util')

const scrypt = promisify(crypto.scrypt)

// Hache le mot de passe avec un sel aléatoire (jamais stocké en clair).
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = (await scrypt(password, salt, 64)).toString('hex')
  return `${salt}:${hash}`
}

// Retourne toujours après un calcul scrypt, même si le hash est absent (comptes inconnus),
// pour ne pas révéler l'existence d'un compte par le temps de réponse.
async function verifyPassword(password, stored) {
  const [salt, hash] = (stored || ':').split(':')
  const candidate = await scrypt(password, salt || 'invalid', 64)
  if (!hash) return false
  const expected = Buffer.from(hash, 'hex')
  return expected.length === candidate.length && crypto.timingSafeEqual(expected, candidate)
}

module.exports = { hashPassword, verifyPassword }
