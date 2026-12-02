// Client Gmail (lecture seule) : connexion OAuth Google puis lecture de la boîte de réception.
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const API_URL = 'https://gmail.googleapis.com/gmail/v1/users/me'
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'

// Le jeton est invalide, révoqué ou expiré : l'utilisateur doit reconnecter son compte.
class GmailAuthError extends Error {}
// Gmail est injoignable ou répond une erreur inattendue.
class GmailError extends Error {}

const clientId = () => process.env.GOOGLE_CLIENT_ID
const clientSecret = () => process.env.GOOGLE_CLIENT_SECRET
const redirectUri = () =>
  process.env.GOOGLE_REDIRECT_URI ||
  `http://localhost:${process.env.PORT || 3000}/api/mail/callback`

// Vrai si les identifiants Google sont renseignés dans l'environnement.
function isConfigured() {
  return Boolean(clientId() && clientSecret())
}

// URL de la page Google où l'utilisateur autorise l'accès à ses mails.
function buildAuthUrl(state) {
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
  })
  return `${AUTH_URL}?${params}`
}

// Appel HTTP vers Google, avec conversion des échecs en erreurs claires.
async function request(url, options) {
  let response
  try {
    response = await fetch(url, options)
  } catch {
    throw new GmailError('Gmail est injoignable.')
  }
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (body.error === 'invalid_grant' || response.status === 401) {
      throw new GmailAuthError('Autorisation Gmail invalide.')
    }
    throw new GmailError(`Gmail a répondu ${response.status}.`)
  }
  return body
}

function tokenRequest(fields) {
  return request(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId(),
      client_secret: clientSecret(),
      ...fields,
    }),
  })
}

// Échange le code reçu après l'autorisation contre des jetons d'accès.
const exchangeCode = (code) =>
  tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() })

// Obtient un nouveau jeton d'accès (de courte durée) à partir du refresh token.
async function refreshAccessToken(refreshToken) {
  const body = await tokenRequest({ refresh_token: refreshToken, grant_type: 'refresh_token' })
  return body.access_token
}

const authorized = (accessToken) => ({ headers: { Authorization: `Bearer ${accessToken}` } })

async function getProfileEmail(accessToken) {
  const profile = await request(`${API_URL}/profile`, authorized(accessToken))
  return profile.emailAddress
}

// Gmail renvoie les aperçus avec des entités HTML (&amp;…) : on les décode.
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }
const decodeEntities = (text = '') => text.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e])

// Extrait le nom lisible de « Nom <email> » (ou l'email si pas de nom).
function senderName(from = '') {
  const match = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
  return (match ? match[1].trim() || match[2] : from).trim() || 'Expéditeur inconnu'
}

// Convertit un mail Gmail brut en objet simple pour le front.
function toMessage(raw) {
  const header = (name) =>
    raw.payload?.headers?.find((item) => item.name.toLowerCase() === name)?.value
  return {
    id: raw.id,
    sender: senderName(header('from')),
    subject: header('subject') || '(sans objet)',
    preview: decodeEntities(raw.snippet),
    date: new Date(Number(raw.internalDate)).toISOString(),
    unread: Array.isArray(raw.labelIds) && raw.labelIds.includes('UNREAD'),
  }
}

// Récupère les derniers mails de la boîte de réception (liste, puis détail de chacun).
async function listInbox(accessToken, maxResults = 10) {
  const list = await request(
    `${API_URL}/messages?${new URLSearchParams({ maxResults, labelIds: 'INBOX' })}`,
    authorized(accessToken)
  )
  const details = await Promise.all(
    (list.messages || []).map((message) =>
      request(
        `${API_URL}/messages/${encodeURIComponent(message.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`,
        authorized(accessToken)
      )
    )
  )
  return details.map(toMessage)
}

// Révoque l'accès chez Google (déconnexion de Gmail) ; les erreurs sont ignorées.
async function revoke(token) {
  await fetch(`${REVOKE_URL}?${new URLSearchParams({ token })}`, { method: 'POST' }).catch(() => {})
}

module.exports = {
  GmailAuthError,
  GmailError,
  buildAuthUrl,
  exchangeCode,
  getProfileEmail,
  isConfigured,
  listInbox,
  refreshAccessToken,
  revoke,
}
