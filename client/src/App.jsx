import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { api } from './lib/api.js'
import { readSaved } from './lib/storage.js'
import { useWorkspaceData } from './hooks/useWorkspaceData.js'
import { Sidebar } from './components/shared.jsx'
import { ToastProvider } from './components/Toasts.jsx'
import { useToast } from './components/toastContext.js'
import { AuthPage } from './pages/AuthPage.jsx'
import { CalendarPage } from './pages/CalendarPage.jsx'
import { DashboardPage } from './pages/DashboardPage.jsx'
import { EmailPage } from './pages/EmailPage.jsx'
import { ProjectPage } from './pages/ProjectPage.jsx'
import { ProjectsPage } from './pages/ProjectsPage.jsx'
import { SettingsPage } from './pages/SettingsPage.jsx'
import { ShortcutsPage } from './pages/ShortcutsPage.jsx'
import { TasksPage } from './pages/TasksPage.jsx'
import { TeamPage } from './pages/TeamPage.jsx'
import './App.css'
import './kanban.css'
import './management.css'

// Écran affiché pendant la vérification de la session.
function LoadingScreen() {
  return (
    <main className="auth-screen">
      <p>Chargement de votre espace…</p>
    </main>
  )
}

// Composant principal : gère la connexion, charge les données et définit les pages (routes).
function AppContent() {
  const { notify } = useToast()
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const {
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
  } = useWorkspaceData({ notify })

  // Au démarrage : demande au serveur si l'utilisateur est déjà connecté, puis charge ses données.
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

  // Connexion ou inscription selon `mode`.
  const signIn = async (credentials, mode) => {
    const result = await api(`/auth/${mode}`, { method: 'POST', body: JSON.stringify(credentials) })
    setUser(result.user)
    await refreshWorkspace()
  }

  // Déconnexion : ferme la session et vide les données.
  const signOut = async () => {
    await api('/auth/logout', { method: 'POST' })
    setUser(null)
    clearWorkspace()
  }

  // Pas prêt → chargement ; pas connecté → page de connexion.
  if (!ready) return <LoadingScreen />
  if (!user) return <AuthPage onSubmit={signIn} />

  // Réglages enregistrés dans le navigateur (ex. page d'accueil par défaut).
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
        <Sidebar user={user} onLogout={() => signOut().catch((error) => notify(error.message))} />
        <div className="main-area">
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
                  hasMoreActivity={hasMoreActivity}
                  onLoadMoreActivity={loadMoreActivity}
                  showAllActivity
                />
              }
            />
            <Route path="/equipe" element={<TeamPage />} />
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

// Racine : fournit les notifications (toasts) à toute l'application.
export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  )
}
