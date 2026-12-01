import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { toEmailRow } from '../lib/mail.js'

const API_URL = import.meta.env.VITE_API_URL || ''

// État de la connexion Gmail et derniers messages. Sans connexion (ou si le serveur n'est pas
// configuré), l'appelant affiche les e-mails de démonstration.
export function useMail() {
  const [state, setState] = useState({
    loading: true,
    configured: false,
    connected: false,
    email: null,
    messages: [],
    error: '',
  })

  const load = useCallback(async () => {
    try {
      const status = await api('/mail/status')
      if (!status.connected) {
        return { ...status, loading: false, messages: [], error: '' }
      }
      try {
        const messages = (await api('/mail/messages')).map((message, index) =>
          toEmailRow(message, index)
        )
        return { ...status, loading: false, messages, error: '' }
      } catch (error) {
        // 409 : le serveur a supprimé la connexion expirée ; on repasse en démo.
        const expired = /expiré/.test(error.message)
        return {
          ...status,
          connected: !expired && status.connected,
          loading: false,
          messages: [],
          error: error.message,
        }
      }
    } catch {
      return {
        loading: false,
        configured: false,
        connected: false,
        email: null,
        messages: [],
        error: '',
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    load().then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [load])

  const disconnect = async () => {
    try {
      await api('/mail', { method: 'DELETE' })
      setState((current) => ({
        ...current,
        connected: false,
        email: null,
        messages: [],
        error: '',
      }))
      return true
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }))
      return false
    }
  }

  return { ...state, connectUrl: `${API_URL}/api/mail/connect`, disconnect }
}
