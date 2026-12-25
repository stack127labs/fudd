import { beforeEach, describe, expect, it } from 'vitest'
import { followChanges, RETRY_MS, SILENCE_MS, type LiveEnv } from './live'

class FakeSource {
  static all: FakeSource[] = []
  readyState = 0
  closed = false
  onerror: (() => void) | null = null
  private handlers = new Map<string, () => void>()
  constructor(public url: string) {
    FakeSource.all.push(this)
  }
  addEventListener(name: string, fn: () => void) {
    this.handlers.set(name, fn)
  }
  close() {
    this.closed = true
    this.readyState = 2
  }
  emit(name: string) {
    this.handlers.get(name)?.()
  }
  /** The server refused (for example 401 or 502): the browser gives up. */
  refuse() {
    this.readyState = 2
    this.onerror?.()
  }
  /** The connection dropped: the browser is reconnecting by itself. */
  drop() {
    this.readyState = 0
    this.onerror?.()
  }
}

function fakeEnv() {
  let visible: () => void = () => {}
  const timers: { fn: () => void; ms: number; live: boolean }[] = []
  const doc = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (_: string, fn: () => void) => {
      visible = fn
    },
    removeEventListener: () => {
      visible = () => {}
    },
  }
  const env = {
    document: doc,
    EventSource: FakeSource,
    setTimeout: (fn: () => void, ms: number) => timers.push({ fn, ms, live: true }),
    clearTimeout: (id: number) => {
      timers[id - 1]!.live = false
    },
  } as unknown as LiveEnv
  const show = (state: DocumentVisibilityState) => {
    doc.visibilityState = state
    visible()
  }
  /** Timers still waiting, by their delay. */
  const waiting = (ms: number) => timers.filter((t) => t.live && t.ms === ms)
  /** Lets the one waiting timer of this delay run out. */
  const fire = (ms: number) => {
    const [timer, ...rest] = waiting(ms)
    expect(rest.length).toBe(0)
    timer!.live = false
    timer!.fn()
  }
  return { env, show, waiting, fire }
}

const last = () => FakeSource.all[FakeSource.all.length - 1]!
const openCount = () => FakeSource.all.filter((s) => !s.closed).length

beforeEach(() => {
  FakeSource.all = []
})

describe('followChanges', () => {
  it('reloads on every change', () => {
    const { env } = fakeEnv()
    let reloads = 0
    followChanges(() => reloads++, env)
    expect(last().url).toBe('/api/events')
    last().emit('changed')
    last().emit('changed')
    expect(reloads).toBe(2)
  })

  it('reloads every time the connection opens, because changes before that were missed', () => {
    const { env } = fakeEnv()
    let reloads = 0
    followChanges(() => reloads++, env)
    last().emit('ready')
    expect(reloads).toBe(1)
    last().drop()
    expect(FakeSource.all.length).toBe(1)
    last().emit('ready')
    expect(reloads).toBe(2)
  })

  it('a first connection that was refused still reloads once it gets through', () => {
    const { env, waiting, fire } = fakeEnv()
    let reloads = 0
    followChanges(() => reloads++, env)
    // The page loaded its data, the stream was refused, and another app wrote meanwhile.
    last().refuse()
    expect(openCount()).toBe(0)
    expect(waiting(RETRY_MS).length).toBe(1)
    expect(waiting(SILENCE_MS).length).toBe(0)
    fire(RETRY_MS)
    expect(openCount()).toBe(1)
    last().emit('ready')
    expect(reloads).toBe(1)
  })

  it('replaces a connection that has gone silent for a minute', () => {
    const { env, waiting, fire } = fakeEnv()
    let reloads = 0
    followChanges(() => reloads++, env)
    const first = last()
    first.emit('ready')
    // Every event, the server's ping included, starts the minute again.
    first.emit('ping')
    first.emit('changed')
    expect(waiting(SILENCE_MS).length).toBe(1)
    expect(reloads).toBe(2)

    fire(SILENCE_MS)
    expect(first.closed).toBe(true)
    expect(openCount()).toBe(1)
    expect(waiting(SILENCE_MS).length).toBe(1)
    // Anything the dead connection still delivers is ignored.
    first.emit('changed')
    expect(reloads).toBe(2)
    last().emit('ready')
    expect(reloads).toBe(3)
  })

  it('gives up on a connection that never opens and tries a new one', () => {
    const { env, fire } = fakeEnv()
    followChanges(() => {}, env)
    const first = last()
    fire(SILENCE_MS)
    expect(first.closed).toBe(true)
    expect(openCount()).toBe(1)
    expect(last()).not.toBe(first)
  })

  it('disconnects while the page is hidden and reloads when it is back', () => {
    const { env, show, waiting } = fakeEnv()
    let reloads = 0
    followChanges(() => reloads++, env)
    last().emit('ready')
    show('hidden')
    expect(openCount()).toBe(0)
    expect(waiting(SILENCE_MS).length).toBe(0)
    show('visible')
    expect(openCount()).toBe(1)
    last().emit('ready')
    expect(reloads).toBe(2)
  })

  it('does not connect while hidden, and a waiting retry is dropped when the page hides', () => {
    const { env, show, waiting } = fakeEnv()
    followChanges(() => {}, env)
    last().refuse()
    show('hidden')
    expect(waiting(RETRY_MS).length).toBe(0)
    expect(openCount()).toBe(0)
    show('visible')
    expect(openCount()).toBe(1)
  })

  it('stops for good', () => {
    const { env, show, waiting } = fakeEnv()
    const stop = followChanges(() => {}, env)
    const first = last()
    stop()
    expect(first.closed).toBe(true)
    expect(waiting(SILENCE_MS).length + waiting(RETRY_MS).length).toBe(0)
    show('visible')
    expect(openCount()).toBe(0)
  })
})
