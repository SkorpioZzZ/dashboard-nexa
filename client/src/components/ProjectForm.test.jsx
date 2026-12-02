import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ProjectForm } from './ProjectForm.jsx'

afterEach(cleanup)

it('creates a project with its selected color', async () => {
  const onCreate = vi.fn().mockResolvedValue({ id: 'project-1' })
  render(<ProjectForm onCreate={onCreate} />)

  fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Projet Lagune' } })
  fireEvent.change(screen.getByLabelText('Couleur du projet'), { target: { value: 'teal' } })
  fireEvent.click(screen.getByRole('button', { name: 'Créer le projet' }))

  await waitFor(() => {
    expect(onCreate).toHaveBeenCalledWith({
      name: 'Projet Lagune',
      client: '',
      due: null,
      color: 'teal',
    })
  })
})
