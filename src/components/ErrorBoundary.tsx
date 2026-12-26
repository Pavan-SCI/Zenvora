import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application Error:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="container" style={{ padding: '120px 0', textAlign: 'center' }}>
          <h1 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: '42px', color: '#0f3d33' }}>
            Something went quietly sideways.
          </h1>
          <p style={{ marginTop: '14px', color: '#46584d', fontSize: '15px' }}>
            Please refresh the page to continue exploring Zenvora.
          </p>
          <button
            type="button"
            className="button button-green"
            style={{ marginTop: '24px' }}
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
        </main>
      )
    }
    return this.props.children
  }
}
