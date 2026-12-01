// Données initiales et options partagées par les différents écrans.
export const statuses = ['À faire', 'En cours', 'En revue', 'Terminé']
export const developmentApps = [
  { name: 'GitHub', description: 'Code et dépôts', icon: 'GH', url: 'https://github.com', tone: 'dark' },
  { name: 'Figma', description: 'Design et maquettes', icon: 'F', url: 'https://www.figma.com', tone: 'pink' },
  { name: 'Linear', description: 'Suivi des tickets', icon: 'L', url: 'https://linear.app', tone: 'violet' },
  { name: 'Vercel', description: 'Déploiements', icon: 'V', url: 'https://vercel.com', tone: 'slate' },
]
export const navItems = [
  { to: '/', label: 'Vue d’ensemble', icon: 'grid', end: true }, { to: '/projets', label: 'Projets', icon: 'folder' },
  { to: '/taches', label: 'Tâches', icon: 'check-square' }, { to: '/equipe', label: 'Équipe', icon: 'users' },
  { to: '/calendrier', label: 'Calendrier', icon: 'calendar' },
  { to: '/raccourcis', label: 'Raccourcis', icon: 'external' },
  { to: '/activite', label: 'Historique', icon: 'history' },
]
// Petits composants communs : icônes, navigation, avatars et indicateurs.
