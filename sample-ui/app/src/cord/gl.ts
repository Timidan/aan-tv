// Draws the panel, its cords and its plugs. One WebGL2 context for the whole page: every view is drawn here and copied out.
import { N } from "./rope"
export type V3 = [number, number, number]
export interface Tube { p: Float32Array; r: number; len: number; a: V3; b: V3; weave: number; dim?: number; boot?: number; closed?: boolean; lift?: number }
/** A turned part: a jack, a plug's cap, its pin, a bead. `s` is radius and height. */
export interface Part { kind: "jack" | "nut" | "cap" | "pin" | "bead" | "lid"; p: V3; axis: V3; s: [number, number]; c: V3; metal?: number; dim?: number; /** Behind the cords, for the painter that has no depth. */ back?: boolean }
export interface Cam { eye: V3; look: V3; up?: V3; f: number } // f: pixels per unit at distance one
export interface Look { ground: V3; ink: V3; dark: boolean }
/** `canvas` is null where there is no WebGL2 and things are drawn flat. */
export interface Painter { canvas: HTMLCanvasElement | null; /** The graphics card has everything it needs. Until then nothing is drawn, and nobody waits. */ ready(): boolean; draw(s: Shot, to: HTMLCanvasElement): void }
export interface Shot { w: number; h: number; scale: number; cam: Cam; tubes: Tube[]; parts: Part[]; look: Look; focus: V3; reach: number; fall?: number; /** How much of it, from the top, is on the screen. */ show?: number; /** Something moves: fewer looks at each shadow, and with a number above 0 other ones in every picture, so that their grain never stands still. */ quick?: number }

const LIGHT: V3 = (() => { const v: V3 = [-.3, .74, 1], l = Math.hypot(...v); return v.map((x) => x / l) as V3 })()
const SHADE = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uDepth; uniform mat4 uLM; uniform vec3 uL, uEye, uGround; uniform float uReach, uFall, uTurn; uniform vec3 uFocus; uniform ivec2 uLooks; out vec4 o;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
vec3 srgb(vec3 c) { return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
float lit(vec3 w, vec3 n) { // one broad light: a shadow is sharp where a thing touches and soft where it hangs clear
  vec4 c = uLM * vec4(w + n * 1.2, 1.); vec3 q = c.xyz * .5 + .5; if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) return 1.;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uTurn * 5.588238, vec2(.06711056, .00583715)))) * 6.2832, unit = .5 / uReach, near = 0., many = 0.;
  for (int i = 0; i < uLooks.x; i++) { float a = turn + float(i) * 2.39996, r = sqrt((float(i) + .5) / float(uLooks.x)) * 30. * unit, d = texture(uDepth, q.xy + r * vec2(cos(a), sin(a))).r; if (d < q.z - .0004) { near += d; many++; } }
  if (many < 1.) return 1.;
  float wide = clamp((q.z - near / many) * 4000. * .34, .9, 34.) * unit, s = 0.;
  for (int i = 0; i < uLooks.y; i++) { float a = turn + float(i) * 2.39996, r = sqrt((float(i) + .5) / float(uLooks.y)) * wide; s += step(q.z - .0004, texture(uDepth, q.xy + r * vec2(cos(a), sin(a))).r); }
  return s / float(uLooks.y);
}
vec3 light(vec3 col, vec3 n, vec3 w, float gloss, float s) {
  float amb = .40, key = (1. - amb) / uL.z, d = max(0., dot(n, uL)); vec3 v = normalize(uEye - w), h = normalize(v + uL);
  float sky = .5 + .5 * n.y, low = clamp(.55 + w.z / 26., .55, 1.);
  vec3 c = col * (amb * (.74 + .52 * sky) * mix(1., low, 1. - abs(n.z) * step(w.z, .01)) + key * d * s);
  c += gloss * pow(max(0., dot(n, h)), mix(14., 60., gloss)) * s * .55 + gloss * .10 * pow(1. - max(0., dot(n, v)), 3.);
  return c;
}
float falls(vec3 w) { return uFall > 0. ? mix(1., .5, uFall * smoothstep(.15, 1.5, length((w - uFocus).xy * vec2(1., .8)) / uReach)) : 1.; }`
const PANEL_V = `#version 300 es
layout(location=0) in vec2 a; uniform mat4 uM; uniform vec3 uFocus; out vec3 w; void main() { w = vec3(uFocus.xy + a * 20000., 0.); gl_Position = uM * vec4(w, 1.); }`
const PANEL_F = `${SHADE}
in vec3 w; // only the shadows, to lie on whatever is under the canvas. The light is broad, so some of it gets round a cord
void main() { float s = lit(w, vec3(0., 0., 1.)); o = vec4(0., 0., 0., 1. - pow(.4 * mix(.6, 1., s) + .6 * s, 1. / 2.2)); }`
const TUBE_V = `#version 300 es
precision highp sampler2D;
layout(location=0) in vec2 g; layout(location=1) in vec4 i0; layout(location=2) in vec4 i1; layout(location=3) in vec4 i2;
uniform mat4 uM; uniform sampler2D uRope; out vec3 w, n, tx, bn; out vec4 k; flat out vec4 f0, f1, f2;
float along(int i, int row) { return texelFetch(uRope, ivec2(i * 2, row), 0).w; }
const int N = ${N};
vec3 at(int i, bool loop, int row) { if (loop) i = (i + N - 1) % (N - 1); if (i < 0) return 2. * texelFetch(uRope, ivec2(0, row), 0).xyz - texelFetch(uRope, ivec2(2, row), 0).xyz;
  if (i > N - 1) return 2. * texelFetch(uRope, ivec2(2 * N - 2, row), 0).xyz - texelFetch(uRope, ivec2(2 * N - 4, row), 0).xyz; return texelFetch(uRope, ivec2(i * 2, row), 0).xyz; }
