import { useState } from 'react'
import { projectColors } from '../lib/colors.js'

// Formulaire de création de projet, réutilisé sur plusieurs pages.
export function ProjectForm({
  onCreate,
  onCreated,
  onCancel,
  submitLabel = 'Créer le projet',
  autoFocus = false,
  initialColor = 'purple',
}) {
  const [name, setName] = useState('')
  const [client, setClient] = useState('')
  const [description, setDescription] = useState('')
  const [due, setDue] = useState('')
  const [color, setColor] = useState(initialColor)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  // Crée le projet ; le formulaire est vidé seulement si la création a réussi.
  async function submit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const project = {
        name: name.trim(),
        client: client.trim(),
        due: due || null,
        color,
      }
      if (description.trim()) project.description = description.trim()
      const created = await onCreate(project)
      if (!created) {
        setError('Le projet n’a pas été créé. Vérifiez les informations et réessayez.')
        return
      }
      setName('')
      setClient('')
      setDescription('')
      setDue('')
      setColor('purple')
      onCreated?.()
    } catch (requestError) {
      setError(requestError.message || 'Une erreur est survenue. Réessayez.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="shortcut-form project-form" onSubmit={submit}>
      <label>
        Nom
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          autoFocus={autoFocus}
        />
      </label>
      <label>
        Client
        <input value={client} onChange={(event) => setClient(event.target.value)} />
      </label>
      <label>
        Description
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows="3"
          maxLength="2000"
        />
      </label>
      <label>
        Échéance
        <input type="date" value={due} onChange={(event) => setDue(event.target.value)} />
      </label>
      <label>
        Couleur du projet
        <select value={color} onChange={(event) => setColor(event.target.value)}>
          {projectColors.map((option) => (
            <option value={option.value} key={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <div className="project-form-actions">
        {onCancel && (
          <button
            type="button"
            className="secondary-button"
            onClick={onCancel}
            disabled={submitting}
          >
            Annuler
          </button>
        )}
        <button className="primary-button" disabled={submitting}>
          {submitting ? 'Création…' : submitLabel}
        </button>
      </div>
      {error && (
        <p className="project-form-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
