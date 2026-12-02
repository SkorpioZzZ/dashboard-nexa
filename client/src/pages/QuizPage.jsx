import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { Header } from '../components/shared.jsx'
import { demoQuizCategory } from '../data/demoQuiz.js'

function formatTime(milliseconds) {
  const seconds = Math.floor(milliseconds / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function rankLabel(rank) {
  return `${rank}${rank === 1 ? 'er' : 'e'}`
}

export function QuizPage({ demo = false }) {
  const [categories, setCategories] = useState(() =>
    demo
      ? [
          {
            id: demoQuizCategory.id,
            name: demoQuizCategory.name,
            description: demoQuizCategory.description,
            icon: demoQuizCategory.icon,
            questionCount: demoQuizCategory.questions.length,
          },
        ]
      : []
  )
  const [leaderboard, setLeaderboard] = useState(null)
  const [activeAttempt, setActiveAttempt] = useState(null)
  const [questionIndex, setQuestionIndex] = useState(0)
  const [answers, setAnswers] = useState({})
  const [remainingSeconds, setRemainingSeconds] = useState(180)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(!demo)
  const [submitting, setSubmitting] = useState(false)
  const [refreshingLeaderboard, setRefreshingLeaderboard] = useState(false)
  const [error, setError] = useState('')
  const submissionLock = useRef(false)
  const submitRef = useRef(null)
  const demoAnswerKey = useRef({})

  const refreshLeaderboard = useCallback(async () => {
    setRefreshingLeaderboard(true)
    try {
      setLeaderboard(await api('/quizzes/leaderboard'))
    } catch (refreshError) {
      setError(refreshError.message)
    } finally {
      setRefreshingLeaderboard(false)
    }
  }, [])

  useEffect(() => {
    if (demo) return undefined
    let active = true
    Promise.all([api('/quizzes'), api('/quizzes/leaderboard')])
      .then(([quizData, leaderboardData]) => {
        if (!active) return
        setCategories(quizData.categories)
        setLeaderboard(leaderboardData)
      })
      .catch((loadError) => {
        if (active) setError(loadError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [demo])

  const submitQuiz = useCallback(async () => {
    if (!activeAttempt || submissionLock.current) return
    submissionLock.current = true
    setSubmitting(true)
    setError('')
    if (demo) {
      const correctCount = activeAttempt.questions.reduce(
        (count, question) =>
          count + Number(answers[question.id] === demoAnswerKey.current[question.id]),
        0
      )
      setResult({
        score: correctCount * 100,
        correctCount,
        totalQuestions: activeAttempt.questions.length,
        elapsedMs: Math.max(1000, (180 - remainingSeconds) * 1000),
      })
      setActiveAttempt(null)
      setSubmitting(false)
      return
    }
    try {
      const submitted = await api(`/quizzes/attempts/${activeAttempt.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answers: Object.entries(answers).map(([questionId, selectedIndex]) => ({
            questionId,
            selectedIndex,
          })),
        }),
      })
      setResult(submitted)
      setActiveAttempt(null)
      await refreshLeaderboard()
    } catch (submitError) {
      submissionLock.current = false
      setError(submitError.message)
    } finally {
      setSubmitting(false)
    }
  }, [activeAttempt, answers, demo, refreshLeaderboard, remainingSeconds])

  useEffect(() => {
    submitRef.current = submitQuiz
  }, [submitQuiz])

  useEffect(() => {
    if (!activeAttempt || result) return undefined

    const timer = window.setInterval(() => {
      setRemainingSeconds((remaining) => {
        if (remaining <= 1) {
          window.clearInterval(timer)
          window.setTimeout(() => submitRef.current?.(), 0)
          return 0
        }
        return remaining - 1
      })
    }, 1000)

    return () => window.clearInterval(timer)
  }, [activeAttempt, result])

  async function startQuiz(categoryId) {
    setLoading(true)
    setError('')
    if (demo) {
      const questions = demoQuizCategory.questions.map(({ id, prompt, choices, answer }) => {
        demoAnswerKey.current[id] = answer
        return { id, prompt, choices }
      })
      setActiveAttempt({ id: 'demo-attempt', timeLimitSeconds: 180, questions })
      setQuestionIndex(0)
      setAnswers({})
      setRemainingSeconds(180)
      setResult(null)
      submissionLock.current = false
      setLoading(false)
      return
    }
    try {
      const attempt = await api('/quizzes/attempts', {
        method: 'POST',
        body: JSON.stringify({ categoryId }),
      })
      setActiveAttempt(attempt)
      setQuestionIndex(0)
      setAnswers({})
      setRemainingSeconds(attempt.timeLimitSeconds)
      setResult(null)
      submissionLock.current = false
    } catch (startError) {
      setError(startError.message)
    } finally {
      setLoading(false)
    }
  }

  async function retryLoadData() {
    setLoading(true)
    setError('')
    try {
      const [quizData, leaderboardData] = await Promise.all([
        api('/quizzes'),
        api('/quizzes/leaderboard'),
      ])
      setCategories(quizData.categories)
      setLeaderboard(leaderboardData)
    } catch (loadError) {
      setError(loadError.message)
    } finally {
      setLoading(false)
    }
  }

  function resetQuiz() {
    setResult(null)
    setError('')
    submissionLock.current = false
  }

  const currentQuestion = activeAttempt?.questions[questionIndex]
  const currentEntry = leaderboard?.entries.find((entry) => entry.isCurrentUser)

  return (
    <>
      <Header eyebrow="JEU DE PAUSE" title="Quiz Nexa" />
      <main className="page-content quiz-page">
        <section className="quiz-welcome">
          <div className="quiz-welcome-copy">
            <span className="quiz-welcome-icon" aria-hidden="true">
              ✦
            </span>
            <div>
              <p className="quiz-eyebrow">Une pause qui fait du bien</p>
              <h2>À vous de jouer !</h2>
              <p>
                {demo
                  ? 'Testez une partie rapide : votre score restera uniquement dans cette démo.'
                  : 'Choisissez un quiz, relevez le défi et grimpez dans le classement de la semaine.'}
              </p>
            </div>
          </div>
          <div className="quiz-facts" aria-label="Règles du quiz">
            <span>
              <strong>5</strong> questions
            </span>
            <span>
              <strong>3</strong> minutes
            </span>
            <span>
              <strong>100</strong> points par bonne réponse
            </span>
          </div>
        </section>

        {error && (
          <div className="quiz-error" role="alert">
            <span>{error}</span>
            {!activeAttempt && !result && (
              <button className="text-link" onClick={retryLoadData}>
                Réessayer
              </button>
            )}
          </div>
        )}

        <div className="quiz-layout">
          <section className="quiz-main">
            {loading && !activeAttempt && !result ? (
              <div className="panel quiz-loading" role="status">
                Chargement des quiz…
              </div>
            ) : result ? (
              <section className="panel quiz-result">
                <span className="quiz-result-icon" aria-hidden="true">
                  {result.correctCount === result.totalQuestions ? '🏆' : '🎉'}
                </span>
                <p className="quiz-eyebrow">Partie terminée</p>
                <h2>{result.score} points</h2>
                <p>
                  {result.correctCount} bonne{result.correctCount > 1 ? 's' : ''} réponse
                  {result.correctCount > 1 ? 's' : ''} sur {result.totalQuestions}
                  {' · '}
                  {formatTime(result.elapsedMs)}
                </p>
                <p className="quiz-result-rank">
                  {demo
                    ? 'Score d’essai, non enregistré au classement.'
                    : currentEntry
                      ? `Votre meilleur rang cette semaine : ${rankLabel(currentEntry.rank)}`
                      : 'Votre score est enregistré dans le classement de la semaine.'}
                </p>
                <button className="primary-button" onClick={resetQuiz}>
                  Choisir un autre quiz
                </button>
              </section>
            ) : activeAttempt && currentQuestion ? (
              <section className="panel quiz-game">
                <div className="quiz-game-top">
                  <div>
                    <span className="quiz-eyebrow">
                      QUESTION {questionIndex + 1} / {activeAttempt.questions.length}
                    </span>
                    <div
                      className="quiz-progress"
                      role="progressbar"
                      aria-valuenow={questionIndex + 1}
                      aria-valuemin="1"
                      aria-valuemax={activeAttempt.questions.length}
                    >
                      <span
                        style={{
                          width: `${((questionIndex + 1) / activeAttempt.questions.length) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                  <span
                    className={`quiz-timer${remainingSeconds <= 30 ? ' urgent' : ''}`}
                    aria-label={`Temps restant : ${remainingSeconds} secondes`}
                  >
                    ◷ {Math.floor(remainingSeconds / 60)}:
                    {String(remainingSeconds % 60).padStart(2, '0')}
                  </span>
                </div>
                <h2>{currentQuestion.prompt}</h2>
                <div className="quiz-choices">
                  {currentQuestion.choices.map((choice, index) => (
                    <button
                      key={choice}
                      className={`quiz-choice${answers[currentQuestion.id] === index ? ' selected' : ''}`}
                      aria-label={`${String.fromCharCode(65 + index)}. ${choice}`}
                      aria-pressed={answers[currentQuestion.id] === index}
                      onClick={() =>
                        setAnswers((previous) => ({ ...previous, [currentQuestion.id]: index }))
                      }
                    >
                      <span className="quiz-choice-letter">{String.fromCharCode(65 + index)}</span>
                      <span>{choice}</span>
                    </button>
                  ))}
                </div>
                <div className="quiz-game-actions">
                  <span>
                    {Object.keys(answers).length} / {activeAttempt.questions.length} réponses
                  </span>
                  {questionIndex < activeAttempt.questions.length - 1 ? (
                    <button
                      className="primary-button"
                      onClick={() => setQuestionIndex((index) => index + 1)}
                    >
                      Question suivante <span aria-hidden="true">→</span>
                    </button>
                  ) : (
                    <button className="primary-button" disabled={submitting} onClick={submitQuiz}>
                      {submitting ? 'Correction…' : 'Terminer le quiz'}
                    </button>
                  )}
                </div>
              </section>
            ) : (
              <section className="quiz-category-section">
                <div className="quiz-section-heading">
                  <div>
                    <p className="quiz-eyebrow">À VOUS DE CHOISIR</p>
                    <h2>Quel sera votre défi ?</h2>
                  </div>
                  <span>Les questions changent à chaque partie</span>
                </div>
                <div className="quiz-categories">
                  {categories.map((category) => (
                    <article className="panel quiz-category" key={category.id}>
                      <span className="quiz-category-icon" aria-hidden="true">
                        {category.icon}
                      </span>
                      <h3>{category.name}</h3>
                      <p>{category.description}</p>
                      <div className="quiz-category-meta">
                        <span>{category.questionCount} questions · 3 min</span>
                        <button
                          className="quiz-play-button"
                          disabled={loading}
                          onClick={() => startQuiz(category.id)}
                        >
                          Jouer <span aria-hidden="true">→</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </section>

          {demo ? (
            <aside className="panel quiz-leaderboard demo-quiz-note">
              <p className="quiz-eyebrow">MODE DÉCOUVERTE</p>
              <h2>Une partie, sans compte</h2>
              <p>
                Répondez à 5 questions chronométrées. Chaque bonne réponse rapporte 100 points.
                Votre score d’essai n’est pas envoyé au classement.
              </p>
            </aside>
          ) : (
            <aside className="panel quiz-leaderboard">
              <div className="quiz-leaderboard-heading">
                <div>
                  <p className="quiz-eyebrow">CLASSEMENT HEBDOMADAIRE</p>
                  <h2>Les meilleurs joueurs</h2>
                </div>
                <button
                  className="quiz-refresh-button"
                  aria-label="Actualiser le classement"
                  disabled={refreshingLeaderboard}
                  onClick={refreshLeaderboard}
                  title="Actualiser le classement"
                >
                  {refreshingLeaderboard ? '…' : '↻'}
                </button>
              </div>
              {currentEntry && (
                <div className="quiz-my-rank">
                  <span>Votre meilleur rang</span>
                  <strong>{rankLabel(currentEntry.rank)}</strong>
                  <small>{currentEntry.score} pts</small>
                </div>
              )}
              {leaderboard?.entries.length ? (
                <ol className="quiz-rank-list">
                  {leaderboard.entries.map((entry) => (
                    <li className={entry.isCurrentUser ? 'current-user' : ''} key={entry.rank}>
                      <span className={`quiz-rank-number rank-${entry.rank}`}>{entry.rank}</span>
                      <span className="quiz-rank-name">
                        {entry.isCurrentUser ? 'Vous' : entry.name}
                      </span>
                      <span className="quiz-rank-score">
                        {entry.score}
                        <small> pts</small>
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="quiz-leaderboard-empty">
                  <span aria-hidden="true">✨</span>
                  <p>Le classement est encore vide.</p>
                  <small>Soyez la première personne à jouer cette semaine !</small>
                </div>
              )}
              <p className="quiz-leaderboard-note">
                Votre meilleur score de la semaine compte. En cas d’égalité, le temps le plus rapide
                passe devant.
              </p>
            </aside>
          )}
        </div>
      </main>
    </>
  )
}
