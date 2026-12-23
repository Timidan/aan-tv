/**
 * Hardware-accelerated WebGL Bayer matrix dithering renderer for RoomStage.
 * Falls back seamlessly to CPU if WebGL is unavailable.
 */

const VERTEX_SHADER = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = (a_position + 1.0) * 0.5;
  // flip y so UV 0,0 is top-left
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`

const FRAGMENT_SHADER = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_image;
uniform float u_zoom;
uniform float u_pan;
uniform float u_exposure;
uniform vec3 u_bone;
uniform vec3 u_ground;
uniform vec4 u_crop;
uniform float u_bayer[64];

void main() {
  vec2 coord = (v_uv - 0.5) / u_zoom + 0.5 + vec2(u_pan, 0.0);
  vec2 v = (v_uv - 0.5) * 2.0;
  float vignette = 1.0 - 0.5 * min(1.0, v.x * v.x * 0.6 + v.y * v.y * 1.1);

  if (coord.x < 0.0 || coord.x > 1.0 || coord.y < 0.0 || coord.y > 1.0) {
    gl_FragColor = vec4(u_ground, 1.0);
    return;
  }

  vec2 texCoord = vec2(u_crop.x + coord.x * u_crop.z, u_crop.y + coord.y * u_crop.w);
  vec4 tex = texture2D(u_image, texCoord);
  float lum = pow(tex.r, 1.15);
  float val = lum * u_exposure * vignette;

  int x = int(mod(gl_FragCoord.x, 8.0));
  int y = int(mod(gl_FragCoord.y, 8.0));
  int idx = y * 8 + x;

  float threshold = 0.5;
  for (int i = 0; i < 64; i++) {
    if (i == idx) {
      threshold = u_bayer[i];
      break;
    }
  }

  gl_FragColor = vec4(val > threshold ? u_bone : u_ground, 1.0);
}
`

const BAYER_VALUES = new Float32Array([
  0.5 / 64, 32.5 / 64,  8.5 / 64, 40.5 / 64,  2.5 / 64, 34.5 / 64, 10.5 / 64, 42.5 / 64,
 48.5 / 64, 16.5 / 64, 56.5 / 64, 24.5 / 64, 50.5 / 64, 18.5 / 64, 58.5 / 64, 26.5 / 64,
 12.5 / 64, 44.5 / 64,  4.5 / 64, 36.5 / 64, 14.5 / 64, 46.5 / 64,  6.5 / 64, 38.5 / 64,
 60.5 / 64, 28.5 / 64, 52.5 / 64, 20.5 / 64, 62.5 / 64, 30.5 / 64, 54.5 / 64, 22.5 / 64,
  3.5 / 64, 35.5 / 64, 11.5 / 64, 43.5 / 64,  1.5 / 64, 33.5 / 64,  9.5 / 64, 41.5 / 64,
 51.5 / 64, 19.5 / 64, 59.5 / 64, 27.5 / 64, 49.5 / 64, 17.5 / 64, 57.5 / 64, 25.5 / 64,
 15.5 / 64, 47.5 / 64,  7.5 / 64, 39.5 / 64, 13.5 / 64, 45.5 / 64,  5.5 / 64, 37.5 / 64,
 63.5 / 64, 31.5 / 64, 55.5 / 64, 23.5 / 64, 61.5 / 64, 29.5 / 64, 53.5 / 64, 21.5 / 64,
])

export interface WebGLBayerRenderer {
  render: (params: {
    width: number
    height: number
    zoom: number
    pan: number
    exposure: number
    bone: readonly [number, number, number]
    ground: readonly [number, number, number]
    crop: { x: number; y: number; w: number; h: number }
  }) => HTMLCanvasElement | null
  destroy: () => void
}

export function createWebGLBayerRenderer(image: HTMLImageElement): WebGLBayerRenderer | null {
  const canvas = document.createElement("canvas")
  const gl = canvas.getContext("webgl", { antialias: false, depth: false, preserveDrawingBuffer: true })
  if (!gl) return null

  function createShader(type: number, source: string) {
    const shader = gl!.createShader(type)
    if (!shader) return null
    gl!.shaderSource(shader, source)
    gl!.compileShader(shader)
    if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
      gl!.deleteShader(shader)
      return null
    }
    return shader
  }

  const vs = createShader(gl.VERTEX_SHADER, VERTEX_SHADER)
  const fs = createShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
  if (!vs || !fs) return null

  const program = gl.createProgram()
  if (!program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    return null
  }
  gl.useProgram(program)

  // Full-screen quad
  const quadBuffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  )

  const posLoc = gl.getAttribLocation(program, "a_position")
  gl.enableVertexAttribArray(posLoc)
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

  // Upload image texture
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)

  // Uniform locations
  const uZoom = gl.getUniformLocation(program, "u_zoom")
  const uPan = gl.getUniformLocation(program, "u_pan")
  const uExposure = gl.getUniformLocation(program, "u_exposure")
  const uBone = gl.getUniformLocation(program, "u_bone")
  const uGround = gl.getUniformLocation(program, "u_ground")
  const uCrop = gl.getUniformLocation(program, "u_crop")
  const uBayer = gl.getUniformLocation(program, "u_bayer")
  const uImage = gl.getUniformLocation(program, "u_image")

  gl.uniform1i(uImage, 0)
  gl.uniform1fv(uBayer, BAYER_VALUES)

  return {
    render: ({ width, height, zoom, pan, exposure, bone, ground, crop }) => {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
        gl.viewport(0, 0, width, height)
      }

      gl.useProgram(program)
      gl.uniform1f(uZoom, zoom)
      gl.uniform1f(uPan, pan)
      gl.uniform1f(uExposure, exposure)
      gl.uniform3f(uBone, bone[0] / 255, bone[1] / 255, bone[2] / 255)
      gl.uniform3f(uGround, ground[0] / 255, ground[1] / 255, ground[2] / 255)
      gl.uniform4f(uCrop, crop.x, crop.y, crop.w, crop.h)

      gl.drawArrays(gl.TRIANGLES, 0, 6)
      return canvas
    },
    destroy: () => {
      gl.deleteTexture(texture)
      gl.deleteBuffer(quadBuffer)
      gl.deleteProgram(program)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
    },
  }
}
