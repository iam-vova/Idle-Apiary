import { describe, expect, it } from 'vitest'
import { chapterPreset } from './chapter-preset'
import { BLENDER_QUESTS, chapterStart } from '../view-models/blender-quests'
import { checkInvariants } from '../game/systems/invariants'
import { decodeFarm, encodeFarm } from './blender-save'

describe('Читы: начало главы с прокачанным хозяйством', () => {
  for (let chapter = 1; chapter <= 5; chapter++)
    it(`глава ${chapter + 1}: цели прошлых глав выполнены по состоянию, сохранение читается`, () => {
      const s = chapterPreset(chapter)
      const start = chapterStart(chapter)
      const board = s.homestead.board
      const missing = BLENDER_QUESTS.slice(0, start)
        .filter((q) => !['accept', 'order', 'harvest', 'water'].includes(q.id))
        .filter((q) => q.progress(s.game, board, 9) < q.target)
        .map((q) => q.id)
      expect(missing).toEqual([])
      expect(checkInvariants(s.game)).toEqual([])
      const raw = encodeFarm(s, {
        questIndex: start,
        rewardsClaimed: start,
        largestOrder: 9,
        guideHidden: false,
        playing: true,
      })
      expect(decodeFarm(raw)).toMatchObject({ ok: true })
    })
})
