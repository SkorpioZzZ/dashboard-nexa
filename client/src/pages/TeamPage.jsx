import { useEffect, useState } from 'react'
import { Avatar, Header, RoleBadge } from '../components/shared.jsx'
import { api } from '../lib/api.js'

// Page « Équipe » : liste des membres, ajout par email et retrait.
export function TeamPage() {
  const [members, setMembers] = useState([])
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [removingId, setRemovingId] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Charge l'équipe au premier affichage.
  useEffect(() => {
    let cancelled = false

    api('/team')
      .then((data) => {
        if (!cancelled) setMembers(data)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  // Ajoute un membre à l'équipe.
  async function save(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    setSubmitting(true)

    try {
      const member = await api('/team', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      })

      setMembers((current) => [...current, member])
      setEmail('')
      setSuccess(`${member.name} a été ajouté à votre équipe.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  // Retire un membre de l'équipe.
  async function remove(id) {
    setError('')
    setSuccess('')
    setRemovingId(id)

    try {
      await api(`/team/${id}`, { method: 'DELETE' })
      setMembers((current) => current.filter((member) => member.id !== id))
      setSuccess('Le membre a été retiré de votre équipe.')
    } catch (err) {
      setError(err.message)
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <>
      <Header eyebrow="ESPACE DE TRAVAIL" title="Équipe" />

      <main className="page-content team-page">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Ajouter une personne</h2>
              <p>
                Saisissez l’adresse e-mail d’un compte Nexa existant pour l’ajouter à votre équipe.
              </p>
              <p>
                Votre équipe sert de carnet d’adresses. Les rôles et les autorisations se
                définissent projet par projet, depuis la page du projet.
              </p>
            </div>
          </div>

          <form className="shortcut-form" onSubmit={save}>
            <label>
              E-mail du compte Nexa
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="exemple@domaine.fr"
                maxLength={254}
                required
              />
            </label>

            <button className="primary-button" type="submit" disabled={submitting}>
              {submitting ? 'Ajout en cours…' : 'Ajouter'}
            </button>
          </form>

          {error && (
            <p className="team-feedback team-feedback-error" role="alert">
              {error}
            </p>
          )}
          {success && (
            <p className="team-feedback team-feedback-success" role="status">
              {success}
            </p>
          )}
        </section>

        <div className="team-grid">
          {loading ? (
            <p>Chargement de l’équipe…</p>
          ) : members.length === 0 ? (
            <p>Aucun membre dans votre équipe. Ajoutez un compte Nexa ci-dessus.</p>
          ) : (
            members.map((member) => {
              const initials = member.name
                .split(/\s+/)
                .map((part) => part[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()

              return (
                <article className="team-card" key={member.id}>
                  <Avatar initials={initials} color="blue" />
                  <h2>{member.name}</h2>

                  <a href={`mailto:${member.email}`}>{member.email}</a>

                  <ul className="team-roles" aria-label={`Rôles de ${member.name}`}>
                    {member.projects?.length ? (
                      member.projects.map((project) => (
                        <li key={project.id}>
                          <span>{project.name}</span>
                          <RoleBadge role={project.role} />
                        </li>
                      ))
                    ) : (
                      <li>Aucun projet partagé</li>
                    )}
                  </ul>

                  <button
                    className="team-remove-button"
                    type="button"
                    disabled={removingId === member.id}
                    onClick={() => remove(member.id)}
                  >
                    {removingId === member.id ? 'Retrait…' : 'Retirer'}
                  </button>
                </article>
              )
            })
          )}
        </div>
      </main>
    </>
  )
}
