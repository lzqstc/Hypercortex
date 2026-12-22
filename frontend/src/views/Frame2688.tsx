import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  CloudUpload,
  Download,
  FileText,
  Link2,
  LoaderCircle,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { Link } from 'react-router'
import { api, type DocumentItem } from '@/services/api'
import { useFeedback } from '@/components/useFeedback'
import { useSpace } from '@/components/useSpace'
import { formatTime } from '@/components/studio/format'

const status: Record<string, string> = {
  queued: '排队中',
  pending: '等待解析',
  processing: '解析中',
  completed: '已索引',
  duplicate: '重复资料',
  failed: '解析失败',
  error: '失败',
}
const active = (item: DocumentItem) => ['queued', 'pending', 'processing'].includes(item.status)

export function DocumentRows({ docs, remove }: { docs: DocumentItem[]; remove?: (doc: DocumentItem) => void }) {
  return docs.map((doc) => (
    <div className="doc-row" key={doc.id}>
      <FileText />
      <div className="doc-name">
        <strong title={doc.filename}>{doc.filename}</strong>
        <small>
          {doc.kind === 'url' ? '网页' : Math.ceil(doc.size / 1024) + ' KB'} · {doc.chunks} 个片段
        </small>
        {doc.error && <small className="error">{doc.error}</small>}
      </div>
      <time>{formatTime(doc.createdAt)}</time>
      <span className={'state ' + doc.status}>
        {status[doc.status] || doc.status}
        {active(doc) && ' ' + doc.progress + '%'}
      </span>
      {doc.downloadUrl && (
        <a className="icon" aria-label={'下载 ' + doc.filename} href={doc.downloadUrl} download>
          <Download />
        </a>
      )}
      {remove && (
        <button
          className="icon remove"
          disabled={active(doc)}
          aria-label={'删除 ' + doc.filename}
          onClick={() => remove(doc)}
        >
          <Trash2 />
        </button>
      )}
    </div>
  ))
}

export default function Library() {
  const { project, refresh } = useSpace()
  const { track, notify } = useFeedback()
  const [docs, setDocs] = useState<DocumentItem[]>([])
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [link, setLink] = useState('')
  const [web, setWeb] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let timer: number
    let live = true
    async function load() {
      const result = await track(() => api.documents.list(project.id))
      if (!live || !result) return
      setDocs(result.items)
      if (result.items.some(active)) timer = window.setTimeout(load, 1700)
      else if (revision) void refresh()
    }
    void load()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [project.id, revision, refresh, track])
  async function upload(files?: File[]) {
    if (busy || (files && !files.length)) return
    if (files && files.length > 20) return notify('每次最多上传 20 份资料', 'error')
    setBusy(true)
    const result = await track(
      () => (files ? api.uploads.create(files, project.id) : api.uploads.url(link.trim(), project.id)),
      { success: '已加入解析队列' },
    )
    setBusy(false)
    if (result) {
      setLink('')
      setWeb(false)
      setRevision((r) => r + 1)
    }
  }
  const remove = async (doc: DocumentItem) => {
    if (!confirm('删除「' + doc.filename + '」及检索索引？Wiki 中已保存的来源副本会保留。')) return
    if (await track(() => api.documents.remove(doc.id), { success: '资料已删除' })) setRevision((r) => r + 1)
  }
  const visible = docs.filter((doc) => doc.filename.toLowerCase().includes(filter.toLowerCase().trim()))
  return (
    <div className="page">
      <header className="line">
        <h1>知识上传</h1>
        <Link className="btn" to="/frame21123">
          进入问答
          <ArrowUpRight />
        </Link>
      </header>
      <p className="muted">将文件或网页添加到「{project.name}」，解析完成后即可检索原文。</p>
      <section
        className={'dropzone' + (dragging ? ' dragging' : '')}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          void upload(Array.from(e.dataTransfer.files))
        }}
      >
        {busy ? <LoaderCircle className="spin" /> : <CloudUpload />}
        <h3>{busy ? '正在提交资料…' : '拖放文件到这里'}</h3>
        <p>支持 PDF、Word、PPT、Excel、Markdown、文本和网页等格式</p>
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept=".pdf,.docx,.pptx,.xls,.xlsx,.txt,.csv,.md,.markdown,.html,.htm,.mhtml,.json"
          onChange={(e) => {
            void upload(Array.from(e.target.files || []))
            e.target.value = ''
          }}
        />
        <div className="actions">
          <button className="btn primary" disabled={busy} onClick={() => input.current?.click()}>
            选择文件
          </button>
          <button className="btn" disabled={busy} onClick={() => setWeb(!web)}>
            {web ? <X /> : <Link2 />}导入网页
          </button>
        </div>
        {web && (
          <form
            className="url"
            onSubmit={(e) => {
              e.preventDefault()
              void upload()
            }}
          >
            <input
              autoFocus
              type="url"
              aria-label="网页地址"
              required
              placeholder="https://…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
            <button className="btn primary" disabled={busy}>
              导入
            </button>
          </form>
        )}
      </section>
      <header className="line section-head">
        <h2>
          项目资料 <span className="count">{docs.length}</span>
        </h2>
        <label className="filter">
          <Search />
          <input
            type="search"
            placeholder="筛选资料"
            aria-label="筛选资料"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
      </header>
      <section className="surface">
        <DocumentRows docs={visible} remove={remove} />
        {!visible.length && <p className="empty-upload">{filter ? '没有匹配的资料' : '尚未添加资料'}</p>}
      </section>
    </div>
  )
}
