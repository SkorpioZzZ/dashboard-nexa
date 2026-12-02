import { useState } from 'react'
import { Header } from '../components/shared.jsx'
import { getProjectColor } from '../lib/colors.js'

// Page « Calendrier » : grille du mois avec les échéances des tâches et des projets.
export function CalendarPage({ projects, tasks }) {
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  )
  const year = month.getFullYear()
  const index = month.getMonth()
  // `offset` = cases vides avant le 1er (semaine commençant le lundi) ; `days` = nombre de jours du mois.
  const offset = (new Date(year, index, 1).getDay() + 6) % 7
  const days = new Date(year, index + 1, 0).getDate()
  const projectColors = new Map(projects.map((project) => [project.id, project.color]))
  // Toutes les échéances à placer dans le calendrier.
  const events = [
    ...tasks.map((task) => ({
      due: task.due,
      title: task.title,
      color: getProjectColor(projectColors.get(task.projectId)),
    })),
    ...projects.map((project) => ({
      due: project.due,
      title: project.name,
      color: getProjectColor(project.color),
    })),
  ]
  return (
    <>
      <Header eyebrow="ESPACE DE TRAVAIL" title="Calendrier" />
      <main className="page-content">
        <section className="panel calendar-panel">
          <div className="calendar-heading">
            <button
              className="secondary-button"
              onClick={() => setMonth(new Date(year, index - 1, 1))}
            >
              ←
            </button>
            <h2>
              {new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(month)}
            </h2>
            <button
              className="secondary-button"
              onClick={() => setMonth(new Date(year, index + 1, 1))}
            >
              →
            </button>
          </div>
          <div className="calendar-grid">
            {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((day) => (
              <div className="calendar-weekday" key={day}>
                {day}
              </div>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <div className="calendar-day blank" key={`blank-${i}`} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const date = `${year}-${String(index + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`
              return (
                <div className="calendar-day" key={date}>
                  <span>{i + 1}</span>
                  {events
                    .filter((event) => event.due === date)
                    .map((event, eventIndex) => (
                      <div
                        className={`calendar-event task calendar-event-${event.color}`}
                        title={event.title}
                        key={`${date}-${eventIndex}`}
                      >
                        {event.title}
                      </div>
                    ))}
                </div>
              )
            })}
          </div>
        </section>
      </main>
    </>
  )
}
