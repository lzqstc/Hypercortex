import { createContext, useContext } from 'react'
export type Tone = 'info' | 'success' | 'error'

export interface TrackOptions {
  loading?: string
  success?: string
  error?: string
}

interface FeedbackContextValue {
  notify: (message: string, tone?: Tone) => void
  track: <T>(task: () => Promise<T>, options?: TrackOptions) => Promise<T | null>
}

export const FeedbackContext = createContext<FeedbackContextValue | null>(null)

export const useFeedback = () => {
  const context = useContext(FeedbackContext)
  if (!context) {
    throw new Error('useFeedback 必须在 FeedbackProvider 中使用')
  }
  return context
}
