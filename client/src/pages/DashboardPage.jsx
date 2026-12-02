import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import {
  ActivityRows,
  EmailRows,
  Header,
  Icon,
  ProjectRow,
  StatCard,
  TaskTable,
} from '../components/shared.jsx'
import { ProjectForm } from '../components/ProjectForm.jsx'
import { developmentApps, recentEmails, statuses } from '../data/initialData.js'
import { dateOffset, getProjectsWithProgress } from '../lib/projects.js'
import { useMail } from '../hooks/useMail.js'

// Tableau de bord (ou page « Activité » avec `showAllActivity`) : statistiques, projets en cours, activité.
export function DashboardPage({
  projects,
  tasks,
  activity,
  hasMoreActivity = false,
  onLoadMoreActivity,
  user,
  showAllActivity = false,
  onDeleteProject,
  onCreateProject,
}) {
  const mail = useMail()
  const [isProjectModalOpen, setProjectModalOpen] = useState(false)
  // Projets avec avancement, et compteurs pour les cartes de statistiques.
  const calculatedProjects = getProjectsWithProgress(projects, tasks)
  const completedProjects = calculatedProjects.filter((project) => project.status === 'Terminé')
  const completedTasks = tasks.filter((task) => task.status === 'Terminé').length
  const activeProjects = calculatedProjects.filter((project) => project.status !== 'Terminé')
  const completionRate = tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0
  const today = dateOffset(0)
  const nextWeek = dateOffset(7)
  const overdueTasks = tasks.filter(
    (task) => task.due && task.due < today && task.status !== 'Terminé'
  )
  const upcomingTasks = tasks.filter(
    (task) => task.due && task.due >= today && task.due <= nextWeek && task.status !== 'Terminé'
  )
  const statusSummary = statuses.map((status) => ({
    status,
    count: tasks.filter((task) => task.status === status).length,
  }))
  // Nom affiché dans l'accueil, avec plusieurs solutions de repli.
  const displayName =
    user?.name?.trim() ||
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() ||
    user?.username?.trim() ||
    user?.email?.split('@')[0] ||
    ''

  // Ferme la fenêtre « Nouveau projet » avec la touche Échap.
  useEffect(() => {
    if (!isProjectModalOpen) return undefined
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setProjectModalOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [isProjectModalOpen])
  return (
    <>
      <Header
        eyebrow={showAllActivity ? 'HISTORIQUE' : 'ESPACE DE TRAVAIL'}
        title={showAllActivity ? 'Activité récente' : 'Vue d’ensemble'}
        welcome={displayName ? `Bienvenue, ${displayName}` : 'Bienvenue sur votre espace Nexa'}
        action={
          !showAllActivity
            ? { label: 'Nouveau projet', onClick: () => setProjectModalOpen(true) }
            : undefined
        }
      />
      <main className="page-content">
        {!showAllActivity && (
          <div className="dashboard-insights">
            <section className="stats-grid dashboard-stats" aria-label="Indicateurs des projets">
              <StatCard
                to="/projets"
                label="Projets actifs"
                value={activeProjects.length}
                note={`${completedProjects.length} projet(s) terminé(s)`}
                icon="folder"
                tone="purple"
              />
              <StatCard
                to="/taches"
                label="Tâches terminées"
                value={`${completionRate}%`}
                note={`${completedTasks} sur ${tasks.length}`}
                icon="check"
                tone="green"
              />
              <StatCard
                to="/taches"
                label="En retard"
                value={overdueTasks.length}
                note="tâche(s) à traiter"
                icon="calendar"
                tone="orange"
              />
              <StatCard
                to="/calendrier"
                label="À venir · 7 jours"
                value={upcomingTasks.length}
                note="échéance(s) non terminée(s)"
                icon="calendar"
                tone="blue"
              />
            </section>
            <section className="panel status-distribution" aria-labelledby="status-chart-title">
              <div>
                <h2 id="status-chart-title">Répartition des tâches</h2>
                <p>État actuel de l’ensemble des projets.</p>
              </div>
              {tasks.length ? (
                <>
                  <div
                    className="status-chart-bar"
                    role="img"
                    aria-label={statusSummary
                      .map(({ status, count }) => `${count} ${status.toLowerCase()}`)
                      .join(', ')}
                  >
                    {statusSummary.map(
                      ({ status, count }, index) =>
                        count > 0 && (
                          <span
                            key={status}
                            className={`status-chart-segment status-chart-segment-${index}`}
                            style={{ flexGrow: count }}
                          />
                        )
                    )}
                  </div>
                  <ul className="status-chart-legend">
                    {statusSummary.map(({ status, count }, index) => (
                      <li key={status}>
                        <span className={`status-chart-dot status-chart-dot-${index}`} />
                        <span>{status}</span>
                        <strong>{count}</strong>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="analytics-empty">Ajoutez des tâches pour voir leur répartition.</p>
              )}
            </section>
          </div>
        )}
        <section className="panel project-panel">
          <div className="panel-header">
            <div>
              <h2>{showAllActivity ? 'Activité' : 'Projets en cours'}</h2>
              <p>
                {showAllActivity
                  ? 'Dernières actions sur vos projets et tâches.'
                  : 'Avancement calculé à partir des tâches.'}
              </p>
            </div>
            <NavLink className="text-link" to={showAllActivity ? '/projets' : '/projets'}>
              {showAllActivity ? 'Voir les projets →' : 'Tous les projets →'}
            </NavLink>
          </div>
          {showAllActivity ? (
            <div className="activity-list">
              {activity.length ? (
                <ActivityRows activity={activity} />
              ) : (
                <p className="activity-empty">L’activité de vos projets apparaîtra ici.</p>
              )}
              {hasMoreActivity && (
                <button className="secondary-button" type="button" onClick={onLoadMoreActivity}>
                  Charger plus d’activité
                </button>
              )}
            </div>
          ) : (
            <div className="project-list">
              {calculatedProjects
                .filter((project) => project.status !== 'Terminé')
                .map((project) => (
                  <div className="dashboard-project-item" key={project.id}>
                    <ProjectRow project={project} />
                    {project.isOwner !== false && (
                      <div className="dashboard-project-actions">
                        <NavLink
                          className="project-action-button edit"
                          to={`/projets/${project.id}`}
                        >
                          <Icon name="edit" />
                          Modifier
                        </NavLink>
                        <button
                          className="project-action-button remove"
                          onClick={() => {
                            if (window.confirm(`Supprimer « ${project.name} » et ses tâches ?`))
                              onDeleteProject?.(project.id)
                          }}
                        >
                          <Icon name="trash" />
                          Supprimer
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              {!calculatedProjects.some((project) => project.status !== 'Terminé') && (
                <div className="dashboard-empty">
                  <p>Aucun projet en cours pour le moment.</p>
                  {onCreateProject && (
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => setProjectModalOpen(true)}
                    >
                      {projects.length ? 'Créer un nouveau projet' : 'Créer votre premier projet'} →
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
        {!showAllActivity && (
          <>
            <section className="dashboard-overview-grid dashboard-main-grid">
              <section className="panel dashboard-overview-panel dashboard-task-panel">
                <div className="panel-header">
                  <div>
                    <h2>Tâches récentes</h2>
                    <p>Les tâches de tous vos projets.</p>
                  </div>
                  <NavLink to="/taches" className="text-link">
                    Toutes les tâches →
                  </NavLink>
                </div>
                <TaskTable tasks={tasks.slice(0, 8)} projects={projects} />
              </section>
              <section className="panel dashboard-overview-panel">
                <div className="panel-header">
                  <div>
                    <h2>Activité récente</h2>
                    <p>Dernières actions sur vos projets et tâches.</p>
                  </div>
                  <NavLink className="text-link" to="/activite">
                    Historique →
                  </NavLink>
                </div>
                <div className="activity-list">
                  {activity.length ? (
                    <ActivityRows activity={activity.slice(0, 4)} />
                  ) : (
                    <p className="activity-empty">L’activité de vos projets apparaîtra ici.</p>
                  )}
                </div>
              </section>
            </section>
            <section className="dashboard-overview-grid dashboard-secondary-grid">
              <section className="panel dashboard-overview-panel">
                <div className="panel-header">
                  <div>
                    <h2>Derniers e-mails</h2>
                    <p>
                      {mail.connected
                        ? `Gmail : ${mail.email}`
                        : 'Exemples de messages de démonstration.'}
                    </p>
                  </div>
                  <NavLink className="text-link" to="/email">
                    Voir Mail →
                  </NavLink>
                </div>
                {mail.connected ? (
                  mail.messages.length ? (
                    <EmailRows emails={mail.messages.slice(0, 3)} />
                  ) : (
                    <p>Aucun message dans la boîte de réception.</p>
                  )
                ) : (
                  <>
                    <EmailRows emails={recentEmails.slice(0, 3)} />
                    <small className="demo-note">
                      Ces messages ne sont pas synchronisés avec une boîte e-mail.
                    </small>
                  </>
                )}
              </section>
              <section className="panel dashboard-overview-panel">
                <div className="panel-header">
                  <div>
                    <h2>Raccourcis</h2>
                    <p>Vos outils de travail favoris.</p>
                  </div>
                  <NavLink className="text-link" to="/raccourcis">
                    Gérer →
                  </NavLink>
                </div>
                <div className="shortcut-grid">
                  {developmentApps.map((app) => (
                    <a
                      className="app-shortcut"
                      href={app.url}
                      target="_blank"
                      rel="noreferrer"
                      key={app.name}
                    >
                      <span className={`app-icon ${app.tone}`}>{app.icon}</span>
                      <span>
                        <strong>{app.name}</strong>
                        <small>{app.description}</small>
                      </span>
                    </a>
                  ))}
                </div>
              </section>
            </section>
          </>
        )}
      </main>
      {isProjectModalOpen && (
        <div
          className="modal-backdrop project-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setProjectModalOpen(false)
          }}
        >
          <section
            className="modal project-create-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-modal-title"
            aria-describedby="project-modal-description"
          >
            <button
              className="modal-close"
              type="button"
              aria-label="Fermer"
              onClick={() => setProjectModalOpen(false)}
            >
              ×
            </button>
            <h2 id="project-modal-title">Nouveau projet</h2>
            <p id="project-modal-description">Ajoutez un projet à votre espace.</p>
            <ProjectForm
              onCreate={onCreateProject}
              onCreated={() => setProjectModalOpen(false)}
              onCancel={() => setProjectModalOpen(false)}
              autoFocus
            />
          </section>
        </div>
      )}
    </>
  )
}
