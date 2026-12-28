import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { Theme } from "../content";

interface FibreDef {
  yStartRatio: number;
  cp1xRatio: number;
  cp1yOffset: number;
  cp2xRatio: number;
  cp2yOffset: number;
  yEndRatio: number;
  width: number;
  phase: number;
  speed: number;
  colorKey: "blue" | "indigo" | "cyan" | "emerald";
}

interface CometDef {
  fibreIdx: number;
  t: number;
  speed: number;
  tailLen: number;
  size: number;
}

function cubicBezier(
  t: number,
  p0: number,
  p1: number,
  p2: number,
  p3: number,
): number {
  const mt = 1 - t;
  return (
    mt * mt * mt * p0 +
    3 * mt * mt * t * p1 +
    3 * mt * t * t * p2 +
    t * t * t * p3
  );
}

const FIBRES: FibreDef[] = Array.from({ length: 16 }, (_, i) => {
  const spread = (i / 15) * 2 - 1; // -1 .. 1
  const colorKeys: FibreDef["colorKey"][] = [
    "blue",
    "cyan",
    "indigo",
    "emerald",
  ];
  return {
    yStartRatio: 0.42 + spread * 0.42,
    cp1xRatio: 0.28 + (i % 4) * 0.04,
    cp1yOffset: spread * 145 + Math.sin(i * 1.9) * 38,
    cp2xRatio: 0.68 - (i % 3) * 0.05,
    cp2yOffset: -spread * 125 + Math.cos(i * 1.5) * 34,
    yEndRatio: 0.46 + spread * 0.36,
    width: 1 + (i % 3) * 0.45,
    phase: i * 0.52,
    speed: 0.38 + (i % 5) * 0.08,
    colorKey: colorKeys[i % colorKeys.length],
  };
});

const COMETS: CometDef[] = Array.from({ length: 28 }, (_, i) => ({
  fibreIdx: i % FIBRES.length,
  t: (i * 0.137) % 1,
  speed: 0.075 + (i % 6) * 0.018,
  tailLen: 0.065 + (i % 4) * 0.018,
  size: 1.8 + (i % 3) * 0.7,
}));

const DARK_COLORS: Record<FibreDef["colorKey"], [number, number, number]> = {
  blue: [59, 130, 246],
  indigo: [99, 102, 241],
  cyan: [34, 211, 238],
  emerald: [52, 211, 153],
};

const LIGHT_COLORS: Record<FibreDef["colorKey"], [number, number, number]> = {
  blue: [37, 99, 235],
  indigo: [79, 70, 229],
  cyan: [8, 145, 178],
  emerald: [5, 150, 105],
};

/**
 * Ambrel-inspired GPU energy-fibre topology canvas:
 * Sweeping Bezier SSH/packet streams that compress smoothly into a focused
 * horizontal beam as the user scrolls down toward the 3D workspace stage.
 */
