import { Context, useSpace } from './useSpace'
import { Dialog, Evidence } from './Dialog'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import {
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  FolderClosed,
  Layers3,
  Menu,
  MessageSquareText,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  UploadCloud,
  type LucideIcon,
} from 'lucide-react'
import { api, type BootstrapData, type ChatSource, type Project } from '@/services/api'
import { getCurrentProject, setCurrentProject } from '@/utils/project'
import { useFeedback } from './useFeedback'
import { routes } from '@/router/routes'
import SettingsDialog from './SettingsDialog'

const sections: [string, string, LucideIcon][] = [
  ['/frame2688', '知识上传', UploadCloud],
  ['/frame21123', '知识库问答', MessageSquareText],
  ['/frame21608', '深度思考与研究', Network],
]
const projectRoutes = sections.map(([url]) => url)
const templates = [
  ['业务型', '产品、流程与团队文档'],
  ['研究型', '论点、方法与研究发现'],
  ['阅读型', '书摘、作者与主题关联'],
  ['个人成长型', '目标、行动与复盘'],
  ['通用型', '自由整理各类知识'],
]

function QuickSearch({ close, project }: { close: () => void; project: Project }) {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<ChatSource[]>([])
  const [status, setStatus] = useState('')
  const [source, setSource] = useState<ChatSource>()
  useEffect(() => {
    let valid = true
    const timer = window.setTimeout(async () => {
      if (!query.trim()) return
      try {
        const result = await api.search(query.trim(), project.id)
        if (!valid) return
        setItems(result.items)
        setStatus(result.items.length ? '' : '没有匹配的片段，试试其他关键词。')
      } catch {
        if (valid) setStatus('检索失败，请重试。')
      }
    }, 320)
    return () => {
      valid = false
      clearTimeout(timer)
    }
  }, [project.id, query])
  return (
    <Dialog title={'搜索 · ' + project.name} close={close}>
      <input
        autoFocus
        type="search"
        aria-label="搜索项目资料"
        placeholder="输入关键词，查找原文片段"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setStatus(e.target.value.trim() ? '检索中…' : '')
          setItems([])
        }}
      />
      <p role="status">{status}</p>
      {items.map((item) => (
        <button className="result" key={item.id} onClick={() => setSource(item)}>
          <strong>{item.title}</strong>
          <span>{item.snippet || item.content}</span>
        </button>
      ))}
      {source && <Evidence source={source} close={() => setSource(undefined)} />}
    </Dialog>
  )
}

