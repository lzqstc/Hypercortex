import { useEffect, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { useFeedback } from '@/components/useFeedback'
import { wikiApi, type WikiOverview } from './wikiApi'

export default function StudioSettings({
  projectId,
  section,
  overview,
  onRefresh,
}: {
  projectId: string
  section: string
  overview: WikiOverview
  onRefresh: () => Promise<void>
}) {
  const { track } = useFeedback()
  const [schema, setSchema] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const settings = overview.settings
  useEffect(() => {
    let live = true
    void track(() => wikiApi.schema.get(projectId)).then((result) => {
      if (live && result) setSchema(result.content)
    })
    return () => {
      live = false
    }
  }, [projectId, revision, track])
  return (
    <div className="studio-settings">
      <form
        className="stack"
        key={revision}
        hidden={section === 'archive'}
        onSubmit={async (e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const patch =
            section === 'rules'
              ? {
                  purpose: form.get('purpose'),
                  schema: form.get('schema'),
                }
              : {
                  autoIngest: form.has('autoIngest'),
                  vectorSearch: form.has('vectorSearch'),
                  historyDepth: Number(form.get('historyDepth')),
                  contextTokens: Number(form.get('contextTokens')),
                }
          setBusy(true)
          const result = await track(() => wikiApi.settings.patch(projectId, patch), { success: '研究设置已保存' })
          if (result) await onRefresh()
          setBusy(false)
        }}
      >
        <fieldset hidden={section !== 'retrieval'} disabled={section !== 'retrieval'}>
          <p className="muted">控制 Wiki 如何处理资料，以及研究问答可以参考的内容量。</p>
          <label className="setting">
            <span>
              自动编译<small>来源新增资料时自动排队生成知识页。关闭后，可在「来源」手动编译。</small>
            </span>
            <input role="switch" type="checkbox" name="autoIngest" defaultChecked={!!settings.autoIngest} />
          </label>
          <label className="setting">
            <span>
              向量检索
              <small>编译时为新页面建立向量索引，检索时寻找语义相近的页面。关闭后仍有关键词和关联检索。</small>
            </span>
            <input role="switch" type="checkbox" name="vectorSearch" defaultChecked={!!settings.vectorSearch} />
          </label>
          <div className="pair">
            <label>
              上下文预算（tokens）
              <input
                name="contextTokens"
                type="number"
                required
                min={4000}
                max={1000000}
                defaultValue={Number(settings.contextTokens)}
              />
              <small>
                决定研究问答可引用的页面篇幅，建议从 32,000 开始。填 4,000–1,000,000，并为回答预留模型上下文空间。
              </small>
            </label>
            <label>
              历史消息数
              <input
                name="historyDepth"
                type="number"
                required
                min={2}
                max={40}
                defaultValue={Number(settings.historyDepth)}
              />
              <small>研究问答参考的最近消息数，含本次提问。可填 2–40。「仅原始资料」模式忽略历史消息。</small>
            </label>
          </div>
          <p className="provider-note">
            联网检索服务 · {overview.searchProvider}。用于查找外部网页，与大语言模型分开配置。可在后端的
            SEARCH_PROVIDER 中更改。
          </p>
        </fieldset>
        <fieldset hidden={section !== 'rules'} disabled={section !== 'rules'}>
          <label>
            研究意图 · purpose.md
            <small>写明研究目标、范围和待验证的问题，供模型编译资料和回答问题时参考。</small>
            <textarea name="purpose" required rows={6} defaultValue={overview.purpose} />
          </label>
          {schema !== undefined && (
            <label>
              页面规则 · schema.md
              <small>定义页面类型、目录和引用约定。修改会影响之后的模型编译，已有页面保持原样。</small>
              <textarea name="schema" required rows={8} defaultValue={schema} />
            </label>
          )}
        </fieldset>
        <div className="actions">
          <button className="btn primary" disabled={busy || (section === 'rules' && schema === undefined)}>
            保存设置
          </button>
        </div>
      </form>
      <div hidden={section !== 'archive'}>
        <p className="muted">
          导出项目的 Wiki
          知识页、原始资料、问答记录、规则和编译队列。模型连接与密钥保留在后端。导入会覆盖同名文件，建议先备份。
        </p>
        <div className="actions">
          <a className="btn" href={wikiApi.exportUrl(projectId)}>
            <Download />
            导出 Wiki
          </a>
          <label className="btn">
            <Upload />
            导入归档
            <input
              type="file"
              hidden
              accept=".zip"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file || !confirm('将归档导入本项目？同名文件会被覆盖，请先导出备份。')) return
                setBusy(true)
                const result = await track(() => wikiApi.importZip(projectId, file), { success: '归档已导入' })
                setBusy(false)
                if (result) {
                  await onRefresh()
                  setRevision((n) => n + 1)
                }
              }}
            />
          </label>
        </div>
      </div>
    </div>
  )
}