export function FibreCanvas({ theme }: { theme: Theme }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const themeRef = useRef<Theme>(theme);
  themeRef.current = theme;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let isVisible = true;
    let isPageVisible = !document.hidden;
    let scrollTarget = 0;
    let scrollCurrent = 0;
    let mouseX = 0.5;
    let mouseY = 0.35;
    let mouseCurX = 0.5;
    let mouseCurY = 0.35;
    let time = 0;
    let lastTs = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      width = parent.clientWidth;
      height = parent.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const getFibrePoints = (f: FibreDef, converge: number, t: number) => {
      const centerY = height * 0.43;
      const sway = Math.sin(t * f.speed + f.phase) * 24 * (1 - converge * 0.72);
      const pointerBend =
        (mouseCurY - 0.45) * 65 * (1 - converge * 0.6) * (0.5 + (mouseCurX - 0.5) * 0.4);

      const x0 = -width * 0.06;
      const x3 = width * 1.06;

      const spreadFactor = 1 - converge * 0.82;
      const y0 = centerY + (height * f.yStartRatio - centerY) * spreadFactor;
      const y3 = centerY + (height * f.yEndRatio - centerY) * spreadFactor;

      const cp1x = width * f.cp1xRatio;
      const cp1y = centerY + f.cp1yOffset * spreadFactor + sway + pointerBend;
      const cp2x = width * f.cp2xRatio;
      const cp2y =
        centerY + f.cp2yOffset * spreadFactor - sway * 0.85 - pointerBend * 0.5;

      return { x0, y0, cp1x, cp1y, cp2x, cp2y, x3, y3 };
    };

    const draw = (dt: number) => {
      if (!width || !height) return;
      ctx.clearRect(0, 0, width, height);

      scrollCurrent += (scrollTarget - scrollCurrent) * Math.min(1, dt * 6.5);
      mouseCurX += (mouseX - mouseCurX) * Math.min(1, dt * 4);
      mouseCurY += (mouseY - mouseCurY) * Math.min(1, dt * 4);

      const isDark = themeRef.current === "dark";
      const palette = isDark ? DARK_COLORS : LIGHT_COLORS;
      const converge = Math.max(0, Math.min(1, scrollCurrent));
      const baseAlpha = isDark ? 0.22 + converge * 0.14 : 0.14 + converge * 0.08;

      // Soft horizontal beam core when converging on scroll
      if (converge > 0.08) {
        const beamGrad = ctx.createRadialGradient(
          width * 0.5,
          height * 0.43,
          10,
          width * 0.5,
          height * 0.43,
          width * 0.52,
        );
        const coreAlpha = (isDark ? 0.16 : 0.09) * converge;
        beamGrad.addColorStop(0, `rgba(34, 211, 238, ${coreAlpha})`);
        beamGrad.addColorStop(0.5, `rgba(59, 130, 246, ${coreAlpha * 0.6})`);
        beamGrad.addColorStop(1, "rgba(59, 130, 246, 0)");
        ctx.fillStyle = beamGrad;
        ctx.fillRect(0, height * 0.22, width, height * 0.42);
      }

      // Draw fibre paths
      ctx.lineCap = "round";
      for (let i = 0; i < FIBRES.length; i++) {
        const f = FIBRES[i];
        const pts = getFibrePoints(f, converge, time);
        const [r, g, b] = palette[f.colorKey];

        const grad = ctx.createLinearGradient(pts.x0, 0, pts.x3, 0);
        grad.addColorStop(0, `rgba(${r},${g},${b},0)`);
        grad.addColorStop(0.24, `rgba(${r},${g},${b},${baseAlpha * 0.85})`);
        grad.addColorStop(0.5, `rgba(${r},${g},${b},${baseAlpha * 1.25})`);
        grad.addColorStop(0.76, `rgba(${r},${g},${b},${baseAlpha * 0.85})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = f.width;
        ctx.beginPath();
        ctx.moveTo(pts.x0, pts.y0);
        ctx.bezierCurveTo(
          pts.cp1x,
          pts.cp1y,
          pts.cp2x,
          pts.cp2y,
          pts.x3,
          pts.y3,
        );
        ctx.stroke();

        // Subtle cluster relay node markers on selected curves
        if (i % 3 === 0) {
          const nt = 0.22 + ((i * 0.19) % 0.56);
          const nx = cubicBezier(nt, pts.x0, pts.cp1x, pts.cp2x, pts.x3);
          const ny = cubicBezier(nt, pts.y0, pts.cp1y, pts.cp2y, pts.y3);
          ctx.beginPath();
          ctx.arc(nx, ny, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${r},${g},${b},${isDark ? 0.55 : 0.42})`;
          ctx.fill();
        }
      }

      // Draw racing packet comets along fibres
      for (let i = 0; i < COMETS.length; i++) {
        const c = COMETS[i];
        if (!reduceMotion) {
          c.t = (c.t + c.speed * (1 + converge * 0.9) * dt) % 1;
        }
        const f = FIBRES[c.fibreIdx];
        const pts = getFibrePoints(f, converge, time);
        const [r, g, b] = palette[f.colorKey];

        const tHead = c.t;
        const tTail = Math.max(0, tHead - c.tailLen);
        const edgeFade = Math.sin(Math.min(1, Math.max(0, tHead)) * Math.PI);
        const alpha = (isDark ? 0.85 : 0.62) * edgeFade;
        if (alpha < 0.04) continue;

        const hx = cubicBezier(tHead, pts.x0, pts.cp1x, pts.cp2x, pts.x3);
        const hy = cubicBezier(tHead, pts.y0, pts.cp1y, pts.cp2y, pts.y3);
        const tx = cubicBezier(tTail, pts.x0, pts.cp1x, pts.cp2x, pts.x3);
        const ty = cubicBezier(tTail, pts.y0, pts.cp1y, pts.cp2y, pts.y3);

        const segGrad = ctx.createLinearGradient(tx, ty, hx, hy);
        segGrad.addColorStop(0, `rgba(${r},${g},${b},0)`);
        segGrad.addColorStop(1, `rgba(${r},${g},${b},${alpha})`);

        ctx.strokeStyle = segGrad;
        ctx.lineWidth = c.size;
        ctx.beginPath();
        const steps = 6;
        for (let s = 0; s <= steps; s++) {
          const st = tTail + ((tHead - tTail) * s) / steps;
          const sx = cubicBezier(st, pts.x0, pts.cp1x, pts.cp2x, pts.x3);
          const sy = cubicBezier(st, pts.y0, pts.cp1y, pts.cp2y, pts.y3);
          if (s === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();

        // Glowing packet head
        ctx.beginPath();
        ctx.arc(hx, hy, c.size * 1.15, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${isDark ? 255 : r},${isDark ? 255 : g},${isDark ? 255 : b},${alpha * 0.9})`;
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      if (!isVisible || !isPageVisible || reduceMotion) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      time += dt;
      draw(dt);
      rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (reduceMotion) {
        draw(0.016);
        return;
      }
      if (!rafId && isVisible && isPageVisible) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onScroll = () => {
      scrollTarget = Math.max(0, Math.min(1, window.scrollY / 420));
      if (reduceMotion) draw(0.016);
    };

    const onPointerMove = (e: globalThis.PointerEvent) => {
      mouseX = e.clientX / Math.max(1, window.innerWidth);
      mouseY = e.clientY / Math.max(1, window.innerHeight);
    };

    const onVisibility = () => {
      isPageVisible = !document.hidden;
      if (isPageVisible) start();
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible) start();
      },
      { threshold: 0.01 },
    );
    observer.observe(canvas);

    resize();
    onScroll();
    draw(0.016);
    start();

    window.addEventListener("resize", resize);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="canvas-mask pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}

/**
 * Thin GPU-accelerated reading progress indicator beneath the sticky header.
 */
export function ScrollProgressBar() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId = 0;
    const update = () => {
      rafId = 0;
      const el = barRef.current;
      if (!el) return;
      const max =
        document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.max(0, Math.min(1, window.scrollY / max)) : 0;
      el.style.transform = `scaleX(${p})`;
    };

    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left bg-gradient-to-r from-blue-500 via-cyan-400 to-indigo-500"
        style={{ transform: "scaleX(0)" }}
      />
    </div>
  );
}

/**
 * Ambrel-inspired 3D perspective stage that smoothly unfolds flat on scroll
 * with a top convergence light beam. No floating chips overlap window content.
 */
export function PerspectiveStage({
  children,
}: {
  children: ReactNode;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outer = outerRef.current;
    const frame = frameRef.current;
    if (!outer || !frame) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduceMotion) return;

    let rafId = 0;
    let tiltX = 0;
    let tiltY = 0;

    const applyTransform = () => {
      rafId = 0;
      const rect = outer.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      // Smoothly unfold from rotateX(12deg) -> 0deg as the stage rises into center viewport
      const progress = Math.max(
        0,
        Math.min(1, (vh * 0.92 - rect.top) / (vh * 0.56)),
      );
      const eased = 1 - Math.pow(1 - progress, 3);
      const rotX = (1 - eased) * 12 + tiltX;
      const rotY = tiltY;
      const scale = 0.955 + eased * 0.045;
      const y = (1 - eased) * 18;

      frame.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    };

    const schedule = () => {
      if (!rafId) rafId = requestAnimationFrame(applyTransform);
    };

    const onPointerMove = (e: globalThis.PointerEvent) => {
      const rect = outer.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
      tiltY = Math.max(-1.6, Math.min(1.6, nx * 2.8));
      tiltX = Math.max(-1.2, Math.min(1.2, -ny * 2.1));
      schedule();
    };

    const onPointerLeave = () => {
      tiltX = 0;
      tiltY = 0;
      schedule();
    };

    applyTransform();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    outer.addEventListener("pointermove", onPointerMove, { passive: true });
    outer.addEventListener("pointerleave", onPointerLeave);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      outer.removeEventListener("pointermove", onPointerMove);
      outer.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <div
      ref={outerRef}
      className="relative"
      style={{ perspective: "1400px" }}
    >
      <div
        ref={frameRef}
        className="relative"
        style={{
          transformOrigin: "50% 0%",
          willChange: "transform",
        }}
      >
        <div aria-hidden="true" className="stage-beam" />
        {children}
      </div>
    </div>
  );
}

/**
 * Fixed full-page ambient aurora backdrop with subtle scroll parallax
 * and pointer glow across every section.
 */
export function AmbientBackdrop({ theme }: { theme: Theme }) {
  const layerRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduceMotion) return;

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const el = layerRef.current;
        if (!el) return;
        const shift = Math.min(220, window.scrollY * 0.08);
        el.style.transform = `translate3d(0, ${-shift.toFixed(1)}px, 0)`;
      });
    };

    const onPointerMove = (e: globalThis.PointerEvent) => {
      const p = pointerRef.current;
      if (!p) return;
      p.style.transform = `translate3d(${e.clientX - 240}px, ${e.clientY - 240}px, 0)`;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  const orbOpacity = theme === "dark" ? "opacity-100" : "opacity-60";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <div
        ref={layerRef}
        className={`relative h-[120vh] w-full ${orbOpacity} transition-opacity duration-500`}
        style={{ willChange: "transform" }}
      >
        <div className="ambient-orb-a absolute -top-32 left-[-8%] h-[420px] w-[420px] rounded-full bg-blue-600/15 blur-[110px] dark:bg-blue-600/18" />
        <div className="ambient-orb-b absolute top-[28%] right-[-6%] h-[460px] w-[460px] rounded-full bg-indigo-600/12 blur-[120px] dark:bg-indigo-500/16" />
        <div className="ambient-orb-c absolute top-[64%] left-[22%] h-[380px] w-[380px] rounded-full bg-cyan-500/10 blur-[110px] dark:bg-cyan-500/12" />
      </div>
      <div
        ref={pointerRef}
        className="hidden h-[480px] w-[480px] rounded-full bg-blue-500/[0.06] blur-[90px] lg:block dark:bg-blue-400/[0.07]"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          willChange: "transform",
          transform: "translate3d(-999px, -999px, 0)",
        }}
      />
    </div>
  );
}

/**
 * Luminous gliding hairline divider between major sections.
 */
export function SectionBeam() {
  return <div aria-hidden="true" className="section-beam" />;
}

/**
 * SSR-safe progressive scroll reveal with directional choreography:
 * Always visible in prerendered HTML for SEO bots and instant first paint,
 * only hiding elements genuinely below the fold after hydration.
 */
export function Reveal({
  children,
  delay = 0,
  direction = "up",
  className = "",
}: {
  children: ReactNode;
  delay?: number;
  direction?: "up" | "left" | "right" | "scale";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"idle" | "hidden" | "visible">("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduceMotion) {
      setState("visible");
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      setState("visible");
      return;
    }

    setState("hidden");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setState("visible");
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -32px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const hiddenClass =
    direction === "left"
      ? "reveal-hidden-left"
      : direction === "right"
        ? "reveal-hidden-right"
        : direction === "scale"
          ? "reveal-hidden-scale"
          : "reveal-hidden";

  const stateClass =
    state === "hidden"
      ? hiddenClass
      : state === "visible"
        ? "reveal-visible"
        : "";

  return (
    <div
      ref={ref}
      className={`reveal ${stateClass} ${className}`}
      style={{ ["--delay" as string]: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

/**
 * Magnetic spotlight card using CSS custom properties (zero React re-renders).
 */
export function SpotlightCard({
  children,
  lift = false,
  className = "",
}: {
  children: ReactNode;
  lift?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
  };

  return (
    <div
      ref={ref}
      onPointerMove={onPointerMove}
      className={`spotlight-card ${lift ? "transition-transform duration-300 hover:-translate-y-0.5" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

export interface TelemetryMetric {
  label: string;
  baseValue: string;
  unit?: string;
}

/**
 * Dunelight-inspired live tabular-nums telemetry ribbon.
 * Initial render matches SSR 100%; gentle numeric ticks start after mount.
 */
export function LiveTelemetryRibbon({
  items,
}: {
  items: [TelemetryMetric, TelemetryMetric, TelemetryMetric, TelemetryMetric];
}) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduceMotion) return;

    const id = window.setInterval(() => {
      setTick((t) => (t + 1) % 6);
    }, 1800);
    return () => window.clearInterval(id);
  }, []);

  const latencies = ["12.4", "11.8", "12.9", "12.1", "11.6", "12.7"];
  const reloads = ["480", "465", "492", "474", "488", "470"];

  const displayValues = [
    tick === 0 ? items[0].baseValue : latencies[tick],
    tick === 0 ? items[1].baseValue : reloads[tick],
    items[2].baseValue,
    items[3].baseValue,
  ];

  return (
    <div className="mx-auto mt-6 grid max-w-4xl grid-cols-2 divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]/75 backdrop-blur-sm sm:grid-cols-4 sm:divide-x sm:divide-y-0">
      {items.map((item, idx) => (
        <div
          key={item.label}
          className="flex flex-col items-center px-4 py-3 text-center"
        >
          <span className="font-mono text-lg font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
            {displayValues[idx]}
            {item.unit ? (
              <span className="ml-0.5 text-xs font-medium text-blue-600 dark:text-blue-400">
                {item.unit}
              </span>
            ) : null}
          </span>
          <span className="mt-0.5 text-[11px] font-medium tracking-wide text-slate-500 uppercase dark:text-slate-400">
            {item.label}
          </span>
        </div>
      ))}
    </div>
  );
}
