import { useEffect, useState } from 'react'
import { NavLink, useNavigate, useParams } from 'react-router-dom'
import { Avatar, Header, ProgressBar, RoleBadge, roleLabels } from '../components/shared.jsx'
import { displayDate, getProjectProgress } from '../lib/projects.js'
import { statuses } from '../data/initialData.js'
import { getProjectColor, projectColors } from '../lib/colors.js'
import { api } from '../lib/api.js'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { useDraggable, useDroppable } from '@dnd-kit/core'

// Contenu d'une carte de tâche du kanban.
function TaskCardBody({ task }) {
  const initials = (task.person || '?')
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  return (
    <>
      <strong className="kanban-card-title">{task.title}</strong>
      <div className="kanban-card-meta">
        <Avatar initials={initials} color={task.color} />
        <span className={task.person ? '' : 'unassigned'}>{task.person || 'Non assignée'}</span>
        {task.due && <small className="kanban-due">{displayDate(task.due)}</small>}
      </div>
    </>
  )
}

// Carte de tâche déplaçable (glisser-déposer) avec statut et actions.
function KanbanTaskCard({
  task,
  projectColor,
  canEditTasks,
  canDeleteTasks,
  onUpdateTask,
  onDeleteTask,
  pending,
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: task.id,
    disabled: !canEditTasks || pending,
  })
  const stop = (event) => event.stopPropagation()

  return (
    <article
      ref={setNodeRef}
      className={`kanban-card project-tone-${projectColor}${pending ? ' saving' : ''}${
        isDragging ? ' dragging' : ''
      }${canEditTasks ? ' draggable' : ''}`}
      {...attributes}
      {...listeners}
    >
      <TaskCardBody task={task} />
      {(canEditTasks || canDeleteTasks) && (
        <div className="kanban-card-footer">
          {canEditTasks ? (
            <select
              aria-label={`Statut de ${task.title}`}
              value={task.status}
              disabled={pending}
              onPointerDown={stop}
              onKeyDown={stop}
              onChange={(event) => onUpdateTask(task.id, { status: event.target.value })}
            >
              {statuses.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          ) : (
            <span />
          )}
          <span className="kanban-card-actions">
            {canEditTasks && (
              <button
                type="button"
                onPointerDown={stop}
                onKeyDown={stop}
                onClick={() => {
                  const nextTitle = window.prompt('Modifier le titre de la tâche', task.title)
                  if (nextTitle?.trim()) onUpdateTask(task.id, { title: nextTitle.trim() })
                }}
              >
                Modifier
              </button>
            )}
            {canDeleteTasks && (
              <button
                type="button"
                className="danger"
                onPointerDown={stop}
                onKeyDown={stop}
                onClick={() =>
                  window.confirm(`Supprimer « ${task.title} » ?`) && onDeleteTask(task.id)
                }
              >
                Supprimer
              </button>
            )}
          </span>
        </div>
      )}
      {pending && (
        <span className="kanban-saving" role="status">
          Enregistrement…
        </span>
      )}
    </article>
  )
}

// Colonne du kanban (un statut) où l'on peut déposer des cartes.
function KanbanColumn({ status, tasks, children }) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  return (
    <div ref={setNodeRef} className={`kanban-column${isOver ? ' drop-ready' : ''}`}>
      <div className="kanban-column-header">
        <h2>{status}</h2>
        <span>{tasks.length}</span>
      </div>
      <div className="kanban-cards">{children}</div>
    </div>
  )
}

