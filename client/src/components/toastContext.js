import { createContext, useContext } from 'react'

export const ToastContext = createContext(null)

// Hors d'un ToastProvider, retombe sur window.alert pour ne jamais perdre un message d'erreur.
export function useToast() {
  const context = useContext(ToastContext)
  return context ?? { notify: (message) => window.alert(message) }
}
