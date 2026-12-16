// One video plays at a time (stage 2b): the most visible autoplay video that is at least 60% on screen. Browser only.
import { pickPlayingVideo } from "./postMedia";

type Listener = (playing: boolean) => void;

const listeners = new Map<string, Listener>();
const ratios = new Map<string, number>();
const elements = new Map<Element, string>();
let observer: IntersectionObserver | null = null;
let playing: string | null = null;
let counter = 0;

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function update() {
  const next = pickPlayingVideo([...ratios].map(([id, ratio]) => ({ id, ratio })), reducedMotion());
  if (next === playing) return;
  const previous = playing;
  playing = next;
  if (previous) listeners.get(previous)?.(false);
  if (next) listeners.get(next)?.(true);
}

/** Watches an element; `listener` is told when its video should start or stop. Returns the function that stops watching. */
export function watchAutoplay(element: Element, listener: Listener): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const id = elements.get(entry.target);
      if (id) ratios.set(id, entry.isIntersecting ? entry.intersectionRatio : 0);
    }
    update();
  }, { threshold: [0, 0.3, 0.6, 0.8, 1] });
  const id = `video-${++counter}`;
  elements.set(element, id);
  listeners.set(id, listener);
  observer.observe(element);
  return () => {
    observer?.unobserve(element);
    elements.delete(element);
    listeners.delete(id);
    ratios.delete(id);
    if (playing === id) { playing = null; }
    update();
  };
}
