import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { api } from './lib/api.js'
import { readSaved } from './lib/storage.js'
import { colorThemes } from './lib/colors.js'
import { useWorkspaceData } from './hooks/useWorkspaceData.js'
import { demoUser } from './data/demoWorkspace.js'
import { Sidebar } from './components/shared.jsx'
import { AuthPage } from './pages/AuthPage.jsx'
import { CalendarPage } from './pages/CalendarPage.jsx'
import { DashboardPage } from './pages/DashboardPage.jsx'
import { EmailPage } from './pages/EmailPage.jsx'
import { ProjectPage } from './pages/ProjectPage.jsx'
import { ProjectsPage } from './pages/ProjectsPage.jsx'
import { QuizPage } from './pages/QuizPage.jsx'
import { SettingsPage } from './pages/SettingsPage.jsx'
import { ShortcutsPage } from './pages/ShortcutsPage.jsx'
import { TasksPage } from './pages/TasksPage.jsx'
import { TeamPage } from './pages/TeamPage.jsx'
import './App.css'
import './kanban.css'
import './management.css'
import './quizzes.css'

function LoadingScreen() {
  return (
    <main className="auth-screen">
      <p>Chargement de votre espace…</p>
    </main>
  )
}

export default function App() {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const [isDemo, setIsDemo] = useState(false)
  const [theme, setTheme] = useState(() => {
    const savedTheme = readSaved('nexa-settings', {}).preferences?.theme
    return colorThemes.some((option) => option.value === savedTheme) ? savedTheme : 'violet'
  })
  const {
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
  } = useWorkspaceData({ demo: isDemo })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    let active = true
    api('/auth/me')
      .then(({ user: currentUser }) => {
        if (!active) return
        setUser(currentUser)
        return refreshWorkspace()
      })
      .catch(() => {
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
    }
  }, [refreshWorkspace])

  const signIn = async (credentials, mode) => {
    const result = await api(`/auth/${mode}`, { method: 'POST', body: JSON.stringify(credentials) })
    setUser(result.user)
    await refreshWorkspace()
  }

  const signOut = async () => {
    if (!isDemo) await api('/auth/logout', { method: 'POST' })
    setUser(null)
    setIsDemo(false)
    clearWorkspace()
  }

  if (!ready) return <LoadingScreen />
  if (!user)
    return (
      <AuthPage
        onSubmit={signIn}
        onDemo={() => {
          startDemoWorkspace()
          setIsDemo(true)
          setUser(demoUser)
        }}
      />
    )

  const settings = {
    language: 'fr',
    timezone: 'Europe/Paris',
    dateFormat: 'fr-FR',
    weekStart: 'monday',
    defaultPage: '/',
    ...readSaved('nexa-settings', {}).general,
  }

  return (
    <BrowserRouter>
      <div className="app-shell">
        <Sidebar
          user={user}
          isDemo={isDemo}
          onLogout={() => signOut().catch((error) => window.alert(error.message))}
        />
        <div className="main-area">
          {isDemo && (
            <aside className="demo-session-banner">
              <span>
                <strong>Mode démo</strong>
                <span>
                  {' '}
                  Espace fictif · les modifications aux projets et tâches ne sont pas enregistrées.
                </span>
              </span>
              <button type="button" className="text-link" onClick={() => signOut()}>
                Quitter la démo
              </button>
            </aside>
          )}
          <Routes>
            <Route
              path="/"
              element={
                settings.defaultPage === '/' ? (
                  <DashboardPage
                    projects={projects}
                    tasks={tasks}
                    activity={activity}
                    user={user}
                    isDemo={isDemo}
                    onCreateProject={createProject}
                    onDeleteProject={deleteProject}
                  />
                ) : (
                  <Navigate to={settings.defaultPage} replace />
                )
              }
            />
            <Route
              path="/projets"
              element={<ProjectsPage projects={projects} tasks={tasks} onCreate={createProject} />}
            />
            <Route
              path="/projets/:id"
              element={
                <ProjectPage
                  projects={projects}
                  tasks={tasks}
                  isDemo={isDemo}
                  onCreateTask={createTask}
                  onUpdateTask={updateTask}
                  onDeleteTask={deleteTask}
                  onUpdateProject={updateProject}
                  onDeleteProject={deleteProject}
                  onRefresh={refreshWorkspace}
                />
              }
            />
            <Route path="/taches" element={<TasksPage projects={projects} tasks={tasks} />} />
            <Route
              path="/activite"
              element={
                <DashboardPage
                  projects={projects}
                  tasks={tasks}
                  activity={activity}
                  showAllActivity
                />
              }
            />
            <Route path="/equipe" element={<TeamPage />} />
            <Route path="/quiz" element={<QuizPage user={user} demo={isDemo} />} />
            <Route
              path="/calendrier"
              element={<CalendarPage projects={projects} tasks={tasks} />}
            />
            <Route path="/email" element={<EmailPage />} />
            <Route path="/raccourcis" element={<ShortcutsPage />} />
            <Route
              path="/parametres"
              element={
                <SettingsPage
                  user={user}
                  demo={isDemo}
                  onThemeChange={setTheme}
                  onUserUpdated={setUser}
                  onAccountDeleted={() => setUser(null)}
                />
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
    </BrowserRouter>
  )
}
