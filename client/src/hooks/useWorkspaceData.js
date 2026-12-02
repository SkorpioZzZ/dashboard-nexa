import { useCallback, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { demoActivity, demoProjects, demoTasks, demoUser } from '../data/demoWorkspace.js'

// Taille d'une page du journal d'activité.
const ACTIVITY_PAGE_SIZE = 30

// Hook central des données : projets, tâches et activité, avec les actions pour les modifier.
// `notify` affiche les erreurs d'une action (toast dans l'application, alert par défaut).
export function useWorkspaceData({
  demo = false,
  notify = (message) => window.alert(message),
} = {}) {
  const [projects, setProjects] = useState([])
  const [tasks, setTasks] = useState([])
  const [activity, setActivity] = useState([])
  const [hasMoreActivity, setHasMoreActivity] = useState(false)
  const demoId = useRef(0)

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

  const startDemoWorkspace = () => {
    demoId.current = 0
    setProjects(demoProjects)
    setTasks(demoTasks)
    setActivity(demoActivity)
  }

  const recordDemoActivity = (action, entityName) => {
    setActivity((current) => [
      {
        id: `demo-activity-${++demoId.current}`,
        actorName: demoUser.name,
        action,
        entityName,
        createdAt: new Date().toISOString(),
      },
      ...current,
    ])
  }

  // Exécute une action, recharge les données si elle réussit, sinon affiche l'erreur.
  const run = async (operation, demoOperation) => {
    if (demo) return demoOperation()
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
    run(
      () =>
        api('/projects', {
          method: 'POST',
          body: JSON.stringify(project),
        }),
      () => {
        const created = {
          ...project,
          id: `demo-project-${++demoId.current}`,
          isOwner: true,
        }
        setProjects((current) => [...current, created])
        recordDemoActivity('a créé le projet', created.name)
        return created
      }
    )
  const updateProject = (id, changes) =>
    run(
      () =>
        api(`/projects/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(changes),
        }),
      () => {
        const project = projects.find((item) => item.id === id)
        if (!project) return null
        const updated = { ...project, ...changes }
        setProjects((current) => current.map((item) => (item.id === id ? updated : item)))
        recordDemoActivity('a modifié le projet', updated.name)
        return updated
      }
    )
  const deleteProject = (id) =>
    run(
      () => api(`/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
      () => {
        const project = projects.find((item) => item.id === id)
        if (!project) return null
        setProjects((current) => current.filter((item) => item.id !== id))
        setTasks((current) => current.filter((task) => task.projectId !== id))
        recordDemoActivity('a supprimé le projet', project.name)
        return true
      }
    )
  const createTask = (task) =>
    run(
      () =>
        api('/tasks', {
          method: 'POST',
          body: JSON.stringify(task),
        }),
      () => {
        const project = projects.find((item) => item.id === task.projectId)
        const created = {
          ...task,
          id: `demo-task-${++demoId.current}`,
          color: task.color || project?.color || 'purple',
        }
        setTasks((current) => [...current, created])
        recordDemoActivity('a ajouté une tâche à', project?.name || 'un projet')
        return created
      }
    )
  const updateTask = (id, changes) =>
    run(
      () =>
        api(`/tasks/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(changes),
        }),
      () => {
        const task = tasks.find((item) => item.id === id)
        if (!task) return null
        const updated = { ...task, ...changes }
        setTasks((current) => current.map((item) => (item.id === id ? updated : item)))
        recordDemoActivity('a mis à jour la tâche', updated.title)
        return updated
      }
    )
  const deleteTask = (id) =>
    run(
      () => api(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
      () => {
        const task = tasks.find((item) => item.id === id)
        if (!task) return null
        setTasks((current) => current.filter((item) => item.id !== id))
        recordDemoActivity('a supprimé la tâche', task.title)
        return true
      }
    )

  return {
    projects,
    tasks,
    activity,
    hasMoreActivity,
    loadMoreActivity,
    refreshWorkspace,
    clearWorkspace,
    startDemoWorkspace,
    createProject,
    updateProject,
    deleteProject,
    createTask,
    updateTask,
    deleteTask,
  }
}
