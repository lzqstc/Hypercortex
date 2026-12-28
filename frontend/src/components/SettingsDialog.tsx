import { useEffect, useRef, useState } from 'react'
import { BookOpen, Boxes, BrainCircuit, FileSliders, FolderArchive, SlidersHorizontal } from 'lucide-react'
import { Link } from 'react-router'
import { api, type Project, type Settings } from '@/services/api'
import { Dialog } from './Dialog'
import { useFeedback } from './useFeedback'
import { wikiApi, type WikiOverview } from './studio/wikiApi'
import StudioSettings from './studio/StudioSettings'
import ModelSettings from './studio/ModelSettings'
import { Spinner } from './studio/ui'
import '@/styles/settings.css'

const preferences: [keyof Settings, string, string][] = [
  [
    'autoSync',
    '同步至研究工作区',
    '资料解析完成后，自动将新资料复制到对应项目的 Wiki 来源。关闭后仍可在「来源」中手动导入。',
  ],
  ['deepSearch', '扩展知识库检索', '知识库问答默认检索更多片段。适合比较多个文档，可能增加响应时间。'],
  ['citations', '显示引用来源', '在知识库回答下方显示文档和原文入口。也可以在会话中临时切换。'],
]

const sections = [
  ['general', '通用偏好', SlidersHorizontal],
  ['models', '模型设置', BrainCircuit],
  ['retrieval', '编译与检索', Boxes],
  ['rules', '研究规则', FileSliders],
  ['archive', '导入与导出', FolderArchive],
] as const

interface Props {
  project: Project
  projects: Project[]
  initial: 'general' | 'models'
  allowSwitch: boolean
  settings: Settings
  onSettingsChange: (settings: Settings) => void
  onRefreshProjects: () => Promise<void>
  close: () => void
}

export default function SettingsDialog({
  project,
  projects,
  initial,
  allowSwitch,
  settings,
  onSettingsChange,
  onRefreshProjects,
  close,
}: Props) {
  const { track } = useFeedback()
  const [section, setSection] = useState<(typeof sections)[number][0]>(initial)
  const [projectId, select] = useState(project.id)
  const [overview, setOverview] = useState<WikiOverview>()
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const canLeave = () => !saving && (!dirty || window.confirm('模型设置尚未保存，放弃这些更改？'))
  const dismiss = () => {
    if (canLeave()) close()
  }
  const reload = async () => {
    setRevision((n) => n + 1)
    await onRefreshProjects()
  }
  useEffect(() => {
    let live = true
    wikiApi
      .overview(projectId)
      .then((data) => {
        if (live) {
          setOverview(data)
          setError('')
        }
      })
      .catch((reason) => {
        if (live) setError(reason instanceof Error ? reason.message : '读取研究设置失败')
      })
    return () => {
      live = false
    }
  }, [projectId, revision])

  return (
    <Dialog title="工作台设置" close={dismiss} wide>
      <div className="settings-layout">
        <nav aria-label="设置分类" className="settings-nav">
          {sections.map(([key, label, Icon]) => (
            <button
              key={key}
              aria-current={section === key ? 'page' : undefined}
              onClick={(e) => {
                panel.current?.scrollTo(0, 0)
                setSection(key)
                e.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest' })
              }}
            >
              <Icon />
              {label}
              {key === 'models' && dirty && <i title="未保存" />}
            </button>
          ))}
          <Link
            to="/frame21992"
            onClick={(e) => {
              if (!canLeave()) e.preventDefault()
              else close()
            }}
          >
            <BookOpen />
            使用指南
          </Link>
        </nav>
        <div className="settings-content" ref={panel}>
          <section hidden={section !== 'general'}>
            <h3>通用偏好</h3>
            <p className="muted">应用于所有项目。开关调整后立即保存。</p>
            {preferences.map(([key, label, hint]) => (
              <label className="setting" key={key}>
                <span>
                  {label}
                  <small>{hint}</small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings[key]}
                  onChange={async (e) => {
                    const value = e.target.checked
                    const result = await track(() => api.settings.update({ [key]: value }))
                    if (result) onSettingsChange(result.item)
                  }}
                />
              </label>
            ))}
          </section>
          {section !== 'general' && (
            <div className="settings-title">
              <h3>{sections.find(([key]) => key === section)?.[1]}</h3>
              {allowSwitch ? (
                <select
                  aria-label="设置所属项目"
                  value={projectId}
                  disabled={saving}
                  onChange={(e) => {
                    if (canLeave()) {
                      setDirty(false)
                      setOverview(undefined)
                      setError('')
                      select(e.target.value)
                    }
                  }}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span title={project.name}>当前项目 · {project.name}</span>
              )}
            </div>
          )}
          <div hidden={section !== 'models'}>
            <ModelSettings
              key={projectId}
              projectId={projectId}
              onSaved={reload}
              onDirty={setDirty}
              onBusy={setSaving}
            />
          </div>
          <div hidden={section === 'models' || section === 'general'}>
            {error ? (
              <button className="error retry" onClick={() => setRevision((n) => n + 1)}>
                {error} · 重试
              </button>
            ) : !overview ? (
              <Spinner label="正在读取研究设置…" />
            ) : !overview.project.exists ? (
              <p className="muted">请先进入该项目的「深度思考与研究」初始化 Wiki 工作区。模型设置可直接使用。</p>
            ) : (
              <StudioSettings
                key={projectId}
                projectId={projectId}
                overview={overview}
                onRefresh={reload}
                section={section}
              />
            )}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
