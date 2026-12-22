import { useEffect, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { useFeedback } from '@/components/useFeedback'
import { wikiApi, type WikiOverview } from './wikiApi'

export default function StudioSettings({
  projectId,
  overview,
  onRefresh,
}: {
  projectId: string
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
    <div className="hc-studio__panel">
      <div className="studio-settings">
        <h2>研究设置</h2>
        <p className="muted">
          {overview.project.name} · {overview.llm.available ? overview.llm.model : '本地抽取模式'} ·{' '}
          {overview.searchProvider} 检索
        </p>
        <form
          className="stack"
          key={revision}
          onSubmit={async (e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            setBusy(true)
            const result = await track(
              () =>
                wikiApi.settings.patch(projectId, {
                  autoIngest: form.has('autoIngest'),
                  vectorSearch: form.has('vectorSearch'),
                  historyDepth: Number(form.get('historyDepth')),
                  contextTokens: Number(form.get('contextTokens')),
                  chatModel: String(form.get('chatModel')).trim(),
                  ingestModel: String(form.get('ingestModel')).trim(),
                  purpose: form.get('purpose'),
                  schema: form.get('schema'),
                }),
              { success: '研究设置已保存' },
            )
            setBusy(false)
            if (result) onRefresh()
          }}
        >
          <label className="setting">
            <span>
              自动编译<small>添加到 Wiki 来源的资料自动进入编译队列。</small>
            </span>
            <input type="checkbox" name="autoIngest" defaultChecked={!!settings.autoIngest} />
          </label>
          <label className="setting">
            <span>
              向量检索<small>编译时建立向量索引，搜索时合并语义相近的页面。</small>
            </span>
            <input type="checkbox" name="vectorSearch" defaultChecked={!!settings.vectorSearch} />
          </label>
          <div className="pair">
            <label>
              问答模型
              <input
                name="chatModel"
                maxLength={120}
                defaultValue={String(settings.chatModel || '')}
                placeholder="使用后端默认模型"
              />
            </label>
            <label>
              编译模型
              <input
                name="ingestModel"
                maxLength={120}
                defaultValue={String(settings.ingestModel || '')}
                placeholder="使用后端默认模型"
              />
            </label>
          </div>
          {!overview.llm.available && (
            <small>在 backend/.env 配置 LLM_PROVIDER、服务地址和凭据后，模型设置生效。</small>
          )}
          <div className="pair">
            <label>
              上下文预算（tokens）
              <input
                type="number"
                name="contextTokens"
                required
                min={4000}
                max={1000000}
                defaultValue={Number(settings.contextTokens)}
              />
            </label>
            <label>
              历史消息数
              <input
                type="number"
                name="historyDepth"
                required
                min={2}
                max={40}
                defaultValue={Number(settings.historyDepth)}
              />
            </label>
          </div>
          <label>
            研究意图 · purpose.md
            <textarea name="purpose" required rows={7} defaultValue={overview.purpose} />
          </label>
          {schema !== undefined && (
            <label>
              页面规则 · schema.md
              <textarea name="schema" required rows={9} defaultValue={schema} />
            </label>
          )}
          <div className="actions">
            <button className="btn primary" disabled={busy || schema === undefined}>
              保存设置
            </button>
          </div>
        </form>
        <h3>迁移工作区</h3>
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
