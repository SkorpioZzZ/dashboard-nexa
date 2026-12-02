import { useCallback, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { demoActivity, demoProjects, demoTasks, demoUser } from '../data/demoWorkspace.js'

export function useWorkspaceData({ demo = false } = {}) {
  const [projects, setProjects] = useState([])
  const [tasks, setTasks] = useState([])
  const [activity, setActivity] = useState([])
  const demoId = useRef(0)

  const refreshWorkspace = useCallback(async () => {
    const [nextProjects, nextTasks, nextActivity] = await Promise.all([
      api('/projects'),
      api('/tasks'),
      api('/activity'),
    ])
    setProjects(nextProjects)
    setTasks(nextTasks)
    setActivity(nextActivity)
  }, [])

  const clearWorkspace = () => {
    setProjects([])
    setTasks([])
    setActivity([])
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

  const run = async (operation, demoOperation) => {
    if (demo) return demoOperation()
    try {
      const result = await operation()
      await refreshWorkspace()
      return result ?? true
    } catch (error) {
      window.alert(error.message)
      return null
    }
  }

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
