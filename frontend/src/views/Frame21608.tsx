import { useSpace } from '@/components/useSpace'
import KnowledgeStudio from '@/components/studio/KnowledgeStudio'

export default function Studio() {
  const { project } = useSpace()
  return <KnowledgeStudio projectId={project.id} />
}
