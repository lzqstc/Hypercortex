import { createContext, useContext } from 'react'
import type { Project, Settings } from '@/services/api'

interface Space {
  projects: Project[]
  project: Project
  settings: Settings
  select: (project: Project, path?: string) => void
  create: () => void
  openModels: () => void
  settingsVersion: number
  refresh: () => Promise<void>
}
export const Context = createContext<Space | null>(null)
export function useSpace() {
  const value = useContext(Context)
  if (!value) throw new Error('请在工作区内使用 useSpace')
  return value
}
