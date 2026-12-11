import { gsap } from "gsap";
import { MathUtils, OrthographicCamera, PerspectiveCamera, Spherical, Vector3 } from "three";

export type MapEntry = {
  scale: number;
  rotation: number;
};
export type MapViewport = MapEntry & { x: number; z: number };
export type MapExitFrame = (canvas: HTMLCanvasElement, view: MapViewport) => void;
export const MAP_ENTRY_PAUSE = 0.18;

export function mapExitView(
  camera: PerspectiveCamera | OrthographicCamera,
  focus: Vector3,
  height: number,
  rotation: number,
  origin?: Vector3,
) {
  const radius = camera.position.distanceTo(focus);
  if (radius < 0.001 || height <= 0) return undefined;
  const scale = camera instanceof PerspectiveCamera
    ? mapCameraDistance(camera, height, 1) / radius
    : height * camera.zoom / (camera.top - camera.bottom);
  return {
    view: {
      x: focus.x + (origin?.x ?? 0),
      z: focus.z + (origin?.z ?? 0),
      scale: MathUtils.clamp(scale, 0.001, 64),
      rotation,
    },
    overhead: focus.clone().add(overheadOffset(radius, rotation)),
  };
}

export function reduceMapMotion() {
  return typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function mapCameraDistance(camera: PerspectiveCamera, height: number, scale: number) {
  const halfFov = MathUtils.degToRad(camera.getEffectiveFOV()) / 2;
  return height / (2 * scale * Math.tan(halfFov));
}

export function overheadOffset(distance: number, rotation: number) {
  return new Vector3().setFromSpherical(
    new Spherical(distance, 0.00001, MathUtils.degToRad(rotation)),
  );
}

export function animateMapOrbit(
  from: Vector3,
  to: Vector3,
  focus: Vector3,
  apply: (position: Vector3, progress: number) => void,
  delay = 0,
) {
  if (reduceMapMotion() || from.distanceToSquared(to) < 1e-10) {
    apply(to, 1);
    return undefined;
  }
  const start = new Spherical().setFromVector3(from.clone().sub(focus));
  const end = new Spherical().setFromVector3(to.clone().sub(focus));
  const turn = MathUtils.euclideanModulo(end.theta - start.theta + Math.PI, 2 * Math.PI) - Math.PI;
  const startLogRadius = Math.log(Math.max(0.001, start.radius));
  const endLogRadius = Math.log(Math.max(0.001, end.radius));
  const point = new Vector3();
  const orbit = new Spherical();
  const progress = { value: 0 };
  apply(from, 0);
  return gsap.to(progress, {
    value: 1,
    duration: MathUtils.clamp(0.55 + Math.abs(end.phi - start.phi) * 0.26 + Math.abs(turn) * 0.045, 0.58, 1.05),
    delay,
    ease: "power2.inOut",
    onUpdate: () => {
      const t = progress.value;
      orbit.set(
        Math.exp(MathUtils.lerp(startLogRadius, endLogRadius, t)),
        MathUtils.lerp(start.phi, end.phi, t),
        start.theta + turn * t,
      );
      apply(point.setFromSpherical(orbit).add(focus), t);
    },
    onComplete: () => apply(to, 1),
  });
}
