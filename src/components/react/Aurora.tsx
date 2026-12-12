import { useEffect, useRef } from "react";
import { Color, Mesh, Program, Renderer, Triangle } from "ogl";
import { isMotionPaused, onMotionChange } from "../../scripts/motion";

/**
 * Animated aurora background (WebGL via ogl), in the spirit of React Bits' "Aurora".
 * Decorative only: the canvas is aria-hidden, pauses off-screen and in hidden tabs,
 * renders a single still frame for prefers-reduced-motion, and silently leaves the
 * CSS .aurora-fallback gradient in place when WebGL is unavailable.
 */

type Props = {
  colors?: [string, string, string];
  amplitude?: number;
  speed?: number;
};

const VERT = /* glsl */ `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

// 2D simplex noise by Ian McEwan / Ashima Arts (MIT), followed by the aurora curtain.
const FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform float uTime;
uniform float uAmp;
uniform vec2 uRes;
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
out vec4 fragColor;

vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 ramp = uv.x < 0.5 ? mix(uC0, uC1, uv.x * 2.0) : mix(uC1, uC2, (uv.x - 0.5) * 2.0);
  float n = snoise(vec2(uv.x * 1.6 + uTime * 0.08, uTime * 0.22)) * 0.5 * uAmp;
  float curtain = uv.y * 2.0 - exp(n) + 0.25;
  float intensity = 0.62 * curtain;
  float alpha = smoothstep(-0.05, 0.45, intensity) * 0.85;
  fragColor = vec4(intensity * ramp * alpha, alpha);
}
`;

const toVec3 = (hex: string): [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

export default function Aurora({
  colors = ["#8b5cf6", "#22d3ee", "#c6f432"],
  amplitude = 1.1,
  speed = 0.6,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: Renderer;
    try {
      renderer = new Renderer({
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        dpr: Math.min(window.devicePixelRatio || 1, 1.5),
        webgl: 2,
      });
    } catch {
      return; // No WebGL: the CSS fallback stays visible.
    }
    const gl = renderer.gl;
    if (!gl || !("createVertexArray" in gl)) return; // shaders above need WebGL2

    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const geometry = new Triangle(gl);
    let program: Program;
    try {
      program = new Program(gl, {
        vertex: VERT,
        fragment: FRAG,
        uniforms: {
          uTime: { value: 0 },
          uAmp: { value: amplitude },
          uRes: { value: [1, 1] },
          uC0: { value: toVec3(colors[0]) },
          uC1: { value: toVec3(colors[1]) },
          uC2: { value: toVec3(colors[2]) },
        },
      });
    } catch {
      return;
    }
    const mesh = new Mesh(gl, { geometry, program });

    const canvas = gl.canvas as HTMLCanvasElement;
    canvas.setAttribute("aria-hidden", "true");
    canvas.className = "absolute inset-0 h-full w-full opacity-0 transition-opacity duration-1000";
    host.appendChild(canvas);

    let raf = 0;
    let visible = true;
    let paused = isMotionPaused();
    let lastT = reduceMotion ? 4000 : performance.now();

    const draw = (t: number) => {
      lastT = t;
      program.uniforms.uTime.value = t * 0.001 * speed;
      renderer.render({ scene: mesh });
    };

    // Resizing resets the canvas bitmap, so when no loop is running (reduced motion, paused,
    // off-screen) redraw the last frame straight away instead of leaving it blank.
    const resize = () => {
      renderer.setSize(host.clientWidth, host.clientHeight);
      program.uniforms.uRes.value = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      if (!raf) draw(lastT);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    const loop = (t: number) => {
      draw(t);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (!raf && visible && !paused && !document.hidden && !reduceMotion) raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const offMotion = onMotionChange((p) => {
      paused = p;
      if (p) stop();
      else start();
    });

    // Fade in once the first frame is drawn.
    requestAnimationFrame(() => canvas.classList.replace("opacity-0", "opacity-100"));

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(host);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);
    start();

    return () => {
      stop();
      offMotion();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.remove();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [amplitude, speed, colors[0], colors[1], colors[2]]);

  return <div ref={hostRef} className="absolute inset-0" aria-hidden="true" />;
}
