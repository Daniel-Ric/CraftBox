import { gsap } from "gsap";
import { MathUtils, PerspectiveCamera, Spherical, Vector3 } from "three";

export type MapEntry = {
  scale: number;
  rotation: number;
};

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
    duration: 0.65,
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
