import { Link } from 'react-router'
import { ArrowUpRight } from 'lucide-react'

const guides = [
  [
    '选择项目',
    '/',
    '进入应用后先选择已有项目，或新建一个项目。进入项目后，左侧才会显示该项目的知识上传、知识库问答与深度思考与研究。',
  ],
  [
    '整理资料',
    '/frame2688',
    '上传资料或粘贴网页地址后，可在项目资料中查看解析进度。工作台设置中的自动同步会将新资料复制到 Wiki，已有资料可在来源页手动导入。',
  ],
  [
    '核对答案',
    '/frame21123',
    '输入问题，点击回答下方的引用查看原文。用 Ctrl K 或 ⌘ K 直接检索当前项目的资料片段。',
  ],
  [
    '建立知识库',
    '/frame21608?tab=sources',
    '在来源页上传或导入资料，编译后打开知识树，查看关联、反向链接与来源。仅原始资料模式可跳过 Wiki 页面，直接检索原件。',
  ],
  [
    '研究与审阅',
    '/frame21608?tab=research',
    '从图谱缺口发起研究，或输入具体问题。可选择仅使用项目资料，或通过联网搜索补充证据。结果保存为问题页，质检与审阅帮助定位断链和冲突。',
  ],
  [
    '管理工作区设置',
    '/',
    '从「工作台设置 → 模型设置」或研究区顶部进入，选择服务商，填写密钥并挑选参考模型。测试连接后保存，可分别指定问答、编译和研究模型。编译与检索、研究规则及 Wiki 迁移在对应分类中管理。',
  ],
]
export default function Guide() {
  return (
    <div className="page guide">
      <h1>使用指南</h1>
      {guides.map(([title, url, text]) => (
        <Link key={title} className="surface" to={url}>
          <h3 className="line">
            {title}
            <ArrowUpRight />
          </h3>
          <p>{text}</p>
        </Link>
      ))}
    </div>
  )
}
