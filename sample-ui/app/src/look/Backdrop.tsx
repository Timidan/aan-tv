import { useEffect, useRef } from "react"
import { onHead } from "@/lib/heart"

const VERT = "attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }"
const FRAG = `precision highp float;
uniform vec2 size, from, hand; uniform vec3 ground; uniform float t, since, dark;
float dot3(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(dot3(i), dot3(i + vec2(1., 0.)), f.x), mix(dot3(i + vec2(0., 1.)), dot3(i + 1.), f.x), f.y); }
// the height of the cloth: long folds that bend one another
float cloth(vec2 p) { float a = soft(p * .9 + vec2(t * .021, -t * .013)), b = soft(p * 1.6 + vec2(a * 1.7 - t * .017, a + t * .025)); return sin((p.x * .55 + p.y * 1.15 + a * 1.9 + b * 1.1) * 4.2) * .5 + b * .35; }
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) * 2., p = px / 560.; float e = .012;
  vec2 slope = vec2(cloth(p + vec2(e, 0.)) - cloth(p - vec2(e, 0.)), cloth(p + vec2(0., e)) - cloth(p - vec2(0., e))) / (2. * e);
  float far = distance(px, from) - since * 620., ring = exp(-far * far / 9000.) * exp(-since * .95); // one soft wave for each new block
  slope += normalize(px - from + .01) * ring * 9.;
  vec2 off = (px - hand) / 210.; slope += off * exp(-dot(off, off)) * 3.2; // and it gives a little under the pointer
  float light = dot(slope, vec2(-.42, -.9)) * .2; light = light / (1. + abs(light));
  float shade = light * mix(.040, .044, dark) + ring * mix(-.014, .022, dark);
  gl_FragColor = vec4(ground + shade + (dot3(gl_FragCoord.xy + fract(t)) - .5) / 200., 1.);
}`

/** The ground under every page: slow folds of cloth, and a wave that goes out from the block counter when a block is added. It stands still for readers who asked for less motion, and is left out where there is no graphics card to draw it. */
export function Backdrop() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!, gl = c.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true })
    if (!gl) return
    const program = gl.createProgram()!
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s) }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
    gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(gl.getAttribLocation(program, "a")); gl.vertexAttribPointer(gl.getAttribLocation(program, "a"), 2, gl.FLOAT, false, 0, 0)
    const at = (name: string) => gl.getUniformLocation(program, name), u = { size: at("size"), from: at("from"), hand: at("hand"), ground: at("ground"), t: at("t"), since: at("since"), dark: at("dark") }
    const calm = matchMedia("(prefers-reduced-motion: reduce)"), gap = matchMedia("(pointer: coarse)").matches ? 60 : 38 // milliseconds between two pictures
    let frame = 0, last = 0, block = -1e9, x = -1e4, y = -1e4, tx = x, ty = y
    const move = (e: PointerEvent) => { if (e.pointerType !== "mouse" || calm.matches) return; if (tx < 0) { x = e.clientX; y = e.clientY } tx = e.clientX; ty = e.clientY }
    const paint = () => { // the colours in use, and the place of the block counter
      const root = document.documentElement, rgb = getComputedStyle(root).getPropertyValue("--ground").trim(), dark = root.dataset.theme === "dark"
      gl.uniform3fv(u.ground, [1, 3, 5].map((i) => parseInt(rgb.slice(i, i + 2), 16) / 255)); gl.uniform1f(u.dark, dark ? 1 : 0)
    }
    const fit = () => { c.width = Math.ceil(innerWidth / 2); c.height = Math.ceil(innerHeight / 2); // slow folds look the same with half the pixels each way
      gl.viewport(0, 0, c.width, c.height); gl.uniform2f(u.size, c.width, c.height); const r = document.querySelector("[data-block]")?.getBoundingClientRect(); gl.uniform2f(u.from, r?.width ? r.left + r.width / 2 : innerWidth / 2, r?.width ? r.top + r.height / 2 : 0) }
    const draw = (ms: number) => { x += (tx - x) * .14; y += (ty - y) * .14; gl.uniform2f(u.hand, x, y); gl.uniform1f(u.t, 40 + ms / 1000); gl.uniform1f(u.since, calm.matches ? 99 : Math.min(99, (ms - block) / 1000)); gl.drawArrays(gl.TRIANGLES, 0, 3) }
    const loop = (ms: number) => { frame = requestAnimationFrame(loop); if (ms - last < gap) return; last = ms; draw(ms) }
    const go = () => { cancelAnimationFrame(frame); fit(); paint(); draw(performance.now()); if (!calm.matches && !document.hidden && c.getClientRects().length) frame = requestAnimationFrame(loop) }
    const theme = new MutationObserver(go); theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] })
    const quiet = onHead(() => { block = performance.now(); fit() })
    addEventListener("resize", go); addEventListener("pointermove", move, { passive: true }); document.addEventListener("visibilitychange", go); calm.addEventListener("change", go); go(); c.dataset.on = ""
    return () => { cancelAnimationFrame(frame); theme.disconnect(); quiet(); removeEventListener("resize", go); removeEventListener("pointermove", move); document.removeEventListener("visibilitychange", go); calm.removeEventListener("change", go) }
  }, [])
  return <canvas ref={ref} className="lk-ground" aria-hidden />
}
