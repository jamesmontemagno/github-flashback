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
  resetKey: string | undefined
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.resetKey ? null : { error: null, resetKey: props.resetKey }
  }

  componentDidCatch(error: Error, info: ReactErrorInfo) {
    console.error('Flashback UI error:', error, info.componentStack)
  }

  reset = () => this.setState({ error: null })

  render() {
    const { error } = this.state
    return error ? this.props.fallback(this.reset, error) : this.props.children
  }
}
