import type { RecentProject } from '@framewright/shared-contracts'
import { useOpenProject, useRemoveFromRecent } from './hooks'

interface Props {
  projects: RecentProject[]
}

export function RecentProjectsList({ projects }: Props) {
  const openMutation = useOpenProject()
  const removeMutation = useRemoveFromRecent()

  if (projects.length === 0) {
    return (
      <div
        style={{
          textAlign: 'center',
          padding: '3rem 1rem',
          color: 'var(--color-text-muted)',
          fontSize: '0.875rem',
        }}
      >
        No recent projects. Create a new project to get started.
      </div>
    )
  }

  return (
    <ul
      style={{
        listStyle: 'none',
        margin: 0,
        padding: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.25rem',
      }}
      aria-label="Recent projects"
    >
      {projects.map((project) => (
        <li
          key={project.id}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-md)',
            cursor: 'pointer',
            backgroundColor: 'var(--color-bg-secondary)',
            border: '1px solid var(--color-border-default)',
            transition: 'background-color var(--duration-fast)',
          }}
        >
          <button
            style={{
              flex: 1,
              textAlign: 'left',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 0,
            }}
            onClick={() => {
              openMutation.mutate({ path: project.path })
            }}
            disabled={openMutation.isPending}
            aria-label={`Open project ${project.name}`}
          >
            <div
              style={{
                fontWeight: 600,
                color: 'var(--color-text-primary)',
                marginBottom: '0.25rem',
              }}
            >
              {project.name}
            </div>
            <div
              style={{
                fontSize: '0.75rem',
                color: 'var(--color-text-muted)',
                fontFamily: 'var(--font-family-mono)',
              }}
            >
              {project.path}
            </div>
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              removeMutation.mutate({ path: project.path })
            }}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--color-text-muted)',
              padding: '0.25rem',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.75rem',
            }}
            aria-label={`Remove ${project.name} from recent projects`}
            title="Remove from recents"
          >
            ✕
          </button>
        </li>
      ))}
    </ul>
  )
}
