import { Check, Circle, LoaderCircle, X } from 'lucide-react'
import { createElement, useCallback, useState } from 'react'
import { useFeedback } from '@/components/useFeedback'
import { wikiApi, type ResearchTask } from './wikiApi'
import { EmptyState, PanelHead, Tag } from './ui'
import { formatTime } from './format'
import Markdown from './Markdown'

interface Props {
  projectId: string
  initialTopic: string
  webEnabled: boolean
  localFirst: boolean
  tasks: ResearchTask[]
  onOpenPage: (path: string) => void
  onWikiLink: (title: string) => void
  onRefresh: () => void
}

const EXAMPLES = [
  '低空经济中，空域管理与基础设施之间的瓶颈关系是什么？',
  '大模型在知识库场景下的幻觉来源有哪些实证证据？',
  '这个项目的定价策略里，哪些假设还没有数据支撑？',
]

const stepIcons = { done: Check, running: LoaderCircle, pending: Circle, error: X, cancelled: X }

const ResearchPanel = ({
  projectId,
  initialTopic,
  webEnabled,
  localFirst,
  tasks,
  onOpenPage,
  onWikiLink,
  onRefresh,
}: Props) => {
  const { notify, track } = useFeedback()
  const [topic, setTopic] = useState(initialTopic)
  const [scope, setScope] = useState<'web' | 'local'>(localFirst || !webEnabled ? 'local' : 'web')
  const [autoIngest, setAutoIngest] = useState(true)
  const [selected, setSelected] = useState<ResearchTask | null>(null)
  const current = tasks.find((task) => task.id === selected?.id) || selected || tasks[0]
  const [busy, setBusy] = useState(false)

  const start = useCallback(async () => {
    if (busy) return
    const value = topic.trim()
    if (value.length < 2) {
      notify('请输入更具体的研究主题', 'error')
      return
    }
    setBusy(true)
    const created = await track(() => wikiApi.research.start(projectId, value, { autoIngest, scope }), {
      loading: scope === 'local' ? '正在检索项目资料' : '正在规划检索式并启动研究',
      error: '启动失败',
    })
    setBusy(false)
    if (created?.item) {
      setSelected(created.item)
      onRefresh()
    }
  }, [busy, topic, scope, projectId, autoIngest, track, notify, onRefresh])

  const sources = current?.sources || []

  return (
    <div className="hc-studio__panel hc-studio__panel--research">
      <PanelHead
        title="深度研究"
        hint={
          webEnabled
            ? '选择联网或本地资料作为证据，生成带引用的研究页。'
            : '当前仅检索本地资料。配置后端 SEARCH_PROVIDER 后可启用联网研究。'
        }
        actions={current ? <span className="hc-studio__muted">最近：{formatTime(current.updatedAt)}</span> : null}
      />

      <div className="hc-studio__research-form">
        <textarea
          className="hc-studio__textarea"
          rows={3}
          maxLength={600}
          aria-label="研究主题"
          placeholder="描述要研究的问题：越具体越好，包含对象、时间范围、争议点"
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              void start()
            }
          }}
        />
        <div className="hc-studio__research-controls">
          <select
            aria-label="研究范围"
            className="hc-studio__input is-compact"
            value={scope}
            onChange={(e) => setScope(e.target.value === 'local' ? 'local' : 'web')}
          >
            <option value="web" disabled={!webEnabled}>
              联网研究
            </option>
            <option value="local">本地研究</option>
          </select>
          {scope === 'web' && (
            <label className="hc-studio__check">
              <input
                type="checkbox"
                checked={autoIngest}
                onChange={(event) => setAutoIngest(event.target.checked)}
              />
              把抓取到的网页存入原始资料并自动编译
            </label>
          )}
          <span className="hc-studio__muted">Ctrl / ⌘ + Enter 开始</span>
          <button type="button" className="hc-studio__btn is-primary" onClick={() => void start()} disabled={busy}>
            {busy ? '启动中…' : '开始研究'}
          </button>
        </div>
        {!topic ? (
          <div className="hc-studio__chips">
            {EXAMPLES.map((example) => (
              <button key={example} type="button" className="hc-studio__chip" onClick={() => setTopic(example)}>
                {example}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="hc-studio__research-body">
        <section className="hc-studio__research-main">
          {!current ? (
            <EmptyState title="还没有研究任务" hint="输入主题或从图谱选择一个知识缺口。" />
          ) : (
            <>
              <div className="hc-studio__research-head">
                <div>
                  <h3>{current.topic}</h3>
                  <div className="hc-studio__row-meta">
                    {current.scope === 'local' ? '本地研究' : '联网研究'} · {current.queries.length} 条检索式 ·{' '}
                    {sources.length} 篇材料
                    {current.autoIngest && ' · ' + (current.archivedSources?.length || 0) + ' 份已归档'}
                  </div>
                </div>
                <Tag
                  tone={current.status === 'completed' ? 'green' : current.status === 'error' ? 'rose' : 'indigo'}
                >
                  {current.status === 'completed' ? '已完成' : current.status === 'error' ? '失败' : current.stage}
                </Tag>
              </div>

              {current.status === 'running' && current.progress < 85 && (
                <button
                  className="hc-studio__btn"
                  onClick={async () => {
                    await track(() => wikiApi.research.cancel(projectId, current.id))
                    onRefresh()
                  }}
                >
                  取消研究
                </button>
              )}
              {current.status === 'cancelled' && (
                <button
                  className="hc-studio__btn"
                  onClick={() => {
                    setTopic(current.topic)
                    setScope(webEnabled ? current.scope || 'web' : 'local')
                  }}
                >
                  重新填写主题
                </button>
              )}
              <div className="hc-studio__steps">
                {current.steps.map((step) => (
                  <div key={step.key} className={`hc-studio__step is-${step.status}`}>
                    <span className="hc-studio__step-mark">{createElement(stepIcons[step.status] || Circle)}</span>
                    {step.label}
                  </div>
                ))}
              </div>

              <div className="hc-studio__progress">
                <span style={{ width: `${Math.min(100, Math.max(4, current.progress))}%` }} />
              </div>

              {current.error ? (
                <div className="hc-studio__banner is-rose">
                  {current.error}
                  {current.scope !== 'local' && (
                    <p className="hc-studio__muted">
                      可在 <code>backend/.env</code> 配置 <code>SEARCH_PROVIDER=tavily</code> 与
                      <code>TAVILY_API_KEY</code>（或 serpapi / searxng）后重试。
                    </p>
                  )}
                  <button
                    className="hc-studio__btn"
                    onClick={() => {
                      setTopic(current.topic)
                      setScope(webEnabled ? current.scope || 'web' : 'local')
                    }}
                  >
                    重新填写主题
                  </button>
                  {current.scope !== 'local' && (
                    <button
                      className="hc-studio__btn"
                      onClick={() => {
                        setTopic(current.topic)
                        setScope('local')
                        document.querySelector<HTMLTextAreaElement>('.hc-studio__research-form textarea')?.focus()
                      }}
                    >
                      改用本地资料
                    </button>
                  )}
                </div>
              ) : null}

              {current.queries.length ? (
                <div className="hc-studio__queries">
                  {current.queries.map((query) => (
                    <span key={query} className="hc-studio__query">
                      {query}
                    </span>
                  ))}
                </div>
              ) : null}

              {current.content ? (
                <article className="hc-studio__research-content">
                  <Markdown
                    content={current.content}
                    onWikiLink={onWikiLink}
                    onCitation={(index) => {
                      const source = sources.find((item) => item.index === index)
                      if (source?.path) onOpenPage(source.path)
                      else if (source && /^https?:\/\//i.test(source.url))
                        window.open(source.url, '_blank', 'noopener,noreferrer')
                      else notify('未找到对应来源')
                    }}
                  />
                </article>
              ) : null}

              {sources.length ? (
                <div className="hc-studio__sources-mini">
                  <span className="hc-studio__muted">材料</span>
                  <ol>
                    {sources.map((source) => (
                      <li key={`${source.index}-${source.url}`}>
                        <button
                          type="button"
                          className="hc-studio__link"
                          onClick={() =>
                            source.path
                              ? onOpenPage(source.path)
                              : /^https?:\/\//i.test(source.url) &&
                                window.open(source.url, '_blank', 'noopener,noreferrer')
                          }
                        >
                          {source.title || source.url}
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}

              {current.gaps.length ? (
                <div className="hc-studio__gaps-inline">
                  <span className="hc-studio__muted">知识缺口</span>
                  <ul>
                    {current.gaps.map((gap) => (
                      <li key={gap}>{gap}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {current.pagePath ? (
                <div className="hc-studio__card-actions">
                  <button
                    type="button"
                    className="hc-studio__btn is-primary"
                    onClick={() => onOpenPage(current.pagePath)}
                  >
                    打开研究页
                  </button>
                  <button
                    type="button"
                    className="hc-studio__btn is-ghost"
                    onClick={() => setTopic(`${current.topic}（补充反例与量化证据）`)}
                  >
                    继续追问
                  </button>
                </div>
              ) : null}
            </>
          )}
        </section>

        <aside className="hc-studio__research-side">
          <header className="hc-studio__side-head">
            <strong>研究记录</strong>
            <span className="hc-studio__muted">{tasks.length}</span>
          </header>
          {tasks.length === 0 ? (
            <p className="hc-studio__muted hc-studio__card-empty">还没有记录。</p>
          ) : (
            <ul className="hc-studio__history">
              {tasks.map((task) => (
                <li key={task.id}>
                  <button
                    type="button"
                    className={`hc-studio__history-item${current?.id === task.id ? ' is-active' : ''}`}
                    onClick={() => setSelected(task)}
                  >
                    <span>{task.topic}</span>
                    <em>
                      {task.status === 'completed' ? '完成' : task.status === 'error' ? '失败' : task.stage} ·{' '}
                      {formatTime(task.updatedAt)}
                    </em>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  )
}

export default ResearchPanel
