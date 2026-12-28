import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { wikiApi, type ModelConfig, type ModelDraft, type ModelProfile, type ModelTest } from './wikiApi'
import { Spinner } from './ui'

const roles = [
  ['chatModel', '问答模型', '知识库问答与研究区对话。适合选择响应快的模型。'],
  ['ingestModel', '编译模型', '分析原始资料并写入知识页。建议选择擅长长文本与结构化输出的模型。'],
  ['researchModel', '研究模型', '规划联网检索词，综合本地或网页证据。建议选择擅长推理的模型。'],
] as const

function toDraft(p: ModelProfile): ModelDraft {
  const { hasKey, ...rest } = p
  return { ...rest, keepKey: hasKey, apiKey: '' }
}

interface Props {
  projectId: string
  onSaved: () => Promise<void>
  onDirty: (dirty: boolean) => void
  onBusy: (saving: boolean) => void
}

export default function ModelSettings(props: Props) {
  const [config, setConfig] = useState<ModelConfig>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let live = true
    wikiApi.models
      .get(props.projectId)
      .then((data) => {
        if (live) setConfig(data)
      })
      .catch((e) => {
        if (live) setError(e.message)
      })
    return () => {
      live = false
    }
  }, [props.projectId, retry])
  if (!config)
    return error ? (
      <button
        className="error retry"
        onClick={() => {
          setRetry((n) => n + 1)
          setError('')
        }}
      >
        {error} · 重试
      </button>
    ) : (
      <Spinner label="读取模型配置…" />
    )
  return <ModelForm {...props} config={config} />
}

