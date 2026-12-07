import { useProjectStore } from '@/stores'
import { ProjectLibraryScreen } from '@/features/projects/ProjectLibraryScreen'
import { WorkspaceShell } from '@/features/workspace/WorkspaceShell'

export function AppRouter() {
  const view = useProjectStore((s) => s.view)
  return view === 'workspace' ? <WorkspaceShell /> : <ProjectLibraryScreen />
}
