/** Decide which GPU surfaces need work. Simulation time is independent of this cache. */
export class FrameInvalidation {
  private staticKey: string | undefined
  private viewDirty = true
  private actorsDirty = true
  invalidateView() {
    this.viewDirty = true
  }
  /** Пересобрать и статичный слой: его холст мог быть очищен браузером (Safari при нехватке памяти). */
  invalidateStatic() {
    this.staticKey = undefined
    this.viewDirty = true
  }
  invalidateActors() {
    this.actorsDirty = true
  }
  /**
   * `holdActors` откладывает кадр, где менялись бы только актёры (ограничение частоты на слабых устройствах):
   * отложенная перерисовка не теряется и выполнится в следующем неотложенном кадре.
   */
  plan(staticKey: string, cameraMoving: boolean, animated: boolean, holdActors = false) {
    const rebuildStatic = staticKey !== this.staticKey
    const background = rebuildStatic || cameraMoving || this.viewDirty
    if (holdActors && !background) return { rebuildStatic, background, actors: false }
    const actors = background || animated || this.actorsDirty
    this.staticKey = staticKey
    this.viewDirty = false
    this.actorsDirty = false
    return { rebuildStatic, background, actors }
  }
}
