import { useState } from 'react'
import { Header } from '../components/shared.jsx'
import { api } from '../lib/api.js'
import { readSaved } from '../lib/storage.js'
import { colorThemes } from '../lib/colors.js'

// Page « Paramètres » : préférences (enregistrées dans le navigateur), profil, mot de passe et suppression du compte.
export function SettingsPage({
  user,
  onUserUpdated,
  onAccountDeleted,
  onThemeChange,
  demo = false,
}) {
  const [settings, setSettings] = useState(() =>
    readSaved('nexa-settings', { general: {}, preferences: {} })
  )
  const [message, setMessage] = useState('')
  const [passwordMessage, setPasswordMessage] = useState('')
  function chooseTheme(theme) {
    const next = {
      ...settings,
      preferences: {
        ...settings.preferences,
        theme,
      },
    }
    localStorage.setItem('nexa-settings', JSON.stringify(next))
    setSettings(next)
    onThemeChange?.(theme)
    setMessage('Thème appliqué.')
  }
  // Enregistre les préférences dans le navigateur.
  function save(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const next = {
      ...settings,
      general: {
        ...settings.general,
        timezone: data.get('timezone'),
        dateFormat: data.get('dateFormat'),
        weekStart: data.get('weekStart'),
        defaultPage: data.get('defaultPage'),
      },
      preferences: {
        ...settings.preferences,
        theme: data.get('theme'),
      },
    }
    localStorage.setItem('nexa-settings', JSON.stringify(next))
    setSettings(next)
    onThemeChange?.(next.preferences.theme)
    setMessage('Préférences enregistrées.')
  }
  // Met à jour le profil.
  async function updateProfile(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    try {
      const result = await api('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: data.get('firstName'),
          lastName: data.get('lastName'),
          username: data.get('username'),
        }),
      })
      onUserUpdated(result.user)
      setMessage('Profil mis à jour.')
    } catch (error) {
      setMessage(error.message)
    }
  }
  // Change le mot de passe.
  async function updatePassword(event) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    if (data.get('newPassword') !== data.get('confirmPassword')) {
      setPasswordMessage('Les nouveaux mots de passe ne correspondent pas.')
      return
    }
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: data.get('currentPassword'),
          newPassword: data.get('newPassword'),
        }),
      })
      form.reset()
      setPasswordMessage('Mot de passe modifié.')
    } catch (error) {
      setPasswordMessage(error.message)
    }
  }
  return (
    <>
      <Header eyebrow="ESPACE DE TRAVAIL" title="Paramètres" />
      <main className="page-content settings-page">
        {demo && (
          <p className="demo-inline-note">
            Les préférences sont conservées dans ce navigateur. La gestion du compte nécessite une
            session connectée.
          </p>
        )}
        <section className="panel">
          <h2>Préférences</h2>
          <form className="shortcut-form" onSubmit={save}>
            <fieldset className="theme-picker">
              <legend>Ambiance de l’espace</legend>
              <p>Choisissez une palette de couleurs pour toute l’application.</p>
              <div className="theme-options">
                {colorThemes.map((theme) => (
                  <label className={`theme-option theme-${theme.value}`} key={theme.value}>
                    <input
                      type="radio"
                      name="theme"
                      value={theme.value}
                      checked={(settings.preferences?.theme || 'violet') === theme.value}
                      onChange={(event) => chooseTheme(event.target.value)}
                    />
                    <span className="theme-swatch" aria-hidden="true" />
                    <span>
                      <strong>{theme.label}</strong>
                      <small>{theme.description}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label>
              Fuseau horaire
              <input name="timezone" defaultValue={settings.general?.timezone || 'Europe/Paris'} />
            </label>
            <label>
              Format de date
              <input name="dateFormat" defaultValue={settings.general?.dateFormat || 'fr-FR'} />
            </label>
            <label>
              Début de semaine
              <select name="weekStart" defaultValue={settings.general?.weekStart || 'monday'}>
                <option value="monday">Lundi</option>
                <option value="sunday">Dimanche</option>
              </select>
            </label>
            <label>
              Page d’accueil
              <select name="defaultPage" defaultValue={settings.general?.defaultPage || '/'}>
                <option value="/">Vue d’ensemble</option>
                <option value="/projets">Projets</option>
                <option value="/taches">Tâches</option>
              </select>
            </label>
            <button className="primary-button">Enregistrer</button>
          </form>
        </section>
        {!demo && (
          <section className="panel">
            <h2>Profil</h2>
            <form className="shortcut-form" onSubmit={updateProfile}>
              <label>
                Prénom
                <input
                  name="firstName"
                  defaultValue={user.firstName || user.name.split(' ')[0]}
                  required
                />
              </label>
              <label>
                Nom
                <input
                  name="lastName"
                  defaultValue={user.lastName || user.name.split(' ').slice(1).join(' ')}
                  required
                />
              </label>
              <label>
                Nom d’utilisateur
                <input name="username" defaultValue={user.username || ''} required />
              </label>
              <button className="primary-button">Mettre à jour</button>
            </form>
          </section>
        )}
        {message && <p role="status">{message}</p>}
        {!demo && (
          <section className="panel">
            <h2>Mot de passe</h2>
            <form className="shortcut-form" onSubmit={updatePassword}>
              <label>
                Mot de passe actuel
                <input name="currentPassword" type="password" required />
              </label>
              <label>
                Nouveau mot de passe
                <input name="newPassword" type="password" minLength="8" required />
              </label>
              <label>
                Confirmer le mot de passe
                <input name="confirmPassword" type="password" minLength="8" required />
              </label>
              <button className="primary-button">Changer le mot de passe</button>
            </form>
            {passwordMessage && <p role="status">{passwordMessage}</p>}
          </section>
        )}
        {!demo && (
          <section className="panel">
            <h2>Zone sensible</h2>
            <p>La suppression de votre compte efface vos projets et tâches associés.</p>
            <button
              className="danger-button"
              onClick={async () => {
                const password = window.prompt(
                  'Saisissez votre mot de passe pour supprimer le compte.'
                )
                if (!password || !window.confirm('Confirmer la suppression définitive du compte ?'))
                  return
                try {
                  await api('/auth/account', {
                    method: 'DELETE',
                    body: JSON.stringify({ password }),
                  })
                  onAccountDeleted()
                } catch (error) {
                  setMessage(error.message)
                }
              }}
            >
              Supprimer mon compte
            </button>
          </section>
        )}
      </main>
    </>
  )
}
