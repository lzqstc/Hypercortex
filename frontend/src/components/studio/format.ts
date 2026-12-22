export const TYPE_LABELS: Record<string, string> = {
  entity: '实体',
  concept: '概念',
  source: '来源',
  query: '问题',
  comparison: '对比',
  synthesis: '综合',
  thesis: '论点',
  methodology: '方法',
  finding: '发现',
  decision: '决策',
  process: '流程',
  metric: '指标',
  author: '作者',
  other: '其他',
}

export const typeLabel = (type: string) => TYPE_LABELS[type] || type || '未分类'

export const formatSize = (size: number) => {
  if (size >= 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`
  if (size >= 1024) return `${Math.round(size / 1024)} KB`
  return `${size} B`
}

export const formatTime = (iso?: string) => {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = Date.now()
  const diff = now - date.getTime()
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

export const shortPath = (path: string) => {
  const normalized = (path || '').replace(/\\/g, '/')
  const index = normalized.indexOf('wiki/')
  return index >= 0 ? normalized.slice(index) : normalized
}

export const STATUS_LABELS: Record<string, string> = {
  queued: '排队中',
  running: '编译中',
  done: '已完成',
  error: '失败',
  cancelled: '已取消',
}
