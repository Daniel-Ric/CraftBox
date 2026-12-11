import { gsap } from "gsap";
import { useLayoutEffect, useRef } from "react";
import { reduceMapMotion, type MapEntry } from "./map-view-transition";

export type AtlasFrame = MapEntry & {
  canvas: HTMLCanvasElement;
  x: number;
  y: number;
};

export function useAtlasTransition(source: string) {
  const overlay = useRef<HTMLDivElement>(null);
  const animation = useRef<gsap.core.Tween>(undefined);
  const deadline = useRef<ReturnType<typeof setTimeout>>(undefined);

  function clear() {
    animation.current?.kill();
    animation.current = undefined;
    clearTimeout(deadline.current);
    const layer = overlay.current;
    layer?.replaceChildren();
    layer?.removeAttribute("data-map-transition");
    if (layer) gsap.set(layer, { clearProps: "opacity" });
  }

  function reveal() {
    const layer = overlay.current;
    if (!layer?.firstChild || layer.dataset.mapTransition === "revealing") return;
    clearTimeout(deadline.current);
    animation.current?.kill();
    layer.dataset.mapTransition = "revealing";
    animation.current = gsap.to(layer, {
      opacity: 0,
      duration: 0.38,
      ease: "power2.inOut",
      onComplete: clear,
    });
  }

  function hold(canvas: HTMLCanvasElement, point?: { x: number; y: number }) {
    clear();
    const layer = overlay.current;
    if (!layer || reduceMapMotion()) return;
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
    if (point) animation.current = gsap.to(snapshot, {
      x: rect.width / 2 - point.x,
      y: rect.height / 2 - point.y,
      duration: 0.32,
      ease: "power3.out",
    });
    deadline.current = setTimeout(reveal, 4000);
  }

  function begin(frame: AtlasFrame | undefined): MapEntry | undefined {
    if (!frame) {
      clear();
      return;
    }
    const { canvas, x, y, scale, rotation } = frame;
    hold(canvas, { x, y });
    return { scale, rotation };
  }

  useLayoutEffect(() => {
    const layer = overlay.current;
    return () => {
      clear();
      layer?.replaceChildren();
    };
  }, [source]);
  return { overlay, begin, hold, reveal, clear };
}
