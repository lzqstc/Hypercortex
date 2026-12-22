import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  BookOpen,
  Clock3,
  FileText,
  MessageSquarePlus,
  Paperclip,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { api, type ChatAnswer, type ChatSource } from '@/services/api'
import { useFeedback } from '@/components/useFeedback'
import { Evidence } from '@/components/Dialog'
import { useSpace } from '@/components/useSpace'
import Markdown from '@/components/studio/Markdown'
import { formatTime } from '@/components/studio/format'

export default function Chat() {
  const { project, settings } = useSpace()
  const { track } = useFeedback()
  const [history, setHistory] = useState<ChatAnswer[]>([])
  const [thread, setThread] = useState('')
  const [filter, setFilter] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [question, setQuestion] = useState('')
  const [pending, setPending] = useState('')
  const [source, setSource] = useState<ChatSource>()
  const [showSources, setCitations] = useState<boolean>()
  const [expandSearch, setDeep] = useState<boolean>()
  const citations = showSources ?? settings.citations
  const deep = expandSearch ?? settings.deepSearch
  const bottom = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let current = true
    void track(() => api.history(project.id)).then((data) => {
      if (current && data)
        setHistory((prev) => [...prev, ...data.items.filter((item) => !prev.some((old) => old.id === item.id))])
    })
    return () => {
      current = false
    }
  }, [project.id, track])
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [thread, pending, history])
  const turns = history.filter((item) => item.threadId === thread).reverse()
  const threads = new Map(history.map((item) => [item.threadId, item]))
  const choose = (id: string) => {
    setThread(id)
    setDrawer(false)
    setQuestion('')
  }
  async function send() {
    const value = question.trim()
    if (!value || pending) return
    setQuestion('')
    setPending(value)
    const result = await track(() =>
      api.chat.ask(value, {
        projectId: project.id,
        threadId: thread || undefined,
        topK: deep ? 12 : 6,
        citations,
        history: turns.slice(-6).flatMap((turn) => [
          { role: 'user' as const, content: turn.question },
          { role: 'assistant' as const, content: turn.answer.slice(0, 8000) },
        ]),
      }),
    )
    setPending('')
    if (!result) return setQuestion(value)
    setHistory((prev) => [result.item, ...prev])
    setThread(result.item.threadId)
  }
  return (
    <div className="qa">
      <aside className={'threads' + (drawer ? ' show' : '')}>
        <div className="line">
          <h3>历史会话</h3>
          <button className="icon mobile" aria-label="关闭会话列表" onClick={() => setDrawer(false)}>
            <X />
          </button>
        </div>
        <input
          type="search"
          aria-label="搜索会话"
          placeholder="搜索会话"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {!threads.size && <p className="muted">暂无历史会话</p>}
        {Array.from(threads)
          .filter(([, item]) => item.question.includes(filter.trim()))
          .map(([id, item]) => (
            <div key={id} className={'thread' + (thread === id ? ' active' : '')}>
              <button disabled={!!pending} onClick={() => choose(id)}>
                <b>{item.question}</b>
                <small>{formatTime(item.createdAt)}</small>
              </button>
              <button
                className="icon remove"
                disabled={!!pending}
                aria-label="删除会话"
                onClick={async () => {
                  if (!confirm('删除整个会话？')) return
                  if (await track(() => api.removeConversation(id, project.id))) {
                    setHistory((prev) => prev.filter((turn) => turn.threadId !== id))
                    if (thread === id) choose('')
                  }
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
      </aside>
      <div className="conversation">
        <header className="line">
          <button className="icon mobile" aria-label="历史会话" onClick={() => setDrawer(true)}>
            <Clock3 />
          </button>
          <h3>{project.name}</h3>
          <button className="btn" disabled={!!pending} onClick={() => choose('')}>
            <MessageSquarePlus />
            新对话
          </button>
        </header>
        <div className="transcript" aria-live="polite">
          {!turns.length && !pending && (
            <div className="intro">
              <span className="tile">
                <BookOpen />
              </span>
              <h1>想了解什么？</h1>
              <p>根据「{project.name}」中的资料检索答案。</p>
              {['整理资料中的核心观点和依据', '列出值得进一步验证的问题', '比较不同来源的结论'].map((q) => (
                <button className="suggestion" key={q} onClick={() => setQuestion(q)}>
                  {q}
                  <ArrowUp />
                </button>
              ))}
            </div>
          )}
          {turns.map((turn) => (
            <article className="turn" key={turn.id}>
              <p className="bubble">{turn.question}</p>
              <strong>
                <Sparkles /> HyperCortex
              </strong>
              <Markdown
                content={turn.answer}
                onCitation={
                  citations && turn.sources.length
                    ? (index) => {
                        const item = turn.sources[index - 1]
                        if (item) setSource(item)
                      }
                    : undefined
                }
              />
              {citations &&
                turn.sources.map((s, i) => (
                  <button key={s.id} className="cite" onClick={() => setSource(s)}>
                    <FileText />[{i + 1}] {s.title}
                    {s.page ? ' · 第 ' + s.page + ' 页' : ''}
                  </button>
                ))}
            </article>
          ))}
          {pending && (
            <article className="turn">
              <p className="bubble">{pending}</p>正在检索相关片段…
            </article>
          )}
          <div ref={bottom} />
        </div>
        <div className="ask-box">
          <textarea
            aria-label="向知识库提问"
            placeholder="输入问题，Shift + Enter 换行"
            value={question}
            disabled={!!pending}
            maxLength={4000}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <div className="actions">
            <input
              type="file"
              hidden
              multiple
              ref={input}
              onChange={(e) => {
                const files = Array.from(e.target.files || [])
                if (files.length)
                  void track(() => api.uploads.create(files, project.id), {
                    success: '已加入项目，可在知识上传查看解析进度',
                  })
                e.target.value = ''
              }}
            />
            <button className="icon" aria-label="上传项目附件" onClick={() => input.current?.click()}>
              <Paperclip />
            </button>
            <button aria-pressed={deep} onClick={() => setDeep(!deep)}>
              扩展检索
            </button>
            <button aria-pressed={citations} onClick={() => setCitations(!citations)}>
              引用来源
            </button>
            <button
              className="icon send"
              aria-label="发送问题"
              disabled={!question.trim() || !!pending}
              onClick={send}
            >
              <ArrowUp />
            </button>
          </div>
        </div>
      </div>
      {source && <Evidence source={source} close={() => setSource(undefined)} />}
    </div>
  )
}
