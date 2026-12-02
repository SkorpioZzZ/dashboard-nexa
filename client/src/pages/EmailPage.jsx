import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { EmailRows, Header } from '../components/shared.jsx'
import { useToast } from '../components/toastContext.js'
import { recentEmails } from '../data/initialData.js'
import { useMail } from '../hooks/useMail.js'

// Messages affichés au retour de la connexion Gmail (selon le paramètre ?mail= de l'URL).
const OUTCOMES = {
  connected: ['Compte Gmail connecté.', 'success'],
  denied: ['Connexion Gmail annulée : aucun accès n’a été accordé.', 'error'],
  error: ['La connexion à Gmail a échoué. Réessayez.', 'error'],
}

// Page « Email » : vraie boîte Gmail si connectée, sinon des exemples de démonstration.
export function EmailPage() {
  const mail = useMail()
  const { notify } = useToast()
  const [params, setParams] = useSearchParams()
  const outcome = params.get('mail')

  // Affiche le résultat de la connexion Gmail puis nettoie l'URL.
  useEffect(() => {
    if (!outcome || !OUTCOMES[outcome]) return
    notify(...OUTCOMES[outcome])
    setParams({}, { replace: true })
  }, [outcome, notify, setParams])

  return (
    <>
      <Header eyebrow="ESPACE DE TRAVAIL" title="Email" />
      <main className="page-content">
        <section className="panel email-panel">
          <div className="panel-header">
            <div>
              <h2>Boîte de réception</h2>
              <p>
                {mail.connected
                  ? `Compte Gmail : ${mail.email} (lecture seule)`
                  : 'Aperçu statique de messages récents'}
              </p>
            </div>
            {mail.connected ? (
              <button className="secondary-button" type="button" onClick={mail.disconnect}>
                Déconnecter Gmail
              </button>
            ) : mail.configured ? (
              <a className="primary-button" href={mail.connectUrl}>
                Connecter Gmail
              </a>
            ) : (
              <a
                className="text-link"
                href="https://mail.google.com"
                target="_blank"
                rel="noreferrer"
              >
                Ouvrir Gmail ↗
              </a>
            )}
          </div>
          {mail.error && (
            <p className="team-feedback team-feedback-error" role="alert">
              {mail.error}
            </p>
          )}
          {mail.connected ? (
            mail.messages.length ? (
              <EmailRows emails={mail.messages} />
            ) : (
              <p>Aucun message dans la boîte de réception.</p>
            )
          ) : (
            <>
              <EmailRows emails={recentEmails} />
              <small className="demo-note">
                Ces exemples ne sont pas synchronisés avec une boîte e-mail.
              </small>
            </>
          )}
        </section>
      </main>
    </>
  )
}
