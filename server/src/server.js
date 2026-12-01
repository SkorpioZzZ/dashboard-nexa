if (process.env.NODE_ENV !== 'test') require('dotenv').config()
const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const morgan = require('morgan')
const path = require('node:path')
const { initializeDatabase } = require('./db')
const { secret } = require('./middleware/auth')

const app = express()
const trustedProxies = (process.env.TRUSTED_PROXIES || '')
  .split(',')
  .map((proxy) => proxy.trim())
  .filter(Boolean)

if (trustedProxies.length) app.set('trust proxy', trustedProxies)

app.use(helmet())
app.use(
  cors({
    origin: [process.env.CLIENT_URL || 'http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true,
  })
)
app.use(express.json({ limit: '100kb' }))
app.use(morgan('dev'))

app.get('/api/health', (req, res) => res.json({ status: 'ok' }))
app.use('/api/auth', require('./routes/auth'))
app.use('/api/team', require('./routes/team'))
app.use('/api/projects', require('./routes/projects'))
app.use('/api/activity', require('./routes/activity'))
app.use('/api/tasks', require('./routes/tasks'))

const clientDist = path.join(__dirname, '../../client/dist')

app.use(express.static(clientDist))

app.get(/^(?!\/api(?:\/|$)).*/, (req, res, next) => {
  res.sendFile(path.join(clientDist, 'index.html'), (error) => {
    if (error) next(error)
  })
})

app.use((error, req, res, next) => {
  console.error(error)
  if (error.code === '23503')
    return res.status(400).json({ error: 'Le projet associé est introuvable.' })
  res.status(500).json({ error: 'Une erreur serveur est survenue.' })
})

if (require.main === module) {
  if (!process.env.DATABASE_URL || !secret || secret.length < 32) {
    console.error('Configurez DATABASE_URL et un SESSION_SECRET d’au moins 32 caractères.')
    process.exit(1)
  }
  initializeDatabase()
    .then(() => {
      const port = process.env.PORT || 3000
      app.listen(port, () => console.log(`API Nexa disponible sur http://localhost:${port}`))
    })
    .catch((error) => {
      console.error(
        'Connexion ou initialisation PostgreSQL impossible. Vérifie la configuration locale.'
      )
      process.exit(1)
    })
}

module.exports = app
