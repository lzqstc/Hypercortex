import { useCallback, useEffect, useRef, useState } from 'react'
import { useSpace } from '@/components/useSpace'
import { useFeedback } from '@/components/useFeedback'
import {
  wikiApi,
  type LintResult,
  type PageSummary,
  type QueueTask,
  type ResearchTask,
  type ReviewItem,
  type SourceItem,
  type WikiOverview,
} from './wikiApi'
import OverviewPanel from './OverviewPanel'
import PagesPanel from './PagesPanel'
import SourcesPanel from './SourcesPanel'
import GraphPanel from './GraphPanel'
import SearchPanel from './SearchPanel'
import ResearchPanel from './ResearchPanel'
import ChatPanel from './ChatPanel'
import ReviewPanel from './ReviewPanel'
import { Spinner } from './ui'
import {
  Activity,
  BookOpenText,
  CircleCheckBig,
  Files,
  FlaskConical,
  GitFork,
  ListChecks,
  RefreshCcw,
  SlidersHorizontal,
  Search,
} from 'lucide-react'
import { useSearchParams } from 'react-router'
import { Dialog } from '@/components/Dialog'

interface Props {
  projectId: string
}

const tabs = [
  { key: 'pages', label: '知识库', icon: BookOpenText },
  { key: 'sources', label: '来源', icon: Files },
  { key: 'search', label: '检索', icon: Search },
  { key: 'graph', label: '图谱', icon: GitFork },
  { key: 'lint', label: '质检', icon: ListChecks },
  { key: 'reviews', label: '审阅', icon: CircleCheckBig },
  { key: 'research', label: '深度研究', icon: FlaskConical },
  { key: 'overview', label: '活动', icon: Activity },
]

