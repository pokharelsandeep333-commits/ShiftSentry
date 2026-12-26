import { cssColor, isStill, onThemeChange, openShader } from "../glass";
import { clamp, follow, settle, smooth } from "../ease";

/**
 * The watch dial set into the glass around the sign-in circle: a ring with
 * etched marks and polished hour bars, lit from one light that follows the
 * mouse, and the visitor's own time glowing in it. Decoration, so it has no
 * numbers. One WebGL2 triangle; where WebGL2 is missing there is no ring.
 */
const DIAL = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 res; uniform float dpr;
uniform vec3 ring;   // inner edge, outer edge, and how much of the hour's light the box covers
uniform vec3 hands;  // hour, minute, second, in radians from twelve
uniform vec2 light;
uniform vec3 primary; uniform vec3 wash; uniform vec3 text; uniform vec3 card;
uniform float dark; uniform float intro;
const float TURN = 6.2831853;
vec4 over(vec4 a, vec3 c, float k) {
  k = clamp(k, 0., 1.);
  return vec4(c*k+a.rgb*(1.-k), k+a.a*(1.-k));
}
float seg(float x, float a, float b, float e) {
  return smoothstep(a-e, a+e, x)*(1.-smoothstep(b-e, b+e, x));
}
// signed distance along the ring from the nearest of n marks, in pixels
float near(float a, float n, float r) {
  float s = TURN/n;
  return (mod(a+s*.5, s)-s*.5)*r;
}
float away(float a, float b) {
  return abs(mod(a-b+TURN*.5, TURN)-TURN*.5);
}
float caps(vec2 q, float a, float b, float w) {
  float y = clamp(q.y, a+w, b-w);
  return length(vec2(q.x, q.y-y))-w;
}
void main() {
  vec2 p = (gl_FragCoord.xy-res*.5)/dpr;
  float r = length(p), e = .55/dpr;
  // nothing to draw this far from the ring and the hour
  {
    float M = (ring.x+ring.y)*.5, Q = ring.y-ring.x;
    if (abs(r-M) > Q*1.8 && length(p-vec2(sin(hands.x), cos(hands.x))*M) > Q*6.) {
      o = vec4(0.);
      return;
    }
  }
  float a = mod(atan(p.x, p.y)+TURN, TURN);
  vec2 n = p/max(r, 1.), t = vec2(n.y, -n.x);
  float r0 = ring.x, r1 = ring.y, m = (r0+r1)*.5, w = r1-r0;
  vec4 c = vec4(0.);
  float show = smoothstep(0., .05, intro*1.06-a/TURN);
  float body = seg(r, r0, r1, e)*show;
  vec3 L = normalize(vec3(light, .72));
  vec3 H = normalize(L+vec3(0., 0., 1.));
  // soft light under the glass at the hour, and a faint one that travels with the seconds
  float dh = away(a, hands.x), da = mod(hands.z-a+TURN, TURN), tail = exp(-da/.5)*smoothstep(0., .22, da);
  float gh = exp(-pow(dh*m/(w*1.25), 2.))*exp(-pow((r-m)/(w*.95), 2.));
  float gw = exp(-pow(dh*m/(w*2.9), 2.))*exp(-pow((r-m)/(w*.7), 2.));
  c = over(c, mix(wash, primary, .35*(1.-dark)), (gh*.5+gw*.26)*intro*intro);
  float hp = length(p-vec2(sin(hands.x), cos(hands.x))*m)/(w*mix(1.7, 2.75, ring.z));
  c = over(c, mix(primary, wash, .35), exp(-hp*hp)*mix(.1, mix(.62, .72, dark), ring.z)*intro*intro);
  if (r < r0-4. || r > r1+7.) {
    o = c;
    return;
  }
  // the ring: clear glass, two bevelled edges, and a brushed sheen that fans out from the light
  float fan = pow(abs(dot(n, normalize(light+vec2(.0001)))), 7.);
  float fan2 = pow(abs(dot(n, normalize(vec2(-light.y, light.x)+vec2(.0001)))), 26.);
  c = over(c, mix(mix(card, wash, .1), mix(card, primary, .22), dark), body*mix(.34, .42, dark));
  c = over(c, mix(vec3(1.), mix(primary, vec3(1.), .45), dark), body*(fan*mix(.5, .13, dark)+fan2*mix(.2, .05, dark)));
  c = over(c, wash, body*tail*mix(.2, .24, dark));
  float bo = smoothstep(r1-2.6, r1-.4, r)*body, bi = (1.-smoothstep(r0+.4, r0+2.6, r))*body;
  vec3 No = normalize(vec3(n*1.05, 1.)), Ni = normalize(vec3(-n*1.05, 1.));
  float so = pow(max(dot(No, H), 0.), 34.), si = pow(max(dot(Ni, H), 0.), 34.);
  vec3 sh = mix(mix(primary, text, .35), vec3(0.), dark);
  c = over(c, sh, (bo*(1.-smoothstep(-.2, .7, dot(n, normalize(light))))+bi*(1.-smoothstep(-.2, .7, -dot(n, normalize(light)))))*mix(.2, .4, dark));
  c = over(c, mix(vec3(1.), mix(primary, vec3(1.), .7), dark), (bo*so+bi*si)*mix(1., .62, dark));
  float hair = (exp(-pow((r-r1)/.7, 2.))+exp(-pow((r-r0)/.7, 2.)))*show;
  c = over(c, mix(primary, text, .2), hair*mix(.26, .0, dark));
  c = over(c, mix(primary, vec3(1.), .5), hair*mix(0., .26, dark));
  // etched marks: a groove has a dark wall and a wall that catches the light
  float lt = dot(t, normalize(light));
  float hot = clamp(gw*1.5+tail*1.1, 0., 1.);
  float d5 = near(a, 240., r), d1 = near(a, 60., r), dH = near(a, 12., r);
  float notH = step(3.4, abs(dH));
  float y1 = r1-5.;
  float q5 = (1.-smoothstep(.32, .32+e*1.6, abs(d5)))*seg(r, y1-5., y1, e)*step(1.2, abs(d1))*notH;
  float q1 = (1.-smoothstep(.5, .5+e*1.6, abs(d1)))*seg(r, y1-9.5, y1, e)*notH;
  float k5 = (1.-smoothstep(.32, .32+e*1.6, abs(d5-sign(lt+.001)*.95)))*seg(r, y1-5., y1, e)*step(1.2, abs(d1))*notH;
  float k1 = (1.-smoothstep(.5, .5+e*1.6, abs(d1-sign(lt+.001)*1.15)))*seg(r, y1-9.5, y1, e)*notH;
  vec3 ink = mix(mix(text, primary, .42), mix(primary, vec3(1.), .35), dark);
  c = over(c, mix(vec3(1.), vec3(0.), dark), (k5*.55+k1*.85)*show*mix(.9, .55, dark)*(.45+.55*abs(lt)));
  c = over(c, mix(ink, mix(primary, vec3(1.), dark*.35), hot), (q5*mix(.34, .36, dark)+q1*mix(.58, .6, dark)+(q5+q1)*hot*.45)*show);
  // hour bars: polished, raised, two faces meeting in a ridge, with their own small shadow. Twelve is a pair
  float twelve = 1.-step(TURN/24., away(a, 0.));
  float bx = twelve > .5 ? abs(dH)-3.1:dH;
  float bh = twelve > .5 ? 1.55:1.75;
  vec2 s2 = vec2(dot(-light, t), dot(-light, n))*2.2;
  float yb = r1-4.5, ya = yb-w*.56;
  float bs = caps(vec2(bx-(twelve > .5 ? 0. : s2.x), r-s2.y), ya, yb, bh);
  c = over(c, mix(mix(primary, text, .6), vec3(0.), dark), (1.-smoothstep(-1.4, 2.2, bs))*show*mix(.24, .5, dark));
  float bd = caps(vec2(bx, r), ya, yb, bh), bar = (1.-smoothstep(-e, e, bd))*show;
  float side = (twelve > .5 ? bx*sign(dH) : bx) > 0. ? 1. : -1.;
  float fc = dot(t*side, normalize(light))*.5+.5;
  fc = mix(fc, .5, .12)+.14*(r-ya)/(yb-ya);
  vec3 lo = mix(mix(text, primary, .62), mix(primary, vec3(0.), .45), dark), hi = mix(mix(primary, vec3(1.), .86), mix(primary, vec3(1.), .85), dark);
  vec3 bc = mix(lo, hi, smoothstep(.12, .95, fc));
  bc = mix(bc, mix(primary, vec3(1.), .25+.6*fc), hot*.55);
  c = over(c, bc, bar);
  c = over(c, vec3(1.), bar*(1.-smoothstep(0., .55, abs(bx)))*.35);
  // the time: a lit bar for the hour, a fine lit line for the minutes
  float xh = (mod(a-hands.x+TURN*.5, TURN)-TURN*.5)*r, xm = (mod(a-hands.y+TURN*.5, TURN)-TURN*.5)*r;
  float hd = caps(vec2(xh, r), r0+3.5, r1-3., 2.3), md = caps(vec2(xm, r), r0+w*.3, r1-2., 1.05);
  vec3 lum = mix(primary, mix(primary, vec3(1.), .35), dark);
  float iv = smoothstep(.55, 1., intro);
  c = over(c, lum, exp(-max(md, 0.)/3.2)*.34*iv);
  c = over(c, lum, (1.-smoothstep(-e, e, md))*iv);
  c = over(c, lum, exp(-max(hd, 0.)/5.)*.5*iv);
  c = over(c, lum, (1.-smoothstep(-e, e, hd))*iv);
  c = over(c, vec3(1.), (1.-smoothstep(0., mix(1.3, 2., dark), abs(xh)))*step(hd, 0.)*mix(.42, .8, dark)*iv);
  o = c;
}`;

const TURN = Math.PI * 2;
const INTRO_MS = 1500;

/** Drawn on a canvas of its own, added to `host`: closing it gives the context up for good. */
export function openDial(host: HTMLElement, disc: HTMLElement, box: HTMLElement) {
  const canvas = document.createElement("canvas");
  canvas.className = "site-dial";
  host.appendChild(canvas);
  const shader = openShader(canvas, DIAL, ["res", "dpr", "ring", "hands", "light", "primary", "wash", "text", "card", "dark", "intro"], true);
  if (!shader) { canvas.remove(); return null; }
  const { gl, at } = shader;
  const light = { x: -0.5, y: 0.7 };
  const began = performance.now() + 120;
  let radius = 0, width = 32, skip = false;

  /** Its size and colors: at the start, and when the window or the theme changes. */
  function fit() {
    radius = disc.offsetWidth / 2;
    // On a phone the circle is not shown, and neither is the ring.
    if (!radius) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    width = clamp(radius * 0.125, 28, 40);
    const size = Math.ceil(2 * (radius + width + 88)), pixels = Math.round(size * dpr);
    if (canvas.width !== pixels) {
      canvas.width = canvas.height = pixels;
      canvas.style.width = canvas.style.height = `${size}px`;
    }
    gl.viewport(0, 0, pixels, pixels);
    gl.uniform2f(at.res, pixels, pixels);
    gl.uniform1f(at.dpr, dpr);
    gl.uniform3fv(at.primary, cssColor(canvas, "--primary"));
    gl.uniform3fv(at.wash, cssColor(canvas, "--w-wash"));
    gl.uniform3fv(at.text, cssColor(canvas, "--foreground"));
    gl.uniform3fv(at.card, cssColor(canvas, "--card"));
    gl.uniform1f(at.dark, document.documentElement.classList.contains("dark") ? 1 : 0);
  }

  /** `mouseX` and `mouseY` run from -0.5 to 0.5 across the window. */
  function draw(now: number, seconds: number, mouseX: number, mouseY: number) {
    const arrived = now - began > INTRO_MS + 200;
    // Every other frame is plenty once it has drawn itself in.
    if (!radius || (arrived && (skip = !skip))) return;
    const time = new Date(), second = time.getSeconds() + time.getMilliseconds() / 1000, minute = time.getMinutes() + second / 60, hour = (time.getHours() % 12) + minute / 60;
    // The light rests at the top left, drifts slowly on its own and leans towards the mouse.
    const share = follow(arrived ? 0.06 : 0.03, seconds);
    light.x += (-0.5 + Math.sin(now / 1000 * 0.17) * 0.28 + mouseX * 1.5 - light.x) * share;
    light.y += (0.72 + Math.cos(now / 1000 * 0.13) * 0.1 - mouseY * 1.1 - light.y) * share;
    // When the box covers the hour, its light grows and spills out from behind the box's edge.
    const over = box.getBoundingClientRect(), under = disc.getBoundingClientRect();
    const middle = radius + 3 + width / 2, x = Math.sin(hour / 12 * TURN) * middle, y = -Math.cos(hour / 12 * TURN) * middle;
    const centerX = under.left + radius, centerY = under.top + radius;
    const depth = Math.min(x - over.left + centerX, over.right - centerX - x, y - over.top + centerY, over.bottom - centerY - y);
    gl.uniform3f(at.ring, radius + 3, radius + 3 + width, smooth((depth - 5) / 17));
    gl.uniform3f(at.hands, hour / 12 * TURN, minute / 60 * TURN, second / 60 * TURN);
    gl.uniform2f(at.light, light.x, light.y);
    gl.uniform1f(at.intro, settle((now - began) / INTRO_MS));
    shader?.draw();
  }

  fit();
  // A theme changes inside a view transition, which photographs the page before the next frame.
  const unthemed = onThemeChange(() => { fit(); skip = true; draw(performance.now(), 0.016, 0, 0); });
  return {
    canvas,
    fit,
    draw(now: number, seconds: number, mouseX: number, mouseY: number) { if (!isStill()) draw(now, seconds, mouseX, mouseY); },
    close() { unthemed(); shader.close(); canvas.remove(); },
  };
}
