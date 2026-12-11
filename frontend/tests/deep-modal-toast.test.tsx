import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { useState } from 'react'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ConfirmModal from '../src/components/ConfirmModal'
import { ToastProvider } from '../src/components/Toast'
import { useToast } from '../src/hooks/useToast'

describe('ConfirmModal (deep)', () => {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()

  beforeEach(() => {
    vi.resetAllMocks()
  })

  function renderModal(props: { confirmDisabled?: boolean } = {}) {
    return render(
      <ConfirmModal
        open
        title="Delete event"
        confirmLabel="Delete event"
        cancelLabel="Keep event"
        confirmDisabled={props.confirmDisabled}
        onConfirm={onConfirm}
        onCancel={onCancel}
      >
        <p>Are you sure?</p>
      </ConfirmModal>,
    )
  }

  it('renders nothing when closed', () => {
    render(
      <ConfirmModal
        open={false}
        title="Delete event"
        onConfirm={onConfirm}
        onCancel={onCancel}
      >
        <p>Are you sure?</p>
      </ConfirmModal>,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Escape closes the modal via onCancel', async () => {
    const user = userEvent.setup()
    renderModal()
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('clicking the backdrop closes the modal; clicking inside does not', async () => {
    const user = userEvent.setup()
    renderModal()
    const dialog = screen.getByRole('dialog', { name: /delete event/i })
    await user.click(within(dialog).getByText('Are you sure?'))
    expect(onCancel).not.toHaveBeenCalled()
    // The backdrop is the dialog's parent overlay.
    fireEvent.click(dialog.parentElement as HTMLElement)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('focus starts on the confirm button when the modal opens', async () => {
    renderModal()
    expect(
      screen.getByRole('button', { name: /^delete event$/i }),
    ).toHaveFocus()
  })

  it('returns focus to the opener after the modal closes', async () => {
    const user = userEvent.setup()
    function ModalHarness() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open confirmation
          </button>
          <ConfirmModal
            open={open}
            title="Delete event"
            onConfirm={() => setOpen(false)}
            onCancel={() => setOpen(false)}
          >
            <p>Are you sure?</p>
          </ConfirmModal>
        </>
      )
    }

    render(<ModalHarness />)
    const opener = screen.getByRole('button', { name: 'Open confirmation' })
    await user.click(opener)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('uses the modal transition and keeps the surface mounted through close', async () => {
    const user = userEvent.setup()
    function ModalHarness() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open confirmation
          </button>
          <ConfirmModal
            open={open}
            title="Delete event"
            onConfirm={() => setOpen(false)}
            onCancel={() => setOpen(false)}
          >
            <p>Are you sure?</p>
          </ConfirmModal>
        </>
      )
    }

    render(<ModalHarness />)
    await user.click(screen.getByRole('button', { name: 'Open confirmation' }))
    const dialog = await screen.findByTestId('confirm-modal')
    await waitFor(() => expect(dialog).toHaveClass('t-modal', 'is-open'))

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(dialog).toHaveClass('is-closing')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByTestId('confirm-modal')).not.toBeInTheDocument(),
    )
  })

  it('Tab from the last focusable element wraps to the first (focus trap)', async () => {
    const user = userEvent.setup()
    renderModal()
    const confirm = screen.getByRole('button', { name: /^delete event$/i })
    const cancel = screen.getByRole('button', { name: /keep event/i })
    // Focus starts on confirm (last); Tab wraps to cancel (first).
    expect(confirm).toHaveFocus()
    await user.tab()
    expect(cancel).toHaveFocus()
    await user.tab()
    expect(confirm).toHaveFocus()
  })

  it('Shift+Tab from the first element wraps to the last', async () => {
    const user = userEvent.setup()
    renderModal()
    const confirm = screen.getByRole('button', { name: /^delete event$/i })
    const cancel = screen.getByRole('button', { name: /keep event/i })
    cancel.focus()
    expect(cancel).toHaveFocus()
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(confirm).toHaveFocus()
  })

  it('a disabled confirm button cannot be activated', async () => {
    const user = userEvent.setup()
    renderModal({ confirmDisabled: true })
    const confirm = screen.getByRole('button', { name: /^delete event$/i })
    expect(confirm).toBeDisabled()
    expect(confirm).toHaveAttribute('aria-disabled', 'true')
    await user.click(confirm)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('has dialog semantics: role dialog and aria-modal', () => {
    renderModal()
    const dialog = screen.getByRole('dialog', { name: /delete event/i })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
  })

  it('focuses the safe action first for a destructive confirmation', () => {
    render(
      <ConfirmModal
        open
        destructive
        title="Delete event"
        confirmLabel="Delete event"
        cancelLabel="Keep event"
        onConfirm={onConfirm}
        onCancel={onCancel}
      >
        <p>Are you sure?</p>
      </ConfirmModal>,
    )
    expect(screen.getByRole('button', { name: /keep event/i })).toHaveFocus()
    expect(
      screen.getByRole('button', { name: /^delete event$/i }),
    ).not.toHaveFocus()
  })
})

describe('Toast (deep)', () => {
  function ShowToastButton({
    message,
    kind,
  }: {
    message: string
    kind?: 'success' | 'error'
  }) {
    const { showToast } = useToast()
    return (
      <button type="button" onClick={() => showToast(message, kind)}>
        Show toast
      </button>
    )
  }

  function renderToasts() {
    return render(
      <ToastProvider>
        <ShowToastButton message="Booked 2 tickets for Rock Night Live" />
      </ToastProvider>,
    )
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('auto-dismisses after 5 seconds, then exits over the close transition', async () => {
    renderToasts()
    fireEvent.click(screen.getByRole('button', { name: /show toast/i }))
    expect(
      screen.getByText('Booked 2 tickets for Rock Night Live'),
    ).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(4999)
    })
    expect(
      screen.getByText('Booked 2 tickets for Rock Night Live'),
    ).toBeInTheDocument()
    // Dismissal starts at 5s; at 5s+1ms it is exiting, still mounted.
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(
      screen.getByText('Booked 2 tickets for Rock Night Live'),
    ).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(
      screen.queryByText('Booked 2 tickets for Rock Night Live'),
    ).not.toBeInTheDocument()
  })

  it('stacks multiple toasts instead of replacing the first', async () => {
    render(
      <ToastProvider>
        <ShowToastButton message="First toast" />
        <ShowToastButton message="Second toast" />
      </ToastProvider>,
    )
    const buttons = screen.getAllByRole('button', { name: /show toast/i })
    fireEvent.click(buttons[0])
    fireEvent.click(buttons[1])
    expect(screen.getByText('First toast')).toBeInTheDocument()
    expect(screen.getByText('Second toast')).toBeInTheDocument()
  })

  it('the toast region itself is not a live region (toasts announce individually)', () => {
    renderToasts()
    expect(screen.getByTestId('toast-region')).not.toHaveAttribute('aria-live')
  })

  it('error toasts use role="alert"; success toasts use role="status"', () => {
    render(
      <ToastProvider>
        <ShowToastButton message="Booking failed" kind="error" />
        <ShowToastButton message="Booking saved" kind="success" />
      </ToastProvider>,
    )
    const buttons = screen.getAllByRole('button', { name: /show toast/i })
    fireEvent.click(buttons[0])
    fireEvent.click(buttons[1])
    expect(screen.getByText('Booking failed').closest('div')).toHaveAttribute(
      'role',
      'alert',
    )
    expect(screen.getByText('Booking saved').closest('div')).toHaveAttribute(
      'role',
      'status',
    )
  })

  it('rises in with the toast transition and can be dismissed manually', () => {
    renderToasts()
    fireEvent.click(screen.getByRole('button', { name: /show toast/i }))
    const toast = screen
      .getByText('Booked 2 tickets for Rock Night Live')
      .closest('div')
    expect(toast).toHaveClass('t-toast')
    act(() => {
      vi.advanceTimersByTime(50)
    })
    expect(toast).toHaveClass('is-open')

    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }))
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(
      screen.queryByText('Booked 2 tickets for Rock Night Live'),
    ).not.toBeInTheDocument()
  })

  it('error toasts stay on screen longer than success toasts', () => {
    render(
      <ToastProvider>
        <ShowToastButton message="Booking failed" kind="error" />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: /show toast/i }))
    expect(screen.getByText('Booking failed')).toBeInTheDocument()
    // Past the 5s success lifetime plus its exit transition.
    act(() => {
      vi.advanceTimersByTime(5300)
    })
    expect(screen.getByText('Booking failed')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.queryByText('Booking failed')).not.toBeInTheDocument()
  })
})
