import { PerspectiveCamera, Vector3 } from "three";
import { expect, test } from "vitest";
import { animateMapOrbit, mapCameraDistance } from "../src/map-view-transition";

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
