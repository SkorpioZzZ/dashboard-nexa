import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SettingsPage } from './SettingsPage.jsx'

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.clearAllMocks()
})

it('applies and saves the selected color theme', () => {
  const onThemeChange = vi.fn()
  render(
    <SettingsPage
      user={{ name: 'Ada Lovelace', firstName: 'Ada', lastName: 'Lovelace', username: 'ada' }}
      onThemeChange={onThemeChange}
      onUserUpdated={vi.fn()}
      onAccountDeleted={vi.fn()}
    />
  )

  fireEvent.click(screen.getByRole('radio', { name: /Coucher de soleil/ }))

  expect(onThemeChange).toHaveBeenCalledWith('sunset')
  expect(JSON.parse(localStorage.getItem('nexa-settings')).preferences.theme).toBe('sunset')
  expect(screen.getByRole('status')).toHaveTextContent('Thème appliqué.')

  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

  expect(screen.getByRole('status')).toHaveTextContent('Préférences enregistrées.')
  expect(JSON.parse(localStorage.getItem('nexa-settings')).general.timezone).toBe('Europe/Paris')
})
