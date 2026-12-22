import { useCallback, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { FeedbackContext, type Tone, type TrackOptions } from './useFeedback'

interface ToastItem {
  id: number
  message: string
  tone: Tone
  modal: Element | null
}

export const FeedbackProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [pending, setPending] = useState(0)
  const nextId = useRef(0)

  const notify = useCallback((message: string, tone: Tone = 'info') => {
    const id = ++nextId.current
    const modal = tone === 'error' ? Array.from(document.querySelectorAll('dialog[open]')).at(-1) || null : null
    setToasts((current) => [...current.slice(-3), { id, message, tone, modal }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, 2800)
  }, [])

  const track = useCallback(
    async <T,>(task: () => Promise<T>, options?: TrackOptions): Promise<T | null> => {
      setPending((value) => value + 1)
      if (options?.loading) notify(options.loading, 'info')
      try {
        const result = await task()
        if (options?.success) notify(options.success, 'success')
        return result
      } catch (error) {
        const message = error instanceof Error ? error.message : '操作失败'
        notify(options?.error || message, 'error')
        return null
      } finally {
        setPending((value) => Math.max(0, value - 1))
      }
    },
    [notify],
  )

  const value = useMemo(() => ({ notify, track }), [notify, track])

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {pending > 0 && <div className="hc-progress-bar" />}
      <div className="hc-toast-viewport" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => {
          const item = (
            <div key={toast.id} className={`hc-toast hc-toast--${toast.tone}`} role="status">
              <span className="hc-toast__dot" />
              <span>{toast.message}</span>
            </div>
          )
          return toast.modal?.isConnected
            ? createPortal(<div className="hc-toast-viewport">{item}</div>, toast.modal, toast.id)
            : item
        })}
      </div>
    </FeedbackContext.Provider>
  )
}
