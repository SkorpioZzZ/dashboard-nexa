import { useCallback, useMemo, useRef, useState } from 'react'
import { ToastContext } from './toastContext.js'
import './toasts.css'

// Notifications temporaires (toasts) : durée d'affichage avant disparition.
const TOAST_DURATION_MS = 6000

// Fournit `notify(message, type)` à toute l'app (4 notifications visibles au maximum).
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(0)

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const notify = useCallback(
    (message, type = 'error') => {
      const id = (nextId.current += 1)
      setToasts((current) => [...current.slice(-3), { id, message, type }])
      setTimeout(() => dismiss(id), TOAST_DURATION_MS)
    },
    [dismiss]
  )

  const value = useMemo(() => ({ notify }), [notify])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite">
        {toasts.map((toast) => (
          <div
            className={`toast toast-${toast.type}`}
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              aria-label="Fermer la notification"
              onClick={() => dismiss(toast.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
