import { afterEach, describe, expect, it, vi } from 'vitest'

/** Контекст, у которого suspend и resume заканчиваются не сразу, как в браузере. */
class FakeContext {
  state: AudioContextState | 'interrupted' = 'running'
  onstatechange: (() => void) | null = null
  currentTime = 0
  destination = {}
  createGain = () => ({
    gain: { value: 1, setTargetAtTime() {}, setValueAtTime() {}, cancelScheduledValues() {} },
    connect() {},
  })
  private set(next: AudioContextState) {
    return new Promise<void>((done) =>
      setTimeout(() => {
        this.state = next
        this.onstatechange?.()
        done()
      }, 30),
    )
  }
  suspend = () => this.set('suspended')
  resume = () => this.set('running')
}

describe('звук после скрытия вкладки', () => {
  afterEach(() => vi.useRealTimers())

  it('быстрое скрыть-показать не оставляет игру без звука', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', FakeContext)
    vi.stubGlobal('fetch', () => new Promise(() => {}))
    const sfx = await import('./sfx')
    sfx.unlockAudio()
    const ctx = sfx.audioGraph()!.ctx as unknown as FakeContext
    sfx.suspendAudio(true)
    await vi.advanceTimersByTimeAsync(10)
    sfx.suspendAudio(false) // suspend ещё идёт
    await vi.advanceTimersByTimeAsync(1000)
    expect(ctx.state).toBe('running')
  })

  it('Safari «interrupted» — контекст будится сам, пока вкладка видна', async () => {
    vi.useFakeTimers()
    const sfx = await import('./sfx')
    const ctx = sfx.audioGraph()!.ctx as unknown as FakeContext
    ctx.state = 'interrupted'
    ctx.onstatechange?.()
    await vi.advanceTimersByTimeAsync(1000)
    expect(ctx.state).toBe('running')
  })

  it('зависший resume (Safari во время прерывания) не оставляет без звука навсегда', async () => {
    vi.useFakeTimers()
    const sfx = await import('./sfx')
    const ctx = sfx.audioGraph()!.ctx as unknown as FakeContext
    const resume = ctx.resume
    ctx.resume = () => new Promise(() => {}) // первый resume так и не закончится
    ctx.state = 'interrupted'
    ctx.onstatechange?.()
    await vi.advanceTimersByTimeAsync(500)
    ctx.resume = resume // прерывание кончилось
    await vi.advanceTimersByTimeAsync(5000)
    expect(ctx.state).toBe('running')
  })
})
