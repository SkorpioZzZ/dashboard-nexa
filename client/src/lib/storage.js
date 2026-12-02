// Lit une valeur sauvegardée dans le navigateur ; renvoie `fallback` si absente ou illisible.
export function readSaved(key, fallback) {
  try {
    const saved = localStorage.getItem(key)
    return saved ? JSON.parse(saved) : fallback
  } catch {
    return fallback
  }
}
