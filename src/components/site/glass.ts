/**
 * The striped glass behind the new public design: upright ribs that bend a
 * slow, soft light in the theme's own colors. One WebGL2 triangle per canvas
 * and one loop for all of them, which runs only while a glass is on screen.
 *
 * Colors come from CSS (`--gl-base`, `--gl-lift`, `--gl-accent` in site.css), so
 * light, dark and the eight themes need nothing here: when `<html>` changes its
 * class or theme, every glass is recolored and redrawn at once, before the
 * browser paints, which is what a view transition photographs.
 *
 * Where WebGL2 is missing nothing is drawn, and the CSS gradient under the
 * canvas stays.
 */
export const VERTEX = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";

const FRAGMENT = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 res; uniform float time; uniform float rib; uniform vec2 glow;
uniform vec3 base; uniform vec3 lift; uniform vec3 accent;
float blob(vec2 uv, vec2 c, float r) { vec2 d = uv - c; d.x *= res.x / res.y; return exp(-dot(d, d) / (r * r)); }
vec3 scene(vec2 uv) {
  float t = time;
  float a = blob(uv, glow + vec2(.06 * sin(t * .21), .08 * cos(t * .17)), .5);
  float b = blob(uv, vec2(.2 + .1 * cos(t * .13), .06 + .08 * sin(t * .19)), .34);
  float c = blob(uv, vec2(glow.x - .34 + .12 * sin(t * .09 + 1.7), 1.04), .3);
  vec3 col = mix(base, lift, .4 + .6 * uv.y);
  col = mix(col, accent, clamp(a * .95, 0., 1.));
  col = mix(col, mix(lift, accent, .55), clamp(b * .7, 0., 1.));
  return mix(col, accent, clamp(c * .55, 0., 1.));
}
void main() {
  vec2 uv = gl_FragCoord.xy / res;
  // Each rib is a lens: it shifts what is behind it, brightest along its middle.
  float f = fract(uv.x * res.x / rib), bend = f - .5, curve = sin(f * 3.14159);
  vec3 col = scene(uv + vec2(bend * -.055, bend * .016));
  col += vec3(.018) * pow(curve, 8.);
  col -= vec3(.016) * pow(1. - curve, 3.);
  o = vec4(col, 1.);
}`;

/** A canvas ready to draw one shader over all of it, or null where WebGL2 is off. */
export function openShader(canvas: HTMLCanvasElement, fragment: string, names: readonly string[], alpha = false) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha, premultipliedAlpha: alpha });
  const program = gl?.createProgram();
  if (!gl || !program) return null;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
  return {
    gl,
    at,
    draw: () => gl.drawArrays(gl.TRIANGLES, 0, 3),
    /** Hands the drawing memory back at once; a browser keeps only a few contexts alive. */
    close: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}

/** A CSS variable's color as three numbers from 0 to 1, however the theme mixes it. */
export function cssColor(element: HTMLElement, name: string): [number, number, number] {
  element.style.color = `var(${name})`;
  const value = getComputedStyle(element).color;
  const parts = (value.slice(value.indexOf("(")).match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number);
  const scale = value.startsWith("color(") ? 1 : 255;
  return [(parts[0] ?? 0) / scale, (parts[1] ?? 0) / scale, (parts[2] ?? 0) / scale];
}

/* ---- a change of theme, for everything drawn on a canvas ---- */
const themed = new Set<() => void>();
let themeWatch: MutationObserver | null = null;

/** Calls back when `<html>` turns light or dark or takes another color theme, before the next paint. */
export function onThemeChange(callback: () => void) {
  themed.add(callback);
  if (!themeWatch) {
    themeWatch = new MutationObserver(() => { for (const each of themed) each(); });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-accent"] });
  }
  return () => {
    themed.delete(callback);
    if (themed.size === 0) { themeWatch?.disconnect(); themeWatch = null; }
  };
}

/* ---- one loop for every glass ---- */
export type Glass = { aim: (x: number, y: number) => void; close: () => void };
type Field = { visible: boolean; draw: (now: number) => void };
const fields = new Set<Field>();
const byHost = new WeakMap<Element, Glass>();
let frame = 0;
let held = 0;

function tick(now: number) {
  frame = 0;
  if (!held) for (const field of fields) if (field.visible) field.draw(now);
  wake();
}
function wake() {
  if (!frame && [...fields].some((field) => field.visible)) frame = requestAnimationFrame(tick);
}

/** True while a view transition is moving pixels: nothing else should draw then, so it stays smooth. */
export const isStill = () => held > 0;
/** Stops the drawing until the returned function is called. */
export function holdStill() {
  held++;
  let done = false;
  return () => { if (!done) { done = true; held--; } };
}

/** The glass inside an element `SiteGlass` rendered, once it has been drawn. */
export const glassIn = (host: Element | null) => (host ? byHost.get(host) : undefined);

export function openGlass(host: HTMLElement, x: number, y: number): Glass | null {
  const canvas = document.createElement("canvas");
  host.appendChild(canvas);
  const shader = openShader(canvas, FRAGMENT, ["res", "time", "rib", "base", "lift", "accent", "glow"]);
  if (!shader) { canvas.remove(); return null; }
  const { gl, at } = shader;
  const aim = { x, y };

  const recolor = () => {
    gl.uniform3fv(at.base, cssColor(canvas, "--gl-base"));
    gl.uniform3fv(at.lift, cssColor(canvas, "--gl-lift"));
    gl.uniform3fv(at.accent, cssColor(canvas, "--gl-accent"));
  };
  const size = () => {
    // One pixel per CSS pixel: the picture is soft, so sharper screens gain nothing from more.
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    gl.viewport(0, 0, width, height);
    gl.uniform2f(at.res, width, height);
    gl.uniform1f(at.rib, width < 700 ? 30 : 44);
  };
  const field: Field = {
    visible: false,
    draw(now) {
      gl.uniform1f(at.time, now / 1000 + 12);
      gl.uniform2f(at.glow, aim.x, aim.y);
      shader.draw();
    },
  };

  recolor();
  size();
  field.draw(performance.now());
  fields.add(field);
  const resized = new ResizeObserver(() => { size(); field.draw(performance.now()); });
  resized.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => { field.visible = entry.isIntersecting; wake(); });
  seen.observe(canvas);
  const unthemed = onThemeChange(() => { recolor(); field.draw(performance.now()); });

  const glass: Glass = {
    aim(toX, toY) { aim.x = toX; aim.y = toY; },
    close() {
      fields.delete(field);
      byHost.delete(host);
      resized.disconnect();
      seen.disconnect();
      unthemed();
      shader.close();
      canvas.remove();
    },
  };
  byHost.set(host, glass);
  return glass;
}
