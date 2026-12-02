// Couleurs des pastilles d'initiales, utilisées à tour de rôle.
const COLORS = ['orange', 'blue', 'green', 'lilac']

// Initiales (2 max) d'un nom d'expéditeur.
const initialsOf = (name) =>
  name
    .replace(/[<>"]/g, '')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?'

// Heure si le mail est d'aujourd'hui, « Hier », sinon la date courte.
function timeLabel(isoDate, now = new Date()) {
  const date = new Date(isoDate)
  const dayStart = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate())
  const days = Math.round((dayStart(now) - dayStart(date)) / 86400000)
  if (days <= 0) {
    return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  }
  if (days === 1) return 'Hier'
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
}

// Convertit un message renvoyé par /api/mail/messages vers le format affiché par EmailRows.
export function toEmailRow(message, index = 0, now = new Date()) {
  return {
    id: message.id,
    sender: message.sender,
    initials: initialsOf(message.sender),
    color: COLORS[index % COLORS.length],
    subject: message.subject,
    preview: message.preview,
    time: timeLabel(message.date, now),
    unread: message.unread,
  }
}
