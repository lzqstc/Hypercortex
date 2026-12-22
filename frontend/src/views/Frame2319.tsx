import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  BriefcaseBusiness,
  FileText,
  Folder,
  Layers,
  Microscope,
  Plus,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react'
import { Link } from 'react-router'
import { api, type DocumentItem, type Project } from '@/services/api'
import { useSpace } from '@/components/useSpace'
import { useFeedback } from '@/components/useFeedback'
import { formatTime } from '@/components/studio/format'
import { DocumentRows } from './Frame2688'

function Landscape() {
  // Layered elevation contours, sampled on a common horizontal axis.
  const hills = Array.from({ length: 44 }, (_, row) => {
    const depth = row / 44
    return Array.from({ length: 130 }, (_, col) => {
      const x = col * 5
      const peak = (center: number, width: number) => Math.exp(-(((x - center) / width) ** 2))
      const height =
        118 * peak(395 + depth * 190, 92) +
        48 * peak(253 - depth * 94, 71) +
        57 * peak(604 - depth * 380, 118) +
        6 * Math.cos(col / 6 + depth * 4) +
        3 * Math.sin(col / 2.7 - depth * 9)
      const y = 177 + depth * 118 - height * (1 - depth * 0.28)
      return x + ',' + y.toFixed(1)
    }).join(' ')
  })
  return (
    <svg className="landscape" viewBox="0 0 640 238" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern id="dots" width="15" height="15" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r=".8" fill="#5c9e90" opacity=".36" />
        </pattern>
        <linearGradient id="ink" x2="0" y2="1">
          <stop stopColor="#69ae9c" />
          <stop offset="1" stopColor="#197965" />
        </linearGradient>
      </defs>
      <rect fill="url(#dots)" width="640" height="238" />
      <circle cx="482" cy="86" r="49" fill="#efad77" />
      {hills.map((points, i) => (
        <polyline key={i} points={points + ' 645,320 0,320'} stroke="url(#ink)" strokeWidth="1.1" fill="#d9eee6" />
      ))}
    </svg>
  )
}

export default function Home() {
  const { projects, project, select, create, refresh } = useSpace()
  const { track } = useFeedback()
  const [query, setQuery] = useState('')
  const [docs, setDocs] = useState<DocumentItem[]>([])
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    let live = true
    void track(() => api.documents.list(project.id)).then((result) => {
      if (live && result) setDocs(result.items.slice(0, 5))
    })
    return () => {
      live = false
    }
  }, [project.id, track])
  const remove = async (item: Project) => {
    if (!confirm('确认删除「' + item.name + '」和项目下的资料索引与问答记录？此操作无法撤销。')) return
    if (await track(() => api.projects.remove(item.id), { success: '已删除项目' })) {
      if (item.id === project.id)
        select(
          projects.find((p) => p.id === 'default')!,
          '/',
        )
      await refresh()
    }
  }
  const matches = projects.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <div className="page dashboard">
      <section className="welcome">
        <Landscape />
        <div>
          <h1>知识工作台</h1>
          <p>汇集项目资料，追溯每个答案的依据。</p>
          <div className="actions">
            <button className="btn primary" onClick={create}>
              <Plus />
              新建项目
            </button>
            <Link className="btn" to="/frame2688">
              <UploadCloud />
              上传资料
            </Link>
          </div>
        </div>
      </section>
      <header className="line section-head">
        <h2>
          我的项目 <span className="count">{projects.length}</span>
        </h2>
        <label className="filter">
          <Search />
          <input
            type="search"
            placeholder="筛选项目"
            aria-label="筛选项目"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </header>
      <div className="project-grid">
        {matches.slice(0, expanded ? undefined : 6).map((item) => {
          const template = item.template || '通用型'
          const Icon = /研究|research/.test(template)
            ? Microscope
            : /阅读|reading/.test(template)
              ? BookOpenText
              : /业务|产品|business/.test(template)
                ? BriefcaseBusiness
                : Layers
          return (
            <article className="project-card" key={item.id}>
              <button className="open-project" onClick={() => select(item)}>
                <div className="line">
                  <span className="tile">
                    <Icon />
                  </span>
                  <ArrowUpRight />
                </div>
                <h3>{item.name}</h3>
                <p>
                  <FileText />
                  {item.documents} 份资料 <span>·</span> {item.pages} 个知识页
                </p>
                <footer>
                  <span>{template}</span>
                  {formatTime(item.createdAt)}
                </footer>
              </button>
              {item.id !== 'default' && (
                <button className="icon remove" aria-label={'删除项目 ' + item.name} onClick={() => remove(item)}>
                  <Trash2 />
                </button>
              )}
            </article>
          )
        })}
        {!query && (
          <button className="new-card" onClick={create}>
            <Plus />
            新建项目
          </button>
        )}
      </div>
      {!matches.length && <p className="muted">没有找到匹配的项目。</p>}
      {matches.length > 6 && (
        <button className="text-action" onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起' : '查看全部项目'}
        </button>
      )}
      <header className="line section-head">
        <h2>最近资料</h2>
        <Link className="text-action" to="/frame2688">
          查看全部 <ArrowRight />
        </Link>
      </header>
      <section className="surface">
        <div className="table-title">
          <Folder />
          {project.name}
        </div>
        <DocumentRows docs={docs} />
        {!docs.length && (
          <Link className="empty-upload" to="/frame2688">
            <UploadCloud />
            上传第一份资料
            <ArrowRight />
          </Link>
        )}
      </section>
    </div>
  )
}
