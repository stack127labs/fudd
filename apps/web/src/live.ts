/** The parts of the browser this needs; a test passes its own. */
export interface LiveEnv {
  document: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>
  EventSource: new (url: string) => EventSource
  setTimeout: (fn: () => void, ms: number) => unknown
  clearTimeout: (id: never) => void
}

/** The browser reconnects by itself after a dropped connection, but not after a refusal. */
export const RETRY_MS = 10_000
/** The server sends something every 25 seconds. This long without a word means the connection is dead. */
export const SILENCE_MS = 60_000

/**
 * Live updates. Keeps one connection to `GET /api/events` open while the page is visible
 * and calls `onChange` when any app (web, Android or MCP) changes the data, and every
 * time the connection opens, because changes made before that were missed.
 * Failures are silent: the next successful connection reloads everything.
 * Returns the function that stops it.
 */
export function followChanges(onChange: () => void, env: LiveEnv = globalThis as unknown as LiveEnv): () => void {
  const CLOSED = 2
  let source: EventSource | null = null
  let retry: unknown = null
  let silence: unknown = null
  let stopped = false

  const close = () => {
    if (retry !== null) env.clearTimeout(retry as never)
    if (silence !== null) env.clearTimeout(silence as never)
    retry = null
    silence = null
    source?.close()
    source = null
  }

  /** Something arrived (or a connection was just started): wait a full minute again. */
  const heard = () => {
    if (silence !== null) env.clearTimeout(silence as never)
    silence = env.setTimeout(() => {
      silence = null
      close()
      open()
    }, SILENCE_MS)
  }

  function open(): void {
    if (stopped || source || env.document.visibilityState === 'hidden') return
    const s = new env.EventSource('/api/events')
    source = s
    heard()
    const on = (name: string, fn: () => void) =>
      s.addEventListener(name, () => {
        if (source !== s) return
        heard()
        fn()
      })
    on('ready', onChange)
    on('changed', onChange)
    on('ping', () => {})
    s.onerror = () => {
      if (source !== s || s.readyState !== CLOSED) return
      close()
      retry = env.setTimeout(() => {
        retry = null
        open()
      }, RETRY_MS)
    }
  }

  const onVisibility = () => (env.document.visibilityState === 'hidden' ? close() : open())
  env.document.addEventListener('visibilitychange', onVisibility)
  open()

  return () => {
    stopped = true
    env.document.removeEventListener('visibilitychange', onVisibility)
    close()
  }
}
