/** Decide which GPU surfaces need work. Simulation time is independent of this cache. */
export class FrameInvalidation {
  private staticKey: string | undefined
  private viewDirty = true
  private actorsDirty = true
  invalidateView() {
    this.viewDirty = true
  }
  invalidateActors() {
    this.actorsDirty = true
  }
  plan(staticKey: string, cameraMoving: boolean, animated: boolean) {
    const rebuildStatic = staticKey !== this.staticKey
    const background = rebuildStatic || cameraMoving || this.viewDirty
    const actors = background || animated || this.actorsDirty
    this.staticKey = staticKey
    this.viewDirty = false
    this.actorsDirty = false
    return { rebuildStatic, background, actors }
  }
}