function NewProject({ close }: { close: () => void }) {
  const { track } = useFeedback()
  const { select } = useSpace()
  const [template, setTemplate] = useState('业务型')
  const [saving, setSaving] = useState(false)
  return (
    <Dialog title="新建项目" close={close}>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          const name = String(form.get('name')).trim()
          if (!name || saving) return
          setSaving(true)
          const result = await track(
            () =>
              api.projects.create({
                name,
                template,
                team: String(form.get('team')).trim() || '个人空间',
                visibility: String(form.get('visibility')),
              }),
            { success: '项目已创建' },
          )
          if (result) {
            select(result.item)
            close()
          }
          setSaving(false)
        }}
      >
        <label>
          项目名称
          <input
            autoFocus
            name="name"
            required
            pattern=".*\S.*"
            maxLength={120}
            placeholder="例如，产品调研与用户访谈"
          />
        </label>
        <fieldset>
          <legend>知识模板</legend>
          <div className="templates">
            {templates.map(([name, desc]) => (
              <button key={name} type="button" aria-pressed={name === template} onClick={() => setTemplate(name)}>
                <b>
                  {name}
                  {name === template && <Check size={16} />}
                </b>
                <small>{desc}</small>
              </button>
            ))}
          </div>
        </fieldset>
        <div className="pair">
          <label>
            所属团队
            <input name="team" maxLength={120} placeholder="个人空间" />
          </label>
          <label>
            可见范围标记
            <select name="visibility">
              <option>仅自己可见</option>
              <option>团队可见</option>
            </select>
          </label>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" disabled={saving}>
            {saving ? '创建中…' : '创建并进入项目'}
            <ChevronRight />
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export default function Workspace() {
  const [data, setData] = useState<BootstrapData>()
  const [current, setCurrent] = useState(() => getCurrentProject())
  const [error, setError] = useState('')
  const [modal, setModal] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [settingsVersion, setSettingsVersion] = useState(0)
  const [collapsed, setCollapsed] = useState(false)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const routePath = pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname
  const inProject = projectRoutes.includes(routePath)
  const generation = useRef(0)
  const refresh = useCallback(() => {
    const request = generation.current + 1
    generation.current = request
    return api
      .bootstrap()
      .then((result) => {
        if (request !== generation.current) return
        setData(result)
        setError('')
      })
      .catch((e) => {
        if (request === generation.current) setError(e instanceof Error ? e.message : '无法连接服务')
      })
  }, [])
  useEffect(() => {
    void refresh()
    return () => {
      ++generation.current
    }
  }, [refresh, pathname, current.id])
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (inProject && !document.querySelector('dialog[open]')) setModal('search')
      }
      if (event.key === 'Escape') setDrawer(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [inProject])
  const project =
    data?.projects.find((p) => p.id === current.id) ||
    data?.projects.find((p) => p.id === 'default') ||
    data?.projects[0]
  if (!data || !project)
    return (
      <div className="waiting" role="status">
        <Layers3 />
        {error || '正在加载工作台…'}
        {error && (
          <button className="btn" onClick={refresh}>
            重新连接
          </button>
        )}
      </div>
    )
  const select = (item: Project, path = '/frame2688') => {
    ++generation.current
    setData((previous) => {
      if (!previous || previous.projects.some((p) => p.id === item.id)) return previous
      return { ...previous, projects: [item, ...previous.projects] }
    })
    setCurrentProject({ id: item.id, name: item.name })
    setCurrent(item)
    navigate(path)
    setDrawer(false)
  }
  const close = () => setModal('')
  const create = () => {
    setDrawer(false)
    setModal('new')
  }
  const compact = collapsed
  const title = inProject ? sections.find(([url]) => url === routePath)?.[1] || '' : ''
  const pageRoutes = (
    <Routes>
      {routes.map(({ path, component: View }) => (
        <Route key={path} path={path} element={<View />} />
      ))}
      <Route path="*" element={<Navigate replace to="/" />} />
    </Routes>
  )
  const modals = (
    <>
      {modal === 'new' && <NewProject close={close} />}
      {modal === 'search' && inProject && <QuickSearch project={project} close={close} />}
      {modal === 'notifications' && (
        <Dialog title="通知" close={close}>
          {data.notifications.length
            ? data.notifications.map((n) => (
                <div className="result" key={n.id}>
                  <b>{n.title}</b>
                  <span>{n.detail}</span>
                </div>
              ))
            : '暂无通知'}
        </Dialog>
      )}
      {(modal === 'settings' || modal === 'models') && (
        <SettingsDialog
          project={project}
          projects={data.projects}
          allowSwitch={!inProject}
          initial={modal === 'models' ? 'models' : 'general'}
          settings={data.settings}
          onSettingsChange={(settings) => setData((prev) => prev && { ...prev, settings })}
          onRefreshProjects={async () => {
            setSettingsVersion((version) => version + 1)
            await refresh()
          }}
          close={close}
        />
      )}
    </>
  )
  return (
    <Context.Provider
      value={{
        project,
        projects: data.projects,
        settings: data.settings,
        select,
        refresh,
        create,
        openModels: () => setModal('models'),
        settingsVersion,
      }}
    >
      {inProject ? (
        <div className={'workspace' + (compact ? ' compact' : '') + (drawer ? ' drawer' : '')}>
          {drawer && <button className="scrim" aria-label="关闭导航" onClick={() => setDrawer(false)} />}
          <aside className="sidebar" onClick={() => setDrawer(false)}>
            <Link to="/" className="brand" aria-label="HyperCortex 工作台">
              <span className="brand-mark">
                <Layers3 />
              </span>
              HyperCortex
            </Link>
            <Link className="project-switch" to="/" aria-label={'当前项目 ' + project.name + '，返回项目列表'}>
              <small>当前项目</small>
              <strong>
                <FolderClosed />
                <span>{project.name}</span>
              </strong>
              <span className="project-switch__action">
                切换项目
                <ChevronRight />
              </span>
            </Link>
            <nav aria-label="项目导航">
              {sections.map(([url, label, Icon]) => (
                <NavLink key={url} to={url} className="nav-item" title={label} aria-label={label}>
                  <Icon />
                  {label}
                </NavLink>
              ))}
            </nav>
            <footer>
              <NavLink className="nav-item" to="/frame21992" title="使用指南" aria-label="使用指南">
                <CircleHelp />
                使用指南
              </NavLink>
              <button
                className="nav-item"
                title="工作台设置"
                aria-label="工作台设置"
                onClick={() => setModal('settings')}
              >
                <Settings2 />
                工作台设置
              </button>
            </footer>
          </aside>
          <div className="main-area">
            <header className="toolbar">
              <button
                className="icon"
                aria-label="切换导航"
                onClick={() => {
                  if (window.innerWidth <= 700) setDrawer(true)
                  else setCollapsed(!collapsed)
                }}
              >
                <Menu className="toggle-small" />
                {compact ? <PanelLeftOpen className="toggle-wide" /> : <PanelLeftClose className="toggle-wide" />}
              </button>
              <div className="crumb">
                <Link to="/">{project.name}</Link>
                <ChevronRight />
                <b>{title}</b>
              </div>
              <button className="quick" aria-label="搜索当前项目" onClick={() => setModal('search')}>
                <Search />
                <span>搜索项目资料</span>
                <kbd>Ctrl K</kbd>
              </button>
              <button
                className="icon"
                aria-label="通知"
                onClick={() => {
                  setModal('notifications')
                  void refresh()
                }}
              >
                <Bell />
              </button>
              <button className="avatar" aria-label="工作台设置" onClick={() => setModal('settings')}>
                HC
              </button>
            </header>
            {error && (
              <button className="error retry" onClick={refresh}>
                {error} · 重试
              </button>
            )}
            <main key={project.id}>{pageRoutes}</main>
          </div>
        </div>
      ) : (
        <div className="landing">
          <header className="landing-header">
            <Link to="/" className="brand" aria-label="HyperCortex 工作台">
              <span className="brand-mark">
                <Layers3 />
              </span>
              HyperCortex
            </Link>
            <div className="landing-actions">
              <NavLink className="btn" to="/frame21992">
                <BookOpen />
                <span>使用指南</span>
              </NavLink>
              <button className="btn" onClick={() => setModal('settings')}>
                <Settings2 />
                <span>工作台设置</span>
              </button>
            </div>
          </header>
          {error && (
            <button className="error retry" onClick={refresh}>
              {error} · 重试
            </button>
          )}
          <main key={pathname}>{pageRoutes}</main>
        </div>
      )}
      {modals}
    </Context.Provider>
  )
}
