import { getActiveEditor } from '@/features/screenplay/editorRegistry'
import { useEditorInstance, useScenes } from '@/features/screenplay'
import { useProjectStore } from '@/stores'

/**
 * Sidebar panel listing all scenes. Click to jump.
 */
export function SceneNavigatorPanel() {
  const editor = useEditorInstance()
  const scenes = useScenes(editor)
  const { activeSceneId, setActiveSceneId } = useProjectStore()

  if (scenes.length === 0) {
    return (
      <div
        style={{
          padding: '1rem 0.75rem',
          fontSize: '0.75rem',
          color: 'var(--color-text-muted)',
          textAlign: 'center',
        }}
      >
        No scenes yet. Start a scene heading with INT. or EXT.
      </div>
    )
  }

  const jumpTo = (pos: number, sceneId: string) => {
    const e = getActiveEditor() ?? editor
    if (e == null) return
    // Place cursor at the start of the scene heading's content
    e.chain()
      .focus()
      .setTextSelection(pos + 1)
      .scrollIntoView()
      .run()
    setActiveSceneId(sceneId)
  }

  return (
    <div
      style={{ padding: '0.375rem 0.5rem', overflowY: 'auto' }}
      role="listbox"
      aria-label="Scenes"
    >
      {scenes.map((scene) => (
        <div
          key={scene.sceneId}
          className="scene-nav-item"
          role="option"
          aria-selected={activeSceneId === scene.sceneId}
          data-active={activeSceneId === scene.sceneId}
          onClick={() => {
            jumpTo(scene.pos, scene.sceneId)
          }}
          title={scene.heading}
        >
          <span className="scene-nav-index">{scene.index}</span>
          {scene.heading}
        </div>
      ))}
    </div>
  )
}
