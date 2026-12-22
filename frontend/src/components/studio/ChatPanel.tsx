import { History, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useFeedback } from '@/components/useFeedback'
import { wikiApi, type ChatMessage, type ChatSession } from './wikiApi'
import { EmptyState } from './ui'
import { formatTime, shortPath } from './format'
import Markdown from './Markdown'

interface Props {
  projectId: string
  onOpenPage: (path: string) => void
  onRefresh: () => void
  onWikiLink: (title: string) => void
}

const SUGGESTIONS = [
  '这些资料里反复出现的风险点是什么？给出来源。',
  '哪些结论之间存在矛盾？矛盾来自口径还是数据？',
  '如果要写一份 1 页决策摘要，最关键的 3 条依据是什么？',
]

const ChatPanel = ({ projectId, onOpenPage, onRefresh, onWikiLink }: Props) => {
  const { notify, track } = useFeedback()
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [activeId, setActiveId] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [question, setQuestion] = useState('')
  const [mode, setMode] = useState('balanced')
  const [sending, setSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const loadSessions = useCallback(() => {
    return wikiApi.sessions.list(projectId).then(data => {
      setSessions(data.items)
      setActiveId(id => id || data.items[0]?.id || '')
    }).catch(() => notify('无法加载会话', 'error'))
  }, [projectId, notify])

  useEffect(() => {
    void loadSessions()
  }, [loadSessions])

  useEffect(() => {
    if (!activeId) return
    let cancelled = false
    void (async () => {
      try {
        const data = await wikiApi.sessions.get(projectId, activeId)
        if (!cancelled) setMessages(data.item.messages)
      } catch {
        if (!cancelled) setMessages([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [projectId, activeId])

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [messages])

  const send = async () => {
    const value = question.trim()
    if (!value || sending) return
    setSending(true)
    const optimistic: ChatMessage = { role: 'user', content: value, createdAt: new Date().toISOString() }
    setMessages((current) => [...current, optimistic])
    setQuestion('')
    const result = await track(() => wikiApi.chat(projectId, value, activeId || undefined, mode), {
      error: '问答失败',
    })
    setSending(false)
    if (result) {
      setActiveId(result.sessionId)
      setMessages((current) => [...current.filter((item) => item !== optimistic), optimistic, result.message])
      void loadSessions()
    } else {
      setMessages(current => current.filter(item => item !== optimistic))
      setQuestion(value)
    }
  }

  const newSession = async () => {
    const created = await track(() => wikiApi.sessions.create(projectId), { error: '创建会话失败' })
    if (created?.item) {
      setShowHistory(false)
      setSessions((current) => [created.item, ...current])
      setActiveId(created.item.id)
      setMessages([])
    }
  }

  const removeSession = async (id: string) => {
    if (!window.confirm('删除该会话记录？')) return
    const result = await track(() => wikiApi.sessions.remove(projectId, id), { success: '会话已删除', error: '删除失败' })
    if (!result) return
    setSessions((current) => current.filter((item) => item.id !== id))
    if (activeId === id) {
      setMessages([])
      setActiveId(sessions.find(s => s.id !== id)?.id || '')
    }
  }

  const saveAnswer = async (message: ChatMessage, question: string) => {
    const result = await track(
      () => wikiApi.saveChat(projectId, question, message.content, message.citations || []),
      { loading: '正在沉淀为页面', success: '已保存到 wiki', error: '保存失败' },
    )
    if (result?.path) { onRefresh(); onOpenPage(result.path) }
  }



  return (
    <div className="hc-studio__panel hc-studio__panel--chat">
      {showHistory && <aside className="hc-studio__chat-list">
        <div className="hc-studio__side-head">
          <button className="icon" aria-label="关闭会话记录" onClick={() => setShowHistory(false)}><X /></button>
          <button type="button" className="hc-studio__link" onClick={() => void newSession()}>
            + 新建
          </button>
        </div>
        {sessions.length === 0 ? (
          <p className="hc-studio__muted hc-studio__tree-empty">还没有会话</p>
        ) : (
          <ul className="hc-studio__history">
            {sessions.map((session) => (
              <li key={session.id}>
                <button
                  type="button"
                  className={`hc-studio__history-item${activeId === session.id ? ' is-active' : ''}`}
                  onClick={() => {if (activeId !== session.id) setMessages([]); setActiveId(session.id); setShowHistory(false)}}
                >
                  <span>{session.title}</span>
                  <em>
                    {session.messageCount} 条 · {formatTime(session.updatedAt)}
                  </em>
                </button>
                <button
                  type="button"
                  className="hc-studio__history-remove"
                  title="删除会话"
                  onClick={() => void removeSession(session.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>}

      <section className="hc-studio__chat">
        <header className="hc-studio__chat-head">
          <button className="icon" disabled={sending} aria-label="会话记录" title="会话记录" onClick={() => setShowHistory(true)}><History /></button>
          <strong>研究问答</strong>
          <button className="icon" disabled={sending} aria-label="新建会话" title="新建会话" onClick={newSession}><Plus /></button>
          <select className="hc-studio__input is-compact" aria-label="问答模式" value={mode} onChange={(event) => setMode(event.target.value)}>
            <option value="sources">仅原始资料</option>
            <option value="fast">快速检索</option>
            <option value="balanced">均衡检索</option>
            <option value="deep">深入检索</option>
          </select>
        </header>

        <div className="hc-studio__messages" ref={scrollRef}>
          {messages.length === 0 ? (
            <EmptyState
              title="向知识库提问"
              hint="通过引用查看原始资料或知识页。"
              action={
                <div className="hc-studio__chips">
                  {SUGGESTIONS.map((item) => (
                    <button key={item} type="button" className="hc-studio__chip" onClick={() => setQuestion(item)}>
                      {item}
                    </button>
                  ))}
                </div>
              }
            />
          ) : (
            messages.map((message, index) => (
              <div key={`${message.createdAt}-${index}`} className={`hc-studio__msg is-${message.role}`}>
                <div className="hc-studio__msg-role">{message.role === 'user' ? '你' : 'HyperCortex'}</div>
                <div className="hc-studio__msg-body">
                  {message.role === 'assistant' ? (
                    <Markdown
                      content={message.content}
                      onWikiLink={onWikiLink}
                      onCitation={index => {
                        const citation = message.citations?.find(item => item.index === index)
                        if (citation) onOpenPage(citation.path)
                        else notify('未找到对应来源')
                      }}
                    />
                  ) : (
                    <p>{message.content}</p>
                  )}
                  {message.citations?.length ? (
                    <div className="hc-studio__citations">
                      {message.citations.map((citation) => (
                        <button
                          key={citation.index}
                          type="button"
                          className="hc-studio__citation"
                          onClick={() => onOpenPage(citation.path)}
                          title={shortPath(citation.path)}
                        >
                          <span>{citation.index}</span>
                          {citation.title}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {message.role === 'assistant' ? (
                    <div className="hc-studio__msg-actions">
                      <span className="hc-studio__muted">{message.model === 'extractive' ? '原文摘录' : message.model === 'extractive-fallback' ? '模型不可用 · 原文摘录' : message.model}</span>
                      <button
                        type="button"
                        className="hc-studio__link"
                        onClick={() => void saveAnswer(message, messages[index-1]?.content || '研究问答')}
                      >
                        保存为页面
                      </button>
                      <button
                        type="button"
                        className="hc-studio__link"
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(message.content)
                            .then(() => notify('已复制', 'success'))
                            .catch(() => notify('浏览器未授权剪贴板', 'error'))
                        }}
                      >
                        复制
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hc-studio__composer">
          <textarea
            className="hc-studio__textarea"
            rows={2}
            aria-label="研究问题" maxLength={6000} placeholder="输入问题，Enter 发送，Shift + Enter 换行"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void send()
              }
            }}
          />
          <button type="button" className="hc-studio__btn is-primary" onClick={() => void send()} disabled={sending || !question.trim()}>
            {sending ? '思考中…' : '发送'}
          </button>
        </div>
      </section>
    </div>
  )
}

export default ChatPanel
