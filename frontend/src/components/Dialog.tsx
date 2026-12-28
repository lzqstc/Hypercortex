import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { ChatSource } from '@/services/api'

export function Dialog({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'dialog-wide' : undefined}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === ref.current) close()
      }}
    >
      <div className="dialog-inner">
        <header className="line">
          <h2>{title}</h2>
          <button className="icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Evidence({ source, close }: { source: ChatSource; close: () => void }) {
  return (
    <Dialog title={source.title} close={close}>
      <p className="muted">
        {[source.section, source.page ? '第 ' + source.page + ' 页' : ''].filter(Boolean).join(' · ')}
      </p>
      <article className="evidence">{source.content || source.snippet || '暂无可显示的原文'}</article>
      {source.sourceUrl && /^https?:\/\//i.test(source.sourceUrl) ? (
        <a className="btn" href={source.sourceUrl} target="_blank" rel="noreferrer">
          访问原网页
        </a>
      ) : (
        source.documentId && (
          <a className="btn" href={'/api/documents/' + source.documentId + '/file'} download>
            下载原件
          </a>
        )
      )}
    </Dialog>
  )
}
