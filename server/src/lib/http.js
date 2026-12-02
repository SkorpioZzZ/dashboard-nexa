// Envoie les erreurs des routes async vers le gestionnaire d'erreurs d'Express.
function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next)
}

module.exports = { asyncRoute }
