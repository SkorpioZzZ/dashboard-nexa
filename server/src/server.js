if (process.env.NODE_ENV !== 'test') require('dotenv').config()
const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const morgan = require('morgan')
const path = require('node:path')
const { initializeDatabase, pool } = require('./db')
const { secret } = require('./middleware/auth')

const app = express()
// Proxys de confiance (ex. Nginx) : permet de lire la vraie IP du client.
const trustedProxies = (process.env.TRUSTED_PROXIES || '')
  .split(',')
  .map((proxy) => proxy.trim())
  .filter(Boolean)

if (trustedProxies.length) app.set('trust proxy', trustedProxies)

// Sécurité : en-têtes HTTP protecteurs et CORS limité au front autorisé.
app.use(helmet())
const isProduction = process.env.NODE_ENV === 'production'
const allowedOrigins = [process.env.CLIENT_URL || 'http://localhost:5173']
if (!isProduction) allowedOrigins.push('http://127.0.0.1:5173')

app.use(cors({ origin: allowedOrigins, credentials: true }))
app.use(express.json({ limit: '100kb' }))
if (process.env.NODE_ENV !== 'test') app.use(morgan(isProduction ? 'combined' : 'dev'))

// Routes de l'API.
app.get('/api/health', (req, res) => res.json({ status: 'ok' }))
app.use('/api/auth', require('./routes/auth'))
app.use('/api/team', require('./routes/team'))
app.use('/api/projects', require('./routes/projects'))
app.use('/api/activity', require('./routes/activity'))
app.use('/api/mail', require('./routes/mail'))
app.use('/api/tasks', require('./routes/tasks'))
app.use('/api/quizzes', require('./routes/quizzes'))

// Sert le front compilé ; toute URL hors /api renvoie index.html (routage côté React).
const clientDist = path.join(__dirname, '../../client/dist')

app.use(express.static(clientDist))

app.get(/^(?!\/api(?:\/|$)).*/, (req, res, next) => {
  res.sendFile(path.join(clientDist, 'index.html'), (error) => {
    if (error) next(error)
  })
})

// Gestion centrale des erreurs : on ne révèle jamais les détails au client.
app.use((error, req, res, next) => {
  console.error(error)
  if (error.code === '23503')
    return res.status(400).json({ error: 'Le projet associé est introuvable.' })
  if (
    error.code?.startsWith('08') ||
    ['53300', '57P01', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH'].includes(
      error.code
    ) ||
    error.message === 'timeout exceeded when trying to connect'
  ) {
    return res.status(503).json({
      error:
        'La base de données est temporairement indisponible. Vérifiez PostgreSQL puis réessayez.',
    })
  }
  res.status(500).json({ error: 'Une erreur serveur est survenue.' })
})

// Démarrage : vérifie la config, migre la base, puis lance le serveur (pas lancé pendant les tests).
if (require.main === module) {
  if (!process.env.DATABASE_URL || !secret || secret.length < 32) {
    console.error('Configurez DATABASE_URL et un SESSION_SECRET d’au moins 32 caractères.')
    process.exit(1)
  }
  initializeDatabase()
    .then(() => {
      const port = process.env.PORT || 3000
      const server = app.listen(port, () =>
        console.log(`API Nexa disponible sur http://localhost:${port}`)
      )
      // Arrêt propre : on finit les requêtes en cours puis on ferme le pool PostgreSQL.
      const shutdown = () => server.close(() => pool.end().finally(() => process.exit(0)))
      process.on('SIGTERM', shutdown)
      process.on('SIGINT', shutdown)
    })
    .catch(() => {
      console.error(
        'Connexion ou initialisation PostgreSQL impossible. Vérifie la configuration locale.'
      )
      process.exit(1)
    })
}

module.exports = app
