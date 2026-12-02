import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api.js'
import { QuizPage } from './QuizPage.jsx'

vi.mock('../lib/api.js', () => ({
  api: vi.fn(),
}))

const questions = Array.from({ length: 5 }, (_, index) => ({
  id: `culture-${index + 1}`,
  prompt: `Question ${index + 1} ?`,
  choices: ['Choix A', 'Choix B', 'Choix C', 'Choix D'],
}))

function queuePageLoad(entries = []) {
  api
    .mockResolvedValueOnce({
      categories: [
        {
          id: 'culture',
          name: 'Culture générale',
          description: 'Un quiz de culture générale.',
          icon: '🌍',
          questionCount: 5,
        },
      ],
    })
    .mockResolvedValueOnce({ weekStart: '2026-11-02T00:00:00.000Z', entries })
}

describe('QuizPage', () => {
  beforeEach(() => {
    api.mockReset()
    queuePageLoad()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('starts a category, records answers and shows the updated weekly rank', async () => {
    render(<QuizPage />)
    api.mockResolvedValueOnce({ id: 'attempt-1', timeLimitSeconds: 180, questions })
    fireEvent.click(await screen.findByRole('button', { name: /Jouer/ }))

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/quizzes/attempts', {
        method: 'POST',
        body: JSON.stringify({ categoryId: 'culture' }),
      })
    )
    await screen.findByText('Question 1 ?')

    for (let index = 0; index < questions.length; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: /Choix A/ }))
      if (index < questions.length - 1) {
        fireEvent.click(screen.getByRole('button', { name: /Question suivante/ }))
        await screen.findByText(`Question ${index + 2} ?`)
      }
    }

    api.mockResolvedValueOnce({
      score: 500,
      correctCount: 5,
      totalQuestions: 5,
      elapsedMs: 42_000,
    })
    api.mockResolvedValueOnce({
      weekStart: '2026-11-02T00:00:00.000Z',
      entries: [
        {
          rank: 1,
          isCurrentUser: true,
          name: 'Ada Lovelace',
          score: 500,
          correctCount: 5,
          totalQuestions: 5,
          elapsedMs: 42_000,
        },
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Terminer le quiz' }))

    expect(await screen.findByRole('heading', { name: '500 points' })).toBeInTheDocument()
    expect(screen.getByText('Votre meilleur rang cette semaine : 1er')).toBeInTheDocument()
    expect(screen.getByText('Vous')).toBeInTheDocument()
  })

  it('lets visitors play a local quiz without calling the API or saving a leaderboard score', async () => {
    render(<QuizPage demo />)

    fireEvent.click(await screen.findByRole('button', { name: /Jouer/ }))
    const answers = ['B. Ottawa', 'B. Six', 'C. Mars', 'D. Pacifique', 'C. Dioxyde de carbone']

    for (const [index, answer] of answers.entries()) {
      fireEvent.click(screen.getByRole('button', { name: answer }))
      if (index < answers.length - 1) {
        fireEvent.click(screen.getByRole('button', { name: /Question suivante/ }))
      }
    }

    fireEvent.click(screen.getByRole('button', { name: 'Terminer le quiz' }))

    expect(await screen.findByRole('heading', { name: '500 points' })).toBeInTheDocument()
    expect(screen.getByText('Score d’essai, non enregistré au classement.')).toBeInTheDocument()
    expect(api).not.toHaveBeenCalled()
  })
})
