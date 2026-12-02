const crypto = require('node:crypto')

// Chiffrement AES-256-GCM des secrets stockés en base (ex. jeton Gmail).
// La clé est dérivée de SESSION_SECRET : si ce secret change, les jetons deviennent illisibles
// et les utilisateurs doivent simplement reconnecter leur compte.
function key() {
  return Buffer.from(
    crypto.hkdfSync('sha256', process.env.SESSION_SECRET, 'nexa', 'mail-token-encryption', 32)
  )
}

// Chiffre un texte ; le résultat contient tout le nécessaire pour le déchiffrer.
function encrypt(plain) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString('base64')).join('.')
}

// Déchiffre un texte produit par `encrypt` (échoue s'il a été modifié).
function decrypt(payload) {
  const [iv, tag, data] = String(payload)
    .split('.')
    .map((part) => Buffer.from(part, 'base64'))
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

module.exports = { encrypt, decrypt }
