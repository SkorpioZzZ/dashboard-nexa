import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from './Toasts.jsx'
import { useToast } from './toastContext.js'

function Trigger() {
  const { notify } = useToast()
  return <button onClick={() => notify('Une erreur est survenue')}>Déclencher</button>
}

describe('toasts', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('shows an error toast that can be closed', () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Déclencher' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Une erreur est survenue')

    fireEvent.click(screen.getByRole('button', { name: 'Fermer la notification' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('dismisses itself after a few seconds', () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Déclencher' }))
    act(() => vi.advanceTimersByTime(6100))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('falls back to window.alert without a provider', () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    render(<Trigger />)
    fireEvent.click(screen.getByRole('button', { name: 'Déclencher' }))
    expect(alert).toHaveBeenCalledWith('Une erreur est survenue')
  })
})