// Page d'un projet : kanban des tâches, membres et partage, gestion du projet.
export function ProjectPage({
  projects,
  tasks,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onUpdateProject,
  onDeleteProject,
  onRefresh,
  isDemo = false,
}) {
  const { id } = useParams()
  const navigate = useNavigate()
  // Projet courant (d'après l'URL) et ses tâches.
  const project = projects.find((item) => item.id === id)
  const projectTasks = tasks.filter((task) => task.projectId === id)
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [memberEmail, setMemberEmail] = useState('')
  const [memberRole, setMemberRole] = useState('lecteur')
  const [memberMessage, setMemberMessage] = useState('')
  const [pendingTaskId, setPendingTaskId] = useState(null)
  const [activeTaskId, setActiveTaskId] = useState(null)
  const [isManageModalOpen, setManageModalOpen] = useState(false)
  const [projectForm, setProjectForm] = useState({
    name: '',
    client: '',
    description: '',
    color: 'purple',
  })
  const [projectFormError, setProjectFormError] = useState('')
  // Le glisser-déposer démarre après 6 px de mouvement (pour ne pas bloquer les clics) ; clavier aussi.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor)
  )
  // Ferme la fenêtre de gestion du projet avec Échap.
  useEffect(() => {
    if (!isManageModalOpen) return undefined
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setManageModalOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [isManageModalOpen])

  if (!project)
    return (
      <>
        <Header eyebrow="PROJET" title="Projet introuvable" />
        <main className="page-content">
          <NavLink to="/projets">← Retour aux projets</NavLink>
        </main>
      </>
    )

  // Ajoute une tâche dans la première colonne.
  async function addTask(event) {
    event.preventDefault()
    const result = await onCreateTask({
      title: title.trim(),
      projectId: id,
      due: due || null,
      status: statuses[0],
    })
    if (result) {
      setTitle('')
      setDue('')
    }
  }
  // Ouvre la fenêtre de modification, préremplie avec les infos du projet.
  function openManageModal() {
    setProjectForm({
      name: project.name || '',
      client: project.client || '',
      description: project.description || '',
      color: getProjectColor(project.color),
    })
    setProjectFormError('')
    setManageModalOpen(true)
  }
  // Enregistre les modifications du projet.
  async function saveProject(event) {
    event.preventDefault()
    setProjectFormError('')
    const result = await onUpdateProject(id, {
      name: projectForm.name.trim(),
      client: projectForm.client.trim(),
      description: projectForm.description.trim(),
      color: projectForm.color,
    })
    if (!result) {
      setProjectFormError('Le projet n’a pas été modifié. Réessayez.')
      return
    }
    setManageModalOpen(false)
  }
  // Partage le projet avec une personne (par email) et un rôle.
  async function share(event) {
    event.preventDefault()
    setMemberMessage('')
    try {
      await api(`/projects/${encodeURIComponent(id)}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: memberEmail, role: memberRole }),
      })
      setMemberEmail('')
      setMemberRole('lecteur')
      setMemberMessage('Accès partagé avec succès.')
      await onRefresh()
    } catch (error) {
      setMemberMessage(error.message)
    }
  }

  const isOwner = project?.isOwner === true
  // Droits calculés par le serveur (source unique : server/src/lib/permissions.js).
  const permissions =
    project?.permissions ||
    (isOwner
      ? {
          can_edit_tasks: true,
          can_delete_tasks: true,
          can_edit_project: true,
          can_delete_project: true,
          can_manage_members: true,
          can_manage_roles: true,
        }
      : {})
  const canEditTasks = permissions.can_edit_tasks === true
  const canDeleteTasks = permissions.can_delete_tasks === true
  const canManageMembers = !isDemo && permissions.can_manage_members === true
  const canManageRoles = permissions.can_manage_roles === true
  const canEditProject = permissions.can_edit_project === true
  const canDeleteProject = permissions.can_delete_project === true
  const myRole = isOwner ? 'proprietaire' : project?.role

  // Change le rôle d'un membre.
  async function changeMemberRole(memberId, role) {
    setMemberMessage('')
    try {
      await api(`/projects/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      })
      await onRefresh()
    } catch (error) {
      setMemberMessage(error.message)
    }
  }

  // Fin d'un glisser-déposer : change le statut de la tâche selon la colonne d'arrivée.
  async function moveTask(event) {
    setActiveTaskId(null)
    const task = projectTasks.find((item) => String(item.id) === String(event.active.id))
    const nextStatus = String(event.over?.id || '')
    if (!canEditTasks || !task || !statuses.includes(nextStatus) || task.status === nextStatus)
      return

    setPendingTaskId(task.id)
    try {
      // The workspace hook refreshes server data on success and returns null on failure.
      // Keeping the prop as the rendered source avoids leaving a failed optimistic status behind.
      await onUpdateTask(task.id, { status: nextStatus })
    } finally {
      setPendingTaskId(null)
    }
  }

  // Tableau kanban : une colonne par statut.
  const kanbanBoard = (
    <section className="kanban-board" aria-label="Tableau Kanban des tâches">
      {statuses.map((status) => {
        const column = projectTasks.filter((task) => task.status === status)
        return (
          <KanbanColumn key={status} status={status} tasks={column}>
            {column.map((task) => (
              <KanbanTaskCard
                key={task.id}
                task={task}
                projectColor={getProjectColor(project.color)}
                canEditTasks={canEditTasks}
                canDeleteTasks={canDeleteTasks}
                onUpdateTask={onUpdateTask}
                onDeleteTask={onDeleteTask}
                pending={pendingTaskId === task.id}
              />
            ))}
          </KanbanColumn>
        )
      })}
    </section>
  )

  return (
    <>
      <Header eyebrow="PROJET" title={project.name} />
      <main className={`page-content project-page project-tone-${getProjectColor(project.color)}`}>
        <section className="panel project-overview-card">
          <div className="panel-header">
            <div>
              <p>
                {project.client || 'Projet'} · {projectTasks.length} tâche(s) · Votre rôle :{' '}
                <RoleBadge role={myRole} />
              </p>
              {project.description && (
                <p className="project-detail-description">{project.description}</p>
              )}
              <ProgressBar
                value={getProjectProgress(id, tasks)}
                color={getProjectColor(project.color)}
              />
            </div>
          </div>
          {canEditProject && (
            <div className="project-actions">
              <button className="secondary-button" onClick={openManageModal}>
                Gérer le projet
              </button>
            </div>
          )}
        </section>
        {isDemo && (
          <p className="demo-inline-note">
            Le partage de projets est disponible avec un compte Nexa. Ici, vos changements restent
            dans cette démo.
          </p>
        )}
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>{canManageMembers ? 'Partager le projet' : 'Membres du projet'}</h2>
              {canManageMembers && <p>La personne doit déjà avoir un compte Nexa.</p>}
            </div>
          </div>
          {canManageMembers && (
            <form className="shortcut-form" onSubmit={share}>
              <label>
                Adresse e-mail
                <input
                  type="email"
                  value={memberEmail}
                  onChange={(event) => setMemberEmail(event.target.value)}
                  required
                />
              </label>
              <label>
                Rôle
                <select value={memberRole} onChange={(event) => setMemberRole(event.target.value)}>
                  <option value="lecteur">Lecteur</option>
                  {canManageRoles && (
                    <>
                      <option value="developpeur">Développeur</option>
                      <option value="responsable">Responsable</option>
                      <option value="administrateur">Administrateur</option>
                    </>
                  )}
                </select>
              </label>
              <button className="primary-button">Partager</button>
            </form>
          )}
          {memberMessage && <p role="status">{memberMessage}</p>}
          <div className="project-member-list">
            {project.members?.map((member) => (
              <div className="project-member" key={member.id}>
                <Avatar
                  initials={member.name
                    .split(/\s+/)
                    .map((part) => part[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                />
                <span>
                  <strong>{member.name}</strong>
                  {canManageRoles ? (
                    <select
                      aria-label={`Rôle de ${member.name}`}
                      value={member.role}
                      onChange={(event) => changeMemberRole(member.id, event.target.value)}
                    >
                      {['lecteur', 'developpeur', 'responsable', 'administrateur'].map((role) => (
                        <option key={role} value={role}>
                          {roleLabels[role]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <RoleBadge role={member.role} />
                  )}
                </span>
              </div>
            ))}
            {!project.members?.length && <p>Aucun membre pour le moment.</p>}
          </div>
        </section>
        {canEditTasks && (
          <form className="add-task-form" onSubmit={addTask}>
            <input
              aria-label="Titre de la tâche"
              placeholder="Ajouter une tâche…"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
            />
            <input
              aria-label="Échéance"
              type="date"
              value={due}
              onChange={(event) => setDue(event.target.value)}
            />
            <button className="primary-button">Ajouter</button>
          </form>
        )}
        {canEditTasks && projectTasks.length ? (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={(event) => setActiveTaskId(event.active.id)}
            onDragCancel={() => setActiveTaskId(null)}
            onDragEnd={moveTask}
          >
            {kanbanBoard}
            <DragOverlay>
              {activeTaskId && projectTasks.find((item) => item.id === activeTaskId) ? (
                <div className="kanban-card overlay">
                  <TaskCardBody task={projectTasks.find((item) => item.id === activeTaskId)} />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        ) : (
          kanbanBoard
        )}
      </main>
      {isManageModalOpen && (
        <div
          className="modal-backdrop project-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setManageModalOpen(false)
          }}
        >
          <section
            className="modal project-manage-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-manage-title"
          >
            <button
              className="modal-close"
              type="button"
              aria-label="Fermer"
              onClick={() => setManageModalOpen(false)}
            >
              ×
            </button>
            <h2 id="project-manage-title">Gérer le projet</h2>
            <p>Modifiez les informations du projet ou supprimez-le.</p>
            <form className="project-manage-form" onSubmit={saveProject}>
              <label>
                Nom
                <input
                  value={projectForm.name}
                  onChange={(event) => setProjectForm({ ...projectForm, name: event.target.value })}
                  required
                />
              </label>
              <label>
                Client
                <input
                  value={projectForm.client}
                  onChange={(event) =>
                    setProjectForm({ ...projectForm, client: event.target.value })
                  }
                />
              </label>
              <label>
                Description
                <textarea
                  value={projectForm.description}
                  onChange={(event) =>
                    setProjectForm({ ...projectForm, description: event.target.value })
                  }
                  rows="4"
                  maxLength="2000"
                />
              </label>
              <label>
                Couleur du projet
                <select
                  value={projectForm.color}
                  onChange={(event) =>
                    setProjectForm({ ...projectForm, color: event.target.value })
                  }
                >
                  {projectColors.map((option) => (
                    <option value={option.value} key={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              {projectFormError && (
                <p className="project-form-error" role="alert">
                  {projectFormError}
                </p>
              )}
              <div className="project-form-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setManageModalOpen(false)}
                >
                  Annuler
                </button>
                <button className="primary-button">Enregistrer</button>
              </div>
            </form>
            {canDeleteProject && (
              <div className="project-delete-zone">
                <p>Cette action supprime définitivement le projet et ses tâches.</p>
                <button
                  className="danger-button"
                  type="button"
                  onClick={async () => {
                    if (!window.confirm(`Supprimer « ${project.name} » et ses tâches ?`)) return
                    if (await onDeleteProject(id)) navigate('/projets')
                  }}
                >
                  Supprimer le projet
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  )
}
