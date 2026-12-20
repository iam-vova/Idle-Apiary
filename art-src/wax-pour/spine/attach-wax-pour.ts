import { Assets } from 'pixi.js';
import { Spine } from '@esotericsoftware/spine-pixi-v8';

/**
 * The skeleton origin is the x-center of the mold. Position the container
 * so its origin is at the nominal surface / end of the stream (y=0).
 * The pouring simulation, wax amount, scoring and mold mask stay in game code.
 */
export async function createWaxPour(baseUrl: string) {
  const prefix = baseUrl.replace(/\/$/, '');
  const skeletonAlias = prefix + '/wax-pour:json';
  const atlasAlias = prefix + '/wax-pour:atlas';
  await Assets.load([
    { alias: skeletonAlias, src: prefix + '/wax-pour.json' },
    { alias: atlasAlias, src: prefix + '/wax-pour.atlas' },
  ]);
  const view = Spine.from({
    skeleton: skeletonAlias,
    atlas: atlasAlias,
    autoUpdate: true,
  });
  view.state.data.defaultMix = 0.055;
  view.state.setAnimation(0, 'idle', true);

  const nozzle = view.skeleton.findBone('nozzle')!;
  const streamLength = view.skeleton.findBone('stream_length')!;
  const flow = view.skeleton.findBone('flow')!;
  let surfaceY: number | null = null;
  let holding = false;

  // PixiJS Spine uses y-down skeleton space. Convert the real wax surface
  // to the local coordinates of this Spine container before passing it in.
  view.afterUpdateWorldTransforms = () => {
    if (surfaceY === null) return;
    streamLength.scaleY = Math.max(0.015, (surfaceY - nozzle.worldY + 5) / 172);
    // Only these two bones have changed. Recompute them in parent-first order.
    streamLength.updateWorldTransform();
    flow.updateWorldTransform();
  };

  function start() {
    if (holding) return;
    holding = true;
    view.state.setAnimation(0, 'pour_start', false);
    view.state.addAnimation(0, 'pour_loop', true, 0);
  }
  function stop() {
    if (!holding) return;
    holding = false;
    const current = view.state.getCurrent(0);
    const currentName = current?.animation?.name;
    const currentTime = current?.trackTime ?? 0;
    // A very short tap that never produced a stream can return directly to idle.
    if (currentName === 'pour_start' && currentTime < 0.09) {
      view.state.setAnimation(0, 'idle', true);
      return;
    }
    const end = view.state.setAnimation(0, 'pour_stop', false);
    // Avoid a sudden full-size stream if released early during pour_start.
    if (currentName === 'pour_start') {
      const remaining = 1 - Math.min(1, currentTime / 0.34);
      end.trackTime = Math.min(0.19, remaining * 0.20);
    }
    view.state.addAnimation(0, 'idle', true, 0);
  }

  function setSurfaceY(localY: number | null) {
    surfaceY = localY;
    if (localY === null) streamLength.scaleY = 1;
  }

  return { view, start, stop, setSurfaceY };
}