void main() {
  int row = int(i0.x), fl = int(i2.w); bool loop = (fl & 4) > 0; float x = g.x * float(N - 1); int i = min(int(x), N - 2); float f = x - float(i);
  vec3 a = at(i - 1, loop, row), b = at(i, loop, row), c = at(i + 1, loop, row), d = at(i + 2, loop, row);
  vec3 p = .5 * (2. * b + (c - a) * f + (2. * a - 5. * b + 4. * c - d) * f * f + (3. * b - a - 3. * c + d) * f * f * f);
  vec3 T = normalize(c - a + 2. * (2. * a - 5. * b + 4. * c - d) * f + 3. * (3. * b - a - 3. * c + d) * f * f);
  vec3 U = mix(texelFetch(uRope, ivec2(i * 2 + 1, row), 0).xyz, texelFetch(uRope, ivec2(i * 2 + 3, row), 0).xyz, f); U = normalize(U - T * dot(U, T)); vec3 B = cross(T, U);
  float r = i0.y, s = mix(along(i, row), along(i + 1, row), f), bl = 13. + r * 2.1, e = 1e5; if ((fl & 1) > 0) e = s; if ((fl & 2) > 0) e = min(e, along(N - 1, row) - s);
  float boot = 1. - smoothstep(bl - 2., bl, e); if (boot > 0.) r = mix(r, r * 1.16 + 1.8 + .7 * cos(e * 6.2832 / 6.) * step(bl * .4, e) , boot);
  float A = g.y * 6.28318531; n = cos(A) * U + sin(A) * B; w = p + n * r; tx = T; bn = -sin(A) * U + cos(A) * B; k = vec4(s, g.y, boot, r); f0 = i0; f1 = i1; f2 = i2; gl_Position = uM * vec4(w, 1.);
}`
const TUBE_F = `${SHADE}
in vec3 w, n, tx, bn; in vec4 k; flat in vec4 f0, f1, f2;
// Two families of strands wind opposite ways and pass over and under. The weave says which strands take the second colour.
void main() {
  vec3 A = lin(f1.rgb), B = lin(f2.rgb), N0 = normalize(n), col; float gloss = .05;
  if (k.z > .5) { col = A * .8; gloss = .16; }
  else {
    float K = 12., r = f0.y, u = k.y * K, v = k.x / (6.28318 * r) * K * .86; float p = u + v, q = u - v; int i = int(floor(p)) + 1200, j = int(floor(q)) + 1200, W = int(f0.w);
    bool top = ((i + j) & 1) == 0; // plain weave
    bool a2, b2; // second colour, in either family
    if (W == 0) { a2 = i % 12 < 3; b2 = a2; if (!top) a2 = b2 = i % 12 < 3; }                     // one broad tracer
    else if (W == 1) { a2 = i % 6 < 3; b2 = a2; }                                                 // two-start spiral
    else if (W == 2) { a2 = i % 6 < 2; b2 = j % 6 < 2; }                                          // crossed tracers, a net
    else if (W == 3) { a2 = (i % 6 < 3) != (j % 6 < 3); b2 = a2; }                                // checks
    else if (W == 4) { a2 = mod(k.x, r * 5.) < r * 1.7; b2 = a2; }                                // bands
    else if (W == 5) { a2 = (i % 4 < 2); b2 = !(j % 4 < 2); }                                     // salt and pepper
    else if (W == 6) { a2 = (abs(k.y - .5) * 4. + k.x / (r * 2.6)) - floor(abs(k.y - .5) * 4. + k.x / (r * 2.6)) < .5; b2 = a2; } // chevrons
    else { a2 = i % 12 < 2; b2 = a2; }                                                            // the reader's own cord: thin tracer
    float fw = max(fwidth(p), fwidth(q)), fine = 1. - smoothstep(.25, .8, fw);
    col = mix(A, B, float(top ? a2 : b2)); float x = fract(top ? p : q) - .5, y = fract(top ? q : p) - .5;
    vec3 across = normalize(top ? bn / 1. + tx * .86 : bn - tx * .86);
    N0 = normalize(N0 + across * x * 1.5 * fine + normalize(cross(across, n)) * y * .5 * fine);
    float yarn = 1. - smoothstep(.02, .12, fw); if (yarn > 0.) { float z = sin(x * 44. + y * 9.); N0 = normalize(N0 + across * z * .16 * yarn); col *= 1. + .07 * z * yarn; }
    col *= mix(1., .62 + .5 * (1. - 4. * x * x) * (1. - 1.6 * y * y), fine);
    vec3 view = normalize(uEye - w); col += (vec3(1.) - col) * .10 * pow(1. - max(0., dot(normalize(n), view)), 2.5); // cloth catches light at its edge
  }
  float s = dot(N0, uL) > 0. ? lit(w, normalize(n)) : 0.; vec3 c = light(col, N0, w, gloss, s) * falls(w);
  o = vec4(srgb(mix(c, lin(uGround), f1.w)), 1.);
}`
const PART_V = `#version 300 es
layout(location=0) in vec4 g; layout(location=1) in vec2 h; layout(location=2) in vec4 i0; layout(location=3) in vec4 i1; layout(location=4) in vec4 i2; layout(location=5) in vec2 i3;
uniform mat4 uM; out vec3 w, n; flat out vec4 f2; flat out float dim; out float bore;
void main() { vec3 a = i1.xyz, x = normalize(abs(a.z) > .9 ? cross(vec3(0., 1., 0.), a) : cross(vec3(0., 0., 1.), a)), y = cross(a, x);
  vec2 cs = vec2(cos(h.x), sin(h.x)), cn = vec2(cos(h.y), sin(h.y)); w = i0.xyz + (x * cs.x + y * cs.y) * g.x * i0.w + a * g.y * i1.w; n = normalize((x * cn.x + y * cn.y) * g.z / i0.w + a * g.w / i1.w);
  f2 = i2; dim = i3.x; bore = g.x; gl_Position = uM * vec4(w, 1.); }`
const PART_F = `${SHADE}
in vec3 w, n; flat in vec4 f2; flat in float dim; in float bore; uniform int uHole;
void main() { vec3 N0 = normalize(n), col = lin(f2.rgb); float m = f2.w; if (uHole == 1 && bore < .5) col *= .06;
  vec3 v = normalize(uEye - w), r = reflect(-v, N0); vec3 c = light(col * mix(1., .62, step(.5, m)), N0, w, .22 + .5 * m, lit(w, N0));
  if (m > .5) c += col * (.10 + .45 * smoothstep(-.1, .9, r.y)); // satin metal: brighter where it faces the light, nothing mirrored
  o = vec4(srgb(mix(c * falls(w), lin(uGround), dim)), 1.); }`
const DEPTH_F = `#version 300 es
precision highp float; IN void main() { if (DIM > .01 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) < DIM * 1.05) discard; }` // a cord set aside keeps a fainter shadow

type M4 = number[]
const mul = (a: M4, b: M4): M4 => { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return o }
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const unit = (a: V3): V3 => { const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const view = (eye: V3, look: V3, up: V3): M4 => { const z = unit(sub(eye, look)), x = unit(cross(up, z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1] }
export const project = (cam: Cam, w: number, h: number): M4 => {
  const far = 40000, nearz = 12, P = [2 * cam.f / w, 0, 0, 0, 0, 2 * cam.f / h, 0, 0, 0, 0, -(far + nearz) / (far - nearz), -1, 0, 0, -2 * far * nearz / (far - nearz), 0]
  return mul(P, view(cam.eye, cam.look, cam.up ?? [0, 1, 0]))
}
export const toScreen = (m: M4, p: V3, w: number, h: number): [number, number, number] => { const q = [0, 1, 2, 3].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]); return [(q[0] / q[3] * .5 + .5) * w, (.5 - q[1] / q[3] * .5) * h, q[3]] }

// profiles, from the base up: [radius, height]
const round = (r0: number, h0: number, r1: number, h1: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI / 2; return [r0 + (r1 - r0) * (1 - Math.cos(a)), h0 + (h1 - h0) * Math.sin(a)] })
const profiles = (n: number): Record<Part["kind"], [number, number][]> => ({
  jack: [[1, 0], ...round(1, .5, .82, 1, n), [.62, 1], ...round(.62, 1, .5, .8, n >> 1), [.5, .02], [0, .02]],
  nut: [[1, 0], ...round(1, .5, .86, 1, n), [.62, 1], ...round(.62, 1, .5, .8, n >> 1), [.5, .02], [0, .02]],
  cap: [[.9, 0], [1, .06], ...round(1, .62, .74, 1, n), [.6, 1], ...round(.6, 1, .5, .9, n >> 1), [0, .9]],
  lid: [[1, 0], ...round(1, .4, .8, 1, n), [0, 1]],
  pin: [[0, -1], [.45, -.97], [.8, -.88], [.5, -.78], [.92, -.7], [1, -.66], [1, 0]],
  bead: [[.8, -.5], ...round(.8, -.5, 1, -.12, n), [1, .12], ...round(1, .12, .8, .5, n)],
})

export function createGl(shadow: number): Painter | null {
  const canvas = document.createElement("canvas"), gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
  if (!gl) return null
  gl.getExtension("EXT_color_buffer_float"); const beside = gl.getExtension("KHR_parallel_shader_compile")
  const make = (vs: string, fs: string) => {
    const p = gl.createProgram(); for (const [t, c] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const s = gl.createShader(t)!; gl.shaderSource(s, c); gl.compileShader(s); gl.attachShader(p, s) }
    gl.linkProgram(p) // whether it worked is asked in `ready`: to ask here is to wait for it
    const at = new Map<string, WebGLUniformLocation | null>(); return { p, u: (n: string) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n)! } }
  }
  const panel = make(PANEL_V, PANEL_F), tube = make(TUBE_V, TUBE_F), part = make(PART_V, PART_F), tubeD = make(TUBE_V, DEPTH_F.replace("IN", "flat in vec4 f1;").replaceAll("DIM", "f1.w")), partD = make(PART_V, DEPTH_F.replace("IN", "flat in float dim;").replaceAll("DIM", "dim"))
  const buffer = (data: Float32Array | Uint16Array, kind: number = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b }
  const vao = (stride: number[], base: WebGLBuffer, inst: number[], index: Uint16Array) => { // interleaved base attributes, then interleaved per-instance ones
    const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, base); let at = 0, loc = 0, all = stride.reduce((a, b) => a + b) * 4
    for (const n of stride) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc++, n, gl.FLOAT, false, all, at); at += n * 4 }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib); at = 0; all = inst.reduce((a, b) => a + b, 0) * 4
    for (const n of inst) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, all, at); gl.vertexAttribDivisor(loc++, 1); at += n * 4 }
    buffer(index, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); return { v, ib, count: index.length }
  }
  const hose = (R: number, S: number) => {
    const grid: number[] = [], idx: number[] = []
    for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) grid.push(i / R * .25 + (.5 - .5 * Math.cos(i / R * Math.PI)) * .75, j / S) // closer together at the ends, where the shape changes
    for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; idx.push(a, a + 1, b, a + 1, b + 1, b) }
    return vao([2], buffer(new Float32Array(grid)), [4, 4, 4], new Uint16Array(idx))
  }
  // a triangle smaller than a pixel costs as much as a large one: what is small on the screen has few of them. Close up, nearer than most, and far: a long cord, a short one
  const hoses = [hose(150, 20), hose(100, 14), hose(90, 10), hose(44, 10)], CLOSE = [36, 13]
  const quad = vao([2], buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), [], new Uint16Array([0, 1, 2, 2, 1, 3]))
  const lathe = (prof: [number, number][], segs: number) => {
    const v: number[] = [], ix: number[] = [], nor = prof.slice(1).map((q, i) => { const dr = q[0] - prof[i][0], dh = q[1] - prof[i][1], l = Math.hypot(dr, dh) || 1; return [dh / l, -dr / l] })
    const flat = segs < 9
    for (let e = 0; e < prof.length - 1; e++) for (let s = 0; s < segs; s++) {
      const base = v.length / 6, soft = (j: number) => { const m = nor[j]; return m && m[0] * nor[e][0] + m[1] * nor[e][1] > .7 ? [m[0] + nor[e][0], m[1] + nor[e][1]] : nor[e] }, lo = soft(e - 1), hi = soft(e + 1)
      for (const [o, up] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const q = prof[e + up], m = up ? hi : lo, a = (s + o) / segs * Math.PI * 2; v.push(q[0], q[1], m[0], m[1], a, flat && q[0] > .7 ? (s + .5) / segs * Math.PI * 2 : a) }
      ix.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
    }
    return vao([4, 2], buffer(new Float32Array(v)), [4, 4, 4, 2], new Uint16Array(ix))
  }
  const turned = [[6, 30], [4, 20], [2, 12]].map(([n, segs]) => Object.entries(profiles(n)).map(([k, p]) => [k, lathe(p, k === "nut" ? 6 : segs)] as const)), shapes = new Map(turned.flatMap((l, far) => l.map(([k, v]) => [k + far, v] as const)))
  const ropeT = gl.createTexture(), depthT = gl.createTexture(), fbo = gl.createFramebuffer()
  const set = (t: WebGLTexture, min: number, mag: number) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE) }
  set(ropeT, gl.NEAREST, gl.NEAREST); set(depthT, gl.NEAREST, gl.NEAREST)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, shadow, shadow, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null)
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthT, 0); gl.drawBuffers([gl.NONE])
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE)
  const all = [panel, tube, part, tubeD, partD]; let done = false

  return {
    canvas,
    ready() {
      if (done || (beside && !all.every((a) => gl.getProgramParameter(a.p, beside.COMPLETION_STATUS_KHR)))) return done
      for (const a of all) if (!gl.getProgramParameter(a.p, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(a.p))
      return done = true
    },
    /** Draws it and copies it to `to`. The surface behind it only ever grows: to make it anew, the page waits for the graphics card. */
    draw(s: Shot, to: HTMLCanvasElement) {
      const W = Math.round(s.w * s.scale), H = Math.round(s.h * s.scale), seen = Math.min(H, Math.round((s.show ?? s.h) * s.scale)); if (canvas.width < W) canvas.width = W; if (canvas.height < seen) canvas.height = seen
      // every cord's points and the way "up" goes round it, carried along so the braid never twists
      const rows = Math.max(1, s.tubes.length), tex = new Float32Array(N * 2 * 4 * rows)
      const M = project(s.cam, s.w, s.h), size = (r: number, x: number, y: number, z: number) => r * s.scale * s.cam.f / Math.max(1, M[3] * x + M[7] * y + M[11] * z + M[15]), rank = (px: number) => (px > CLOSE[0] ? 0 : px > CLOSE[1] ? 1 : 2), inst: number[][] = [[], [], [], []] // how large it is on the screen
      s.tubes.forEach((t, row) => {
        let U: V3 = [0, 0, 1], T: V3 = [1, 0, 0], run = 0
        for (let i = 0; i < N; i++) {
          const a = (t.closed && i === 0 ? N - 2 : Math.max(0, i - 1)) * 3, b = (t.closed && i === N - 1 ? 1 : Math.min(N - 1, i + 1)) * 3; T = unit([t.p[b] - t.p[a], t.p[b + 1] - t.p[a + 1], t.p[b + 2] - t.p[a + 2]])
          if (!i && Math.abs(T[2]) > .9) U = [1, 0, 0]; const d = dot(U, T); U = unit([U[0] - T[0] * d, U[1] - T[1] * d, U[2] - T[2] * d])
          const k = i * 3, o = (row * N + i) * 8, x = t.p[k], y = t.p[k + 1], z = t.p[k + 2]; if (i) { const dx = x - t.p[k - 3], dy = y - t.p[k - 2], dz = z - t.p[k - 1]; run += Math.sqrt(dx * dx + dy * dy + dz * dz) }
          tex[o] = x; tex[o + 1] = y; tex[o + 2] = z; tex[o + 3] = run; tex[o + 4] = U[0]; tex[o + 5] = U[1]; tex[o + 6] = U[2]
        }
        let big = 0; for (let k = 0; k < N * 3; k += 15) big = Math.max(big, size(t.r, t.p[k], t.p[k + 1], t.p[k + 2]))
        const far = rank(big); inst[far < 2 ? far : t.len > 500 ? 2 : 3].push(row, t.r, t.len, t.weave, ...t.a, t.dim ?? 0, ...t.b, (t.boot ?? 0) | (t.closed ? 4 : 0))
      })
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ropeT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N * 2, rows, 0, gl.RGBA, gl.FLOAT, tex)
      inst.forEach((l, i) => { if (l.length) { gl.bindBuffer(gl.ARRAY_BUFFER, hoses[i].ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(l), gl.DYNAMIC_DRAW) } })
      const by = new Map<string, number[]>(); for (const p of s.parts) { const k = p.kind + rank(size(p.s[0], ...p.p)), l = by.get(k) ?? []; l.push(...p.p, p.s[0], ...p.axis, p.s[1], ...p.c, p.metal ?? 0, p.dim ?? 0, 0); by.set(k, l) }
      for (const [k, l] of by) { gl.bindBuffer(gl.ARRAY_BUFFER, shapes.get(k)!.ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(l), gl.DYNAMIC_DRAW) }
      const e = s.reach, LM = mul([1 / e, 0, 0, 0, 0, 1 / e, 0, 0, 0, 0, -2 / 4000, 0, 0, 0, -1, 1], view([s.focus[0] + LIGHT[0] * 2000, s.focus[1] + LIGHT[1] * 2000, s.focus[2] + LIGHT[2] * 2000], s.focus, [0, 1, 0]))
      const solids = (deep: boolean) => {
        const a = deep ? tubeD : tube; gl.useProgram(a.p); common(a, deep); gl.uniform1i(a.u("uRope"), 0)
        inst.forEach((l, i) => { if (l.length) { gl.bindVertexArray(hoses[i].v); gl.drawElementsInstanced(gl.TRIANGLES, hoses[i].count, gl.UNSIGNED_SHORT, 0, l.length / 12) } })
        const b = deep ? partD : part; gl.useProgram(b.p); common(b, deep)
        for (const [k, l] of by) { if (!deep) gl.uniform1i(b.u("uHole"), /^(jack|nut)/.test(k) ? 1 : 0); const v = shapes.get(k)!; gl.bindVertexArray(v.v); gl.drawElementsInstanced(gl.TRIANGLES, v.count, gl.UNSIGNED_SHORT, 0, l.length / 14) }
      }
      const common = (a: ReturnType<typeof make>, deep: boolean, ground = false) => {
        gl.uniformMatrix4fv(a.u("uM"), false, deep ? LM : M); if (deep) return
        gl.uniformMatrix4fv(a.u("uLM"), false, LM); gl.uniform3fv(a.u("uL"), LIGHT); gl.uniform3fv(a.u("uEye"), s.cam.eye); gl.uniform3fv(a.u("uGround"), s.look.ground)
        gl.uniform1f(a.u("uReach"), e); gl.uniform1f(a.u("uFall"), s.fall ?? 0); gl.uniform3fv(a.u("uFocus"), s.focus); gl.uniform1i(a.u("uDepth"), 1); gl.uniform1f(a.u("uTurn"), (s.quick ?? 0) % 64); const few = s.quick !== undefined; gl.uniform2i(a.u("uLooks"), few ? ground ? 9 : 5 : 20, few ? ground ? 14 : 8 : 44) // on a braid the grain does not show
      }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, shadow, shadow); gl.clear(gl.DEPTH_BUFFER_BIT); solids(true)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, canvas.height - H, W, H); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, canvas.height - seen, W, seen); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, depthT)
      solids(false)
      gl.useProgram(panel.p); common(panel, false, true); gl.bindVertexArray(quad.v); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0)
      gl.bindVertexArray(null); gl.disable(gl.SCISSOR_TEST)
      const x = to.getContext("2d")!; if (to.width !== W || to.height !== seen) { to.width = W; to.height = seen } x.globalCompositeOperation = "copy"; x.drawImage(canvas, 0, 0, W, seen, 0, 0, W, seen)
    },
  }
}