const KnowledgeStudio = ({ projectId = 'default' }: Props) => {
  const { notify } = useFeedback()
  const { openModels, settingsVersion } = useSpace()
  const [params, setParams] = useSearchParams()
  const tab = tabs.find((t) => t.key === params.get('tab'))?.key || 'pages'
  const setTab = useCallback((name: string) => setParams({ tab: name }), [setParams])
  const [source, setSource] = useState<{ name: string; content: string; chars: number }>()
  const [error, setError] = useState('')
  const version = useRef(0)
  const [overview, setOverview] = useState<WikiOverview | null>(null)
  const [pages, setPages] = useState<PageSummary[]>([])
  const [pageTypes, setPageTypes] = useState<{ type: string; label: string; count: number }[]>([])
  const [sources, setSources] = useState<SourceItem[]>([])
  const [reviews, setReviews] = useState<ReviewItem[]>([])
  const [lint, setLint] = useState<LintResult | null>(null)
  const [tasks, setTasks] = useState<ResearchTask[]>([])
  const [templates, setTemplates] = useState<{ id: string; name: string; description: string; icon: string }[]>([])
  const [selectedPage, setSelectedPage] = useState('')
  const [researchTopic, setResearchTopic] = useState('')
  const [loading, setLoading] = useState(true)
  const [graphKey, setGraphKey] = useState(0)

  const load = useCallback(() => {
    const id = ++version.current
    return Promise.all([
      wikiApi.overview(projectId),
      wikiApi.pages.list(projectId),
      wikiApi.sources.list(projectId),
      wikiApi.reviews.list(projectId),
      wikiApi.lint(projectId),
      wikiApi.research.list(projectId),
    ])
      .then(([overviewData, pageData, sourceData, reviewData, lintData, researchData]) => {
        if (id !== version.current) return
        setError('')
        setOverview(overviewData)
        setPages(pageData.items)
        setPageTypes(pageData.types)
        setSources(sourceData.items)
        setReviews(reviewData.items)
        setLint(lintData)
        setTasks(researchData.items)
        setGraphKey((value) => value + 1)
      })
      .catch((error) => {
        if (id === version.current) setError(error instanceof Error ? error.message : '读取工作区失败')
      })
      .finally(() => {
        if (id === version.current) setLoading(false)
      })
  }, [projectId])

  useEffect(() => {
    void load()
  }, [load, settingsVersion])

  useEffect(() => {
    wikiApi
      .templates()
      .then((data) => setTemplates(data.items))
      .catch(() => setTemplates([]))
  }, [])

  const queue = overview?.queue || []
  const active = queue.filter((item) => item.status === 'running' || item.status === 'queued')
  const polling = !!active.length || tasks.some((task) => task.status === 'running')
  useEffect(() => {
    if (!polling) return
    let closed = false
    let timer: number
    async function poll() {
      await load()
      if (!closed) timer = window.setTimeout(poll, 2400)
    }
    timer = window.setTimeout(poll, 2000)
    return () => {
      closed = true
      clearTimeout(timer)
    }
  }, [polling, load])

  const init = async (template: string) => {
    try {
      await wikiApi.init(projectId, template)
      notify('工作区已初始化', 'success')
      await load()
      if (tab === 'pages') setTab('sources')
    } catch (error) {
      notify(error instanceof Error ? error.message : '初始化失败', 'error')
    }
  }

  const openPage = useCallback(
    (path: string) => {
      if (path.startsWith('raw/sources/')) {
        wikiApi.sources
          .content(projectId, path)
          .then(setSource)
          .catch((e) => notify(e.message, 'error'))
        return
      }
      setSelectedPage(path)
      if (tab !== 'pages') setTab('pages')
    },
    [notify, projectId, setTab, tab],
  )

  const openWikiLink = (title: string) => {
    const page = pages.find((p) => p.title === title || p.name === title)
    if (page) openPage(page.path)
    else notify('没有找到「' + title + '」')
  }

  const openResearch = useCallback(
    (topic: string) => {
      setResearchTopic(topic)
      setTab('research')
      void load()
    },
    [load, setTab],
  )

  const refresh = useCallback(() => load(), [load])
  const toolRail = useRef<HTMLElement>(null)
  useEffect(() => {
    const rail = toolRail.current
    if (rail && rail.scrollWidth > rail.clientWidth) {
      rail.querySelector('[aria-current]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
    }
  }, [tab, overview?.project.exists])
  if (!overview && !error)
    return (
      <div className="waiting">
        <Spinner label="正在加载研究工作区" />
      </div>
    )
  const section = overview?.project.exists ? tab : 'overview'
  return (
    <section className="hc-studio" aria-label="深度思考与研究">
      <div className="research-bar">
        <nav ref={toolRail} className="rail" aria-label="研究工具">
          {tabs.map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              type="button"
              aria-current={section === key ? 'page' : undefined}
              disabled={!overview?.project.exists && key !== 'overview'}
              onClick={() => setTab(key)}
              title={label}
            >
              <Icon />
              {label}
              {key === 'reviews' && reviews.length > 0 && <em>{reviews.length}</em>}
              {key === 'overview' && active.length > 0 && <em>{active.length}</em>}
            </button>
          ))}
        </nav>
        <div className="research-actions">
          <button
            className="icon"
            title="刷新工作区"
            type="button"
            aria-label="刷新工作区"
            onClick={() => {
              setLoading(true)
              void load()
            }}
            disabled={loading}
          >
            <RefreshCcw className={loading ? 'spin' : ''} />
          </button>
          <button
            type="button"
            className="btn model-shortcut"
            title="模型设置"
            aria-label="模型设置"
            onClick={openModels}
          >
            <SlidersHorizontal />
            <span>模型设置</span>
          </button>
        </div>
      </div>
      <div className="hc-studio__body">
        {error && (
          <button className="retry error" onClick={refresh}>
            {error} · 重试
          </button>
        )}
        {overview && section === 'overview' ? (
          <OverviewPanel
            projectId={projectId}
            overview={overview}
            loading={loading}
            onRefresh={refresh}
            onNavigate={setTab}
            onInit={init}
            templates={templates}
            queue={queue as QueueTask[]}
          />
        ) : null}

        {section === 'pages' ? (
          <PagesPanel
            projectId={projectId}
            pages={pages}
            sources={sources}
            types={pageTypes}
            selected={selectedPage}
            loading={loading}
            onSelect={setSelectedPage}
            onOpenSource={openPage}
            chat={
              <ChatPanel
                onWikiLink={openWikiLink}
                projectId={projectId}
                onOpenPage={openPage}
                onRefresh={refresh}
              />
            }
            onRefresh={refresh}
            onExternal={(url) => window.open(url, '_blank', 'noopener,noreferrer')}
          />
        ) : null}

        {section === 'sources' ? (
          <SourcesPanel
            projectId={projectId}
            sources={sources}
            loading={loading}
            onRefresh={refresh}
            onOpenPage={openPage}
          />
        ) : null}

        {section === 'graph' ? (
          <GraphPanel
            projectId={projectId}
            onOpenPage={openPage}
            onResearch={openResearch}
            refreshKey={graphKey}
          />
        ) : null}

        {section === 'search' ? <SearchPanel projectId={projectId} onOpenPage={openPage} /> : null}

        {section === 'research' ? (
          <ResearchPanel
            projectId={projectId}
            initialTopic={researchTopic}
            webEnabled={overview?.searchProvider !== 'none'}
            localFirst={overview?.searchProvider === 'auto' && (pages.length > 0 || sources.length > 0)}
            tasks={tasks}
            onWikiLink={openWikiLink}
            onOpenPage={openPage}
            onRefresh={refresh}
          />
        ) : null}

        {section === 'reviews' || section === 'lint' ? (
          <ReviewPanel
            lintOnly={section === 'lint'}
            projectId={projectId}
            lint={lint}
            reviews={reviews}
            loading={loading}
            onRefresh={refresh}
            onOpenPage={openPage}
            onResearch={openResearch}
          />
        ) : null}
      </div>
      {source && (
        <Dialog title={source.name} close={() => setSource(undefined)}>
          <article className="evidence">{source.content}</article>
          {source.chars > source.content.length && <p className="muted">仅预览前 {source.content.length} 字</p>}
        </Dialog>
      )}
    </section>
  )
}

export default KnowledgeStudio
