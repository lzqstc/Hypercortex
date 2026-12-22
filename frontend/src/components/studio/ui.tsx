/** 研究工作室的通用小组件与格式化工具。 */
import { Layers } from 'lucide-react'
import type { ReactNode } from 'react'

export const PanelHead = ({
  title,
  hint,
  actions,
}: {
  title: string
  hint?: string
  actions?: ReactNode
}) => (
  <div className="hc-studio__head">
    <div className="hc-studio__head-main">
      <h2>{title}</h2>
      {hint ? <p>{hint}</p> : null}
    </div>
    {actions ? <div className="hc-studio__head-actions">{actions}</div> : null}
  </div>
)

export const EmptyState = ({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) => (
  <div className="hc-studio__empty">
    <div className="hc-studio__empty-mark" aria-hidden="true">
      <Layers />
    </div>
    <strong>{title}</strong>
    {hint ? <p>{hint}</p> : null}
    {action}
  </div>
)

export const Tag = ({ children, tone = 'slate' }: { children: ReactNode; tone?: string }) => (
  <span className={`hc-studio__tag is-${tone}`}>{children}</span>
)

export const Meter = ({ value, max = 1, tone = 'indigo' }: { value: number; max?: number; tone?: string }) => {
  const ratio = Math.max(0, Math.min(1, max > 0 ? value / max : 0))
  return (
    <span className={`hc-studio__meter is-${tone}`} aria-hidden="true">
      <span style={{ width: `${Math.round(ratio * 100)}%` }} />
    </span>
  )
}

export const Spinner = ({ label }: { label?: string }) => (
  <span className="hc-studio__spinner" role="status">
    <span className="hc-studio__spinner-dot" />
    {label ? <span>{label}</span> : null}
  </span>
)
