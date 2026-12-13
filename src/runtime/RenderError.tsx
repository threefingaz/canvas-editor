import { Component, type ErrorInfo, type ReactNode } from 'react'
import { markError } from './marks.ts'
import { onChange } from './on-change.ts'
import { controls } from './page.ts'
import { stateText } from './state.ts'

// The frame has no editor styles and no Tailwind, thus the message has inline
// styles only. No `100vh` here: the frame takes the height of its document,
// and a document that grows with its frame grows with no end.
const messageStyle = {
  boxSizing: 'border-box',
  margin: 0,
  padding: 24,
  fontFamily: 'system-ui, sans-serif',
  fontSize: 14,
  lineHeight: 1.5,
  color: '#7f1d1d',
  background: '#fef2f2',
} as const

const detailStyle = {
  margin: '12px 0 0',
  whiteSpace: 'pre-wrap',
  // A long address of a stack breaks, thus a narrow frame shows it whole.
  overflowWrap: 'anywhere',
  fontFamily: 'ui-monospace, monospace',
  fontSize: 12,
} as const

// A message in place of a screen that failed.
function FrameMessage({ title, detail }: { title: string; detail?: string }) {
  return (
    <div role="alert" data-frame-message="" style={messageStyle}>
      <strong>{title}</strong>
      {detail ? <pre style={detailStyle}>{detail}</pre> : null}
    </div>
  )
}

type Props = { screen: string; children: ReactNode }
// `failed` and not the error itself says that there is an error: a screen can
// throw `null` or `undefined` too.
type State = { failed: false } | { failed: true; error: unknown }

// The short text of an error: its message, for the Issues list. It is never
// empty: an issue needs a text.
function errorText(error: unknown): string {
  let text: string
  try {
    text = error instanceof Error ? error.message || error.name : String(error)
  } catch {
    // A value with no text form: a symbol is fine, an object with no
    // prototype (`Object.create(null)`) throws.
    text = Object.prototype.toString.call(error)
  }
  return text.trim() === '' ? 'The screen failed with no message' : text
}

// Catches an error when the screen loads or renders, and shows its text in the
// frame in place of the screen. While it shows the error, the root element of
// the frame document has the error text in `data-canvas-error`; when the
// screen renders, the attribute goes. A new value of a control (one of the shell
// of the app, the way back of the browser) renders the screen again: it can work
// there.
export class RenderError extends Component<Props, State> {
  state: State = { failed: false }
  private retry = () => {}
  private unsubscribe = () => {}

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, error }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(`The screen "${this.props.screen}" failed`, error, info.componentStack)
    // From the values that the screen failed with. The controls that go with
    // the screen change no value.
    this.retry = onChange(
      () => stateText(controls.state()),
      () => {
        // One time: a screen that works again needs no more of it, and one that
        // fails again comes here again.
        this.retry = () => {}
        this.setState({ failed: false })
      },
    )
  }

  componentDidMount() {
    this.markError()
    this.unsubscribe = controls.subscribe(() => this.retry())
  }

  componentDidUpdate() {
    this.markError()
  }

  componentWillUnmount() {
    this.unsubscribe()
    markError(document.documentElement, null)
  }

  private markError() {
    const state = this.state
    markError(document.documentElement, state.failed ? errorText(state.error) : null)
  }

  render() {
    const state = this.state
    if (!state.failed) return this.props.children
    const { error } = state
    const detail = error instanceof Error ? error.stack || errorText(error) : errorText(error)
    return <FrameMessage title={`The screen "${this.props.screen}" failed`} detail={detail} />
  }
}
