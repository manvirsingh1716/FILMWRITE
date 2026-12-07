import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  override render(): ReactNode {
    if (this.state.error != null) {
      return (
        <div
          style={{
            padding: '2rem',
            fontFamily: 'monospace',
            fontSize: '13px',
            color: '#dc2626',
            whiteSpace: 'pre-wrap',
            overflow: 'auto',
            height: '100vh',
            boxSizing: 'border-box',
          }}
        >
          <h2 style={{ color: '#1c1917', marginBottom: '1rem' }}>Something crashed</h2>
          <div style={{ marginBottom: '1rem', fontWeight: 'bold' }}>
            {this.state.error.message}
          </div>
          <div style={{ color: '#57534e' }}>{this.state.error.stack}</div>
        </div>
      )
    }
    return this.props.children
  }
}
