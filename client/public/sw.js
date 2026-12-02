// Service worker : met en cache la « coquille » de l'app pour un chargement plus rapide.
const CACHE = 'nexa-v2-shell'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/nexa.svg']

// Installation : met en cache les fichiers de base.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)))
  self.skipWaiting()
})

// Activation : supprime les anciens caches.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
      )
  )
  self.clients.claim()
})

// Requêtes : sert le cache quand c'est possible.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  // Ne jamais mettre l'API en cache : données privées propres à chaque session.
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/index.html')))
    return
  }
  event.respondWith(
    caches.match(event.request).then(
      (cached) =>
        cached ||
        fetch(event.request).then((response) => {
          if (response.ok)
            caches.open(CACHE).then((cache) => cache.put(event.request, response.clone()))
          return response
        })
    )
  )
})
