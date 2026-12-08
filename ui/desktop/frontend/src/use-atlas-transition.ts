import { gsap } from "gsap";
import { useLayoutEffect, useRef } from "react";
import { reduceMapMotion, type MapEntry } from "./map-view-transition";

export type AtlasFrame = MapEntry & {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
};

export function useAtlasTransition(active: boolean, source: string) {
  const overlay = useRef<HTMLDivElement>(null);
  const animation = useRef<gsap.core.Tween>(undefined);
  const deadline = useRef<ReturnType<typeof setTimeout>>(undefined);

  function clear() {
    animation.current?.kill();
    animation.current = undefined;
    clearTimeout(deadline.current);
    overlay.current?.replaceChildren();
    overlay.current?.removeAttribute("data-map-transition");
  }

  function reveal() {
    const layer = overlay.current;
    if (!layer?.firstChild || layer.dataset.mapTransition === "revealing") return;
    clearTimeout(deadline.current);
    animation.current?.kill();
    layer.dataset.mapTransition = "revealing";
    animation.current = gsap.to(layer.firstChild, {
      opacity: 0,
      duration: 0.2,
      ease: "power1.out",
      onComplete: clear,
    });
  }

  function begin(frame: AtlasFrame | undefined): MapEntry | undefined {
    clear();
    const layer = overlay.current;
    if (!frame || !layer || reduceMapMotion()) return undefined;
    const { canvas, x, y, scale, rotation } = frame;
    const rect = canvas.getBoundingClientRect();
    const box = layer.getBoundingClientRect();
    if (!rect.width || !rect.height || !canvas.width || !canvas.height) return undefined;
    const snapshot = document.createElement("canvas");
    const ratio = Math.min(1, 2048 / Math.max(canvas.width, canvas.height));
    snapshot.width = Math.max(1, Math.round(canvas.width * ratio));
    snapshot.height = Math.max(1, Math.round(canvas.height * ratio));
    const context = snapshot.getContext("2d");
    if (!context) return undefined;
    context.drawImage(canvas, 0, 0, snapshot.width, snapshot.height);
    Object.assign(snapshot.style, {
      position: "absolute",
      left: `${rect.left - box.left}px`,
      top: `${rect.top - box.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    layer.append(snapshot);
    layer.dataset.mapTransition = "waiting";
    animation.current = gsap.to(snapshot, {
      x: rect.width / 2 - x,
      y: rect.height / 2 - y,
      duration: 0.25,
      ease: "power2.out",
    });
    deadline.current = setTimeout(reveal, 1200);
    return { scale, rotation };
  }

  useLayoutEffect(() => {
    const layer = overlay.current;
    return () => {
      clear();
      layer?.replaceChildren();
    };
  }, [source]);
  useLayoutEffect(() => {
    if (!active) clear();
  }, [active]);

  return { overlay, begin, reveal };
}