function ModelForm({ projectId, config, onSaved, onDirty, onBusy }: Props & { config: ModelConfig }) {
  const [saved, setSaved] = useState(config.profile)
  const [draft, setDraft] = useState(() => toDraft(saved))
  const [showKey, setShowKey] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [fetched, setFetched] = useState<string[]>([])
  const [results, setResults] = useState<ModelTest[]>([])
  const provider = config.providers.find((item) => item.id === draft.provider)!
  const system = draft.provider === 'system'
  const direct = !system && draft.provider !== 'none'
  const enabled = direct || (system && config.system.available)
  const optional = ['ollama', 'custom'].includes(draft.provider)
  const overrideCount = roles.filter(([key]) => draft[key]).length
  const defaultName = system ? config.system.model : draft.model
  const references = provider.models || []
  const models = [...new Set([...references.map(([id]) => id), ...fetched])]
  const sameConnection =
    saved.provider === draft.provider && saved.baseUrl === draft.baseUrl.trim().replace(/\/+$/, '')
  const hasSavedKey = sameConnection && saved.hasKey
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(saved))
  const update = (patch: Partial<ModelDraft>) => {
    const next = { ...draft, ...patch }
    setDraft(next)
    onDirty(JSON.stringify(next) !== JSON.stringify(toDraft(saved)))
    setError('')
    setNotice('')
    setResults([])
    if (patch.baseUrl !== undefined || patch.apiKey !== undefined || patch.provider !== undefined) setFetched([])
  }
  const choose = (id: string) => {
    if (id === draft.provider) return
    const option = config.providers.find((item) => item.id === id)!
    setShowKey(false)
    update(
      saved.provider === id
        ? toDraft(saved)
        : {
            provider: id,
            model: option.models?.[0]?.[0] || '',
            baseUrl: option.url || '',
            chatModel: '',
            ingestModel: '',
            researchModel: '',
            apiKey: '',
            keepKey: false,
            timeoutSeconds: null,
          },
    )
  }
  const run = async (action: 'test' | 'list' | 'save') => {
    if (busy) return
    setBusy(action)
    onBusy(action === 'save')
    setNotice('')
    setError('')
    setResults([])
    const payload = { ...draft, keepKey: hasSavedKey && draft.keepKey && !draft.apiKey.trim() }
    try {
      if (action === 'save') {
        const data = await wikiApi.models.save(projectId, payload)
        setSaved(data.profile)
        setDraft(toDraft(data.profile))
        setShowKey(false)
        onDirty(false)
        setNotice('模型设置已保存，后续请求将使用新配置。')
        void onSaved()
      } else if (action === 'list') {
        const { items } = await wikiApi.models.list(projectId, payload)
        setFetched(items)
        setNotice(
          items.length
            ? '已读取 ' + items.length + ' 个模型。请选择支持对话的模型。'
            : '未发现模型，请检查服务或手动输入 ID。',
        )
      } else {
        setResults((await wikiApi.models.test(projectId, payload)).items)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '请求失败，请检查服务配置。')
    } finally {
      setBusy('')
      onBusy(false)
    }
  }

  return (
    <form
      className="model-form"
      onSubmit={(e) => {
        e.preventDefault()
        void run('save')
      }}
    >
      <fieldset disabled={!!busy}>
        <legend>
          大语言模型服务 <span>LLM</span>
        </legend>
        <small>为当前项目选择服务。云端模型会接收与任务相关的资料片段和问题。</small>
        <div className="provider-grid" role="group" aria-label="模型服务商">
          {config.providers.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={draft.provider === item.id}
              onClick={() => choose(item.id)}
            >
              {item.name}
              {draft.provider === item.id && <Check />}
            </button>
          ))}
        </div>
        <div className="provider-note">
          <div>
            {provider.hint}{' '}
            {provider.docs && (
              <a href={provider.docs} target="_blank" rel="noreferrer">
                官方文档
                <ArrowUpRight />
              </a>
            )}
          </div>
          {system && (
            <strong>
              {config.system.available
                ? '后端默认模型 · ' + config.system.provider + ' / ' + config.system.model
                : '后端未启用 LLM，当前使用本地原文抽取。'}
            </strong>
          )}
          {!enabled && <p>问答返回资料摘录，编译提取高频概念，研究页汇集证据。向量检索与联网搜索单独配置。</p>}
        </div>

        {direct && (
          <>
            <div className="connection-fields">
              <label>
                服务地址 <span>Base URL</span>
                <input
                  name="baseUrl"
                  type="url"
                  value={draft.baseUrl}
                  readOnly={!provider.editable}
                  required
                  placeholder={
                    draft.provider === 'qwen'
                      ? '百炼工作空间地址，以 /compatible-mode/v1 结尾'
                      : 'https://example.com/v1'
                  }
                  onChange={(e) => update({ baseUrl: e.target.value, apiKey: '', keepKey: false })}
                />
                <small>
                  {provider.editable
                    ? '填写基础地址，后端会追加 /chat/completions。更换地址需重新输入密钥。'
                    : '已填入官方地址。使用代理或私有部署时请选择自定义兼容服务。'}
                </small>
              </label>
              <div>
                <label htmlFor="model-api-key">API 密钥 {optional && <span>可选</span>}</label>
                <div className="key-field">
                  <input
                    name="apiKey"
                    id="model-api-key"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder={
                      hasSavedKey && draft.keepKey
                        ? '已保存，留空保持不变'
                        : optional
                          ? '无鉴权时留空'
                          : '粘贴 API Key'
                    }
                    required={!optional && !(hasSavedKey && draft.keepKey)}
                    value={draft.apiKey}
                    onChange={(e) => update({ apiKey: e.target.value })}
                  />
                  <button
                    type="button"
                    className="icon"
                    aria-label={showKey ? '隐藏新密钥' : '显示新密钥'}
                    onClick={() => setShowKey(!showKey)}
                  >
                    {showKey ? <EyeOff /> : <Eye />}
                  </button>
                </div>
                <small>
                  用于验证请求。仅存于后端本机文件，不随 Wiki 导出。
                  {hasSavedKey && optional && (
                    <button
                      className="model-link"
                      type="button"
                      onClick={() => update({ apiKey: '', keepKey: !draft.keepKey })}
                    >
                      {draft.keepKey ? '移除密钥' : '撤销移除'}
                    </button>
                  )}
                </small>
              </div>
            </div>
            <div className="model-pick">
              <label htmlFor="default-model">
                默认模型 <span>Model ID</span>
              </label>
              <button type="button" className="model-link" onClick={() => void run('list')}>
                <RefreshCw className={busy === 'list' ? 'spin' : ''} />
                读取模型列表
              </button>
            </div>
            <input
              name="model"
              id="default-model"
              list="model-options"
              autoComplete="off"
              maxLength={160}
              required
              placeholder="选择下方参考模型，或输入实际模型 ID"
              value={draft.model}
              onChange={(e) => update({ model: e.target.value })}
            />
            {fetched.length > 0 && (
              <select
                aria-label="服务返回的模型"
                value={fetched.includes(draft.model) ? draft.model : ''}
                onChange={(e) => update({ model: e.target.value })}
              >
                <option value="" disabled>
                  从服务返回的 {fetched.length} 个模型中选择
                </option>
                {fetched.map((id) => (
                  <option key={id}>{id}</option>
                ))}
              </select>
            )}
            <small>未单独指定的任务会使用此模型。参考选项不代表账号已开通，实际以服务商为准。</small>
            <div className="model-options">
              {references.map(([id, hint]) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={draft.model === id}
                  onClick={() => update({ model: id })}
                >
                  <strong>{id}</strong>
                  <small>{hint}</small>
                </button>
              ))}
            </div>
          </>
        )}
        {enabled && (
          <>
            <datalist id="model-options">
              {models.map((id) => (
                <option value={id} key={id} />
              ))}
            </datalist>
            <details className="role-fields">
              <summary>
                按任务选择模型 <span>{overrideCount ? overrideCount + ' 项单独指定' : '全部跟随默认'}</span>
              </summary>
              {roles.map(([key, name, hint]) => (
                <label key={key}>
                  <div>
                    {name}
                    <small>{hint}</small>
                  </div>
                  <input
                    name={key}
                    list="model-options"
                    maxLength={160}
                    value={draft[key]}
                    placeholder={'默认 · ' + (defaultName || '待选择')}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                </label>
              ))}
              <small>
                每项留空即跟随默认模型。所有任务共用上方服务地址和密钥，编译模型仅用于新编译或重新编译。
              </small>
            </details>
            <label className="model-time">
              <div>
                请求超时（秒）<small>单次模型请求的等待时间。慢速本地模型可填 300，留空按任务使用默认值。</small>
              </div>
              <input
                type="number"
                name="timeoutSeconds"
                min={10}
                max={900}
                value={draft.timeoutSeconds ?? ''}
                placeholder="10–900"
                onChange={(e) => update({ timeoutSeconds: e.target.value ? Number(e.target.value) : null })}
              />
            </label>
          </>
        )}
        {saved.hasKey && !sameConnection && (
          <small className="error">保存后将移除原配置和旧密钥。切回原服务可恢复尚未更改的设置。</small>
        )}
      </fieldset>
      <div className="model-footer">
        <div aria-live="polite">
          {error && <div className="error">{error}</div>}
          {notice && <div className="model-ok">{notice}</div>}
          {results.map((item) => (
            <div key={item.model} className={item.ok ? 'model-ok' : 'error'}>
              {item.ok ? <CheckCircle2 /> : <TriangleAlert />} {item.model} ·{' '}
              {item.ok ? '连接成功 · ' + item.elapsedMs + ' ms' : item.error}
            </div>
          ))}
        </div>
        <div className="actions">
          <small>{enabled ? '测试会向每个不同模型发送一条短消息，可能计费。' : '当前无需发送测试请求。'}</small>
          {enabled && (
            <button className="btn" type="button" disabled={!!busy} onClick={() => void run('test')}>
              <PlugZap />
              {busy === 'test' ? '测试中…' : '测试连接'}
            </button>
          )}
          <button className="btn primary" disabled={!!busy || !dirty}>
            <ShieldCheck />
            {busy === 'save' ? '保存中…' : '保存模型设置'}
          </button>
        </div>
      </div>
    </form>
  )
}
