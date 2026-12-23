// Spatial cues shared by the shell and the canvas cards, drawn on one fixed overlay above the page:
// flyTo    a signal leaves the place that was clicked and travels to the card it leads to;
// lockOn   viewfinder corners close around that card and a scan line crosses it;
// settle   a green sweep crosses a row that was just dealt with.
// They only decorate: every caller works the same when they do nothing (reduced motion, hidden page, missing target).

type Point = { x: number; y: number };
type Place = Element | Point;

const ease = "cubic-bezier(0.22, 1, 0.36, 1)";
const pressMemoryMs = 1600;
let press: (Point & { at: number }) | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (ev) => { press = { x: ev.clientX, y: ev.clientY, at: performance.now() }; }, { capture: true, passive: true });
}

const still = () => typeof document === "undefined" || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches;

function layer(): HTMLElement {
  const id = "uiMotionLayer";
  let host = document.getElementById(id);
  if (!host) {
    host = document.createElement("div");
    host.id = id;
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:fixed;inset:0;z-index:4000;overflow:hidden;pointer-events:none;contain:strict";
    document.body.append(host);
  }
  return host;
}

const visible = (box: DOMRect) => box.width > 0 && box.height > 0 && box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;

function centre(place: Place): Point | null {
  if (!(place instanceof Element)) return place;
  const box = place.getBoundingClientRect();
  return place.isConnected && box.width ? { x: box.left + box.width / 2, y: box.top + Math.min(box.height / 2, 120) } : null;
}

/** The last press, when it is recent enough to be what caused the jump. */
function lastPress(): Point | null {
  return press && performance.now() - press.at < pressMemoryMs ? { x: press.x, y: press.y } : null;
}

/** Send a signal along an arc to `to` (followed while the canvas still pans); resolves when it lands. */
export function flyTo(to: Place, from: Place | null = lastPress()): Promise<void> {
  const start = from && centre(from);
  const first = centre(to);
  if (still() || !start || !first || Math.hypot(first.x - start.x, first.y - start.y) < 60) return Promise.resolve();
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  svg.style.cssText = "position:absolute;inset:0;overflow:visible";
  svg.innerHTML = `
    <polyline fill="none" stroke="var(--uiLive)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" opacity=".16" />
    <polyline fill="none" stroke="var(--uiLive)" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" />
    <circle r="9" fill="var(--uiLive)" opacity=".2" /><circle r="3.25" fill="var(--uiLive)" />`;
  layer().append(svg);
  const lines = svg.querySelectorAll("polyline");
  const heads = svg.querySelectorAll("circle");
  const span = Math.min(820, 380 + Math.hypot(first.x - start.x, first.y - start.y) * 0.32);
  const began = performance.now();
  return new Promise((resolve) => {
    const draw = (now: number) => {
      const t = Math.min(1, (now - began) / span);
      const end = centre(to);
      if (!end || still()) { svg.remove(); resolve(); return; }
      const lift = Math.min(140, Math.hypot(end.x - start.x, end.y - start.y) * 0.22);
      const bend = { x: (start.x + end.x) / 2, y: Math.min(start.y, end.y) + Math.abs(end.y - start.y) * 0.3 - lift };
      const at = (u: number) => {
        const v = 1 - u;
        return `${(v * v * start.x + 2 * v * u * bend.x + u * u * end.x).toFixed(1)},${(v * v * start.y + 2 * v * u * bend.y + u * u * end.y).toFixed(1)}`;
      };
      const head = 1 - (1 - t) ** 3;
      const tail = Math.max(0, head - 0.34 * (1 - t * 0.7));
      const points = Array.from({ length: 19 }, (_, i) => at(tail + (head - tail) * i / 18)).join(" ");
      for (const line of lines) line.setAttribute("points", points);
      const [x, y] = at(head).split(",");
      for (const dot of heads) { dot.setAttribute("cx", x!); dot.setAttribute("cy", y!); }
      if (t < 1) { requestAnimationFrame(draw); return; }
      svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: ease }).finished.finally(() => svg.remove());
      resolve();
    };
    requestAnimationFrame(draw);
  });
}

/** Close the viewfinder on a card: four corners settle around it while a scan line crosses it once. */
export function lockOn(el: Element | null | undefined, tone = "var(--uiLive)"): void {
  if (!el || still() || !visible(el.getBoundingClientRect())) return;
  const box = document.createElement("div");
  const mark = `linear-gradient(${tone} 0 0)`;
  const arms = ["0 0", "100% 0", "0 100%", "100% 100%"].flatMap(at => [`${mark} ${at} / 22px 2px`, `${mark} ${at} / 2px 22px`]).join(",");
  box.style.cssText = `position:absolute;background:${arms};background-repeat:no-repeat`;
  const scan = document.createElement("i");
  scan.style.cssText = `position:absolute;inset:0;overflow:hidden;border-radius:8px`;
  const beam = document.createElement("b");
  beam.style.cssText = `position:absolute;inset:0;background:linear-gradient(180deg, transparent 72%, color-mix(in srgb, ${tone} 20%, transparent) 99%, ${tone})`;
  scan.append(beam);
  box.append(scan);
  layer().append(box);
  const span = 1300;
  box.animate([
    { opacity: 0, transform: "scale(1.12)", offset: 0 },
    { opacity: 1, transform: "none", offset: 0.26, easing: "linear" },
    { opacity: 1, transform: "none", offset: 0.72 },
    { opacity: 0, transform: "none", offset: 1 },
  ], { duration: span, easing: ease, fill: "forwards" });
  beam.animate([{ transform: "translateY(-100%)" }, { transform: "translateY(100%)" }], { duration: 620, delay: 200, easing: "cubic-bezier(0.5, 0, 0.3, 1)", fill: "both" });
  const began = performance.now();
  const follow = (now: number) => {
    if (now - began >= span || !el.isConnected) { box.remove(); return; }
    const rect = el.getBoundingClientRect();
    box.style.left = `${rect.left - 8}px`;
    box.style.top = `${rect.top - 8}px`;
    box.style.width = `${rect.width + 16}px`;
    box.style.height = `${rect.height + 16}px`;
    requestAnimationFrame(follow);
  };
  follow(began);
}

/** A row that was dealt with: a green sweep crosses it; resolves when the row may leave. */
export function settle(el: Element | null | undefined): Promise<void> {
  const rect = el?.getBoundingClientRect();
  if (!rect || still() || !visible(rect)) return Promise.resolve();
  const box = document.createElement("div");
  box.style.cssText = `position:absolute;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;overflow:hidden;border-radius:8px`;
  const beam = document.createElement("b");
  beam.style.cssText = "position:absolute;inset:0;background:linear-gradient(90deg, transparent, color-mix(in srgb, var(--uiOk) 30%, transparent) 88%, var(--uiOk))";
  box.append(beam);
  layer().append(box);
  return beam.animate([{ transform: "translateX(-101%)" }, { transform: "translateX(101%)" }], { duration: 420, easing: "cubic-bezier(0.4, 0, 0.2, 1)" })
    .finished.then(() => undefined, () => undefined).finally(() => box.remove());
}
