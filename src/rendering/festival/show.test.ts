import { describe, expect, it, vi } from 'vitest'
import { createFestivalShow } from './show'

function player() {
  const page = Object.assign(new EventTarget(), { hidden: false })
  const video = {
    ownerDocument: page,
    muted: false,
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    load: vi.fn(),
    removeAttribute: vi.fn(),
  }
  const end = vi.fn()
  return {
    video,
    end,
    start: () => createFestivalShow(video as unknown as HTMLVideoElement, end),
    hide: (hidden: boolean) => {
      page.hidden = hidden
      page.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

describe('показ фестиваля', () => {
  it('при запрете автозапуска со звуком продолжает без звука', async () => {
    const { video, end, start } = player()
    video.play.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    const stop = start()
    await Promise.resolve()
    expect(video.muted).toBe(true)
    expect(video.play).toHaveBeenCalledTimes(2)
    expect(end).not.toHaveBeenCalled()
    stop()
  })

  it('после пропуска во время загрузки не перезапускает ролик и освобождает источник', async () => {
    const { video, end, start, hide } = player()
    video.play.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    const stop = start()
    stop()
    hide(false)
    await Promise.resolve()
    expect(video.play).toHaveBeenCalledOnce()
    expect(video.removeAttribute).toHaveBeenCalledWith('src')
    expect(video.load).toHaveBeenCalledOnce()
    expect(end).not.toHaveBeenCalled()
  })

  it('останавливает показ в скрытой вкладке и продолжает после возврата', async () => {
    const { video, end, start, hide } = player()
    video.play.mockRejectedValueOnce(new DOMException('', 'AbortError'))
    const stop = start()
    hide(true)
    expect(video.pause).toHaveBeenCalledOnce()
    hide(false)
    await Promise.resolve()
    expect(video.play).toHaveBeenCalledTimes(2)
    expect(video.muted).toBe(false)
    expect(end).not.toHaveBeenCalled()
    stop()
  })

  it('при ошибке декодирования переходит к итогам', async () => {
    const { video, end, start } = player()
    video.play.mockRejectedValueOnce(new DOMException('', 'NotSupportedError'))
    const stop = start()
    await Promise.resolve()
    expect(end).toHaveBeenCalledOnce()
    stop()
  })
})
