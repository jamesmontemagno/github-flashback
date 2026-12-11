import { Component } from 'react'
import type { ErrorInfo as ReactErrorInfo, ReactNode } from 'react'

interface Props {
  /** Rendered when a child throws. Receives a reset callback. */
  fallback: (reset: () => void, error: Error) => ReactNode
  /** Changing this value clears a previous error (e.g. navigation to another route). */
  resetKey?: string
  children: ReactNode
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ReactErrorInfo) {
    console.error('Flashback UI error:', error, info.componentStack)
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  reset = () => this.setState({ error: null })

  render() {
    const { error } = this.state
    return error ? this.props.fallback(this.reset, error) : this.props.children
  }
}
