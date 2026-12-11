import { OrthographicCamera, PerspectiveCamera, Vector3 } from "three";
import { expect, test } from "vitest";
import { animateMapOrbit, mapCameraDistance, mapExitView } from "../src/map-view-transition";

test("map scale matches the 3D focus plane across viewport sizes and camera zoom", () => {
  const camera = new PerspectiveCamera(90);
  expect(mapCameraDistance(camera, 800, 2)).toBeCloseTo(200);
  camera.zoom = 2;
  expect(mapCameraDistance(camera, 400, 2)).toBeCloseTo(200);
});

test("the top-down handoff orbits around a stable focus without collapsing the camera radius", () => {
  const target = new Vector3(-80, 64, 130);
  const start = target.clone().add(new Vector3(0, 100, -0.01));
  const end = target.clone().add(new Vector3(20, 20, 20));
  const position = start.clone();
  const tween = animateMapOrbit(start, end, target, (point) => position.copy(point));
  try {
    tween?.progress(0.5);
    expect(position.distanceTo(target)).toBeGreaterThan(end.distanceTo(target));
    expect(position.x).toBeGreaterThan(target.x);
    expect(position.y).toBeLessThan(start.y);
    tween?.progress(1);
    expect(position.distanceTo(end)).toBeLessThan(0.00001);
  } finally {
    tween?.kill();
  }
});

test("the return to the atlas preserves world focus and scale for both camera projections", () => {
  const focus = new Vector3(12, 64, -32);
  const origin = new Vector3(1024, 0, -512);
  for (const camera of [
    new PerspectiveCamera(90),
    new OrthographicCamera(-200, 200, 200, -200),
  ]) {
    camera.position.copy(focus).add(new Vector3(0, 0, 200));
    const exit = mapExitView(camera, focus, 800, 90, origin)!;
    expect(exit.view).toMatchObject({ x: 1036, z: -544, rotation: 90 });
    expect(exit.view.scale).toBeCloseTo(2);
    expect(exit.overhead.distanceTo(focus)).toBeCloseTo(200);
    expect(exit.overhead.y).toBeCloseTo(264);
    expect(exit.overhead.x).toBeGreaterThan(focus.x);
  }
});
