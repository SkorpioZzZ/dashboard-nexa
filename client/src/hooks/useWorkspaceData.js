import { useCallback, useState } from 'react'
import { api } from '../lib/api.js'

// Taille d'une page du journal d'activité.
const ACTIVITY_PAGE_SIZE = 30

// Hook central des données : projets, tâches et activité, avec les actions pour les modifier.
// `notify` affiche les erreurs d'une action (toast dans l'application, alert par défaut).
export function useWorkspaceData({ notify = (message) => window.alert(message) } = {}) {
  const [projects, setProjects] = useState([])
  const [tasks, setTasks] = useState([])
  const [activity, setActivity] = useState([])
  const [hasMoreActivity, setHasMoreActivity] = useState(false)

  // Recharge tout depuis le serveur.
  const refreshWorkspace = useCallback(async () => {
    const [nextProjects, nextTasks, nextActivity] = await Promise.all([
      api('/projects'),
      api('/tasks'),
      api(`/activity?limit=${ACTIVITY_PAGE_SIZE}`),
    ])
    setProjects(nextProjects)
    setTasks(nextTasks)
    setActivity(nextActivity)
    setHasMoreActivity(nextActivity.length === ACTIVITY_PAGE_SIZE)
  }, [])

  // Vide les données (ex. à la déconnexion).
  const clearWorkspace = () => {
    setProjects([])
    setTasks([])
    setActivity([])
    setHasMoreActivity(false)
  }

  // Exécute une action, recharge les données si elle réussit, sinon affiche l'erreur.
  const run = async (operation) => {
    try {
      const result = await operation()
      await refreshWorkspace()
      return result ?? true
    } catch (error) {
      notify(error.message)
      return null
    }
  }

  // Charge la page suivante du journal d'activité.
  const loadMoreActivity = async () => {
    const last = activity.at(-1)
    if (!last) return
    try {
      const more = await api(`/activity?limit=${ACTIVITY_PAGE_SIZE}&before=${last.id}`)
      setActivity((current) => [...current, ...more])
      setHasMoreActivity(more.length === ACTIVITY_PAGE_SIZE)
    } catch (error) {
      notify(error.message)
    }
  }

  // Actions sur les projets et les tâches : chacune appelle l'API puis recharge.
  const createProject = (project) =>
    run(() =>
      api('/projects', {
        method: 'POST',
        body: JSON.stringify(project),
      })
    )
  const updateProject = (id, changes) =>
    run(() =>
      api(`/projects/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      })
    )
  const deleteProject = (id) =>
    run(() => api(`/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }))
  const createTask = (task) =>
    run(() =>
      api('/tasks', {
        method: 'POST',
        body: JSON.stringify(task),
      })
    )
  const updateTask = (id, changes) =>
    run(() =>
      api(`/tasks/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      })
    )
  const deleteTask = (id) =>
    run(() => api(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }))

  return {
    projects,
    tasks,
    activity,
    hasMoreActivity,
    loadMoreActivity,
    refreshWorkspace,
    clearWorkspace,
    createProject,
    updateProject,
    deleteProject,
    createTask,
    updateTask,
    deleteTask,
  }
}
