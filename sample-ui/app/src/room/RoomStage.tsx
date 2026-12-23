
import { useEffect, useRef } from 'react';
import { useTheme } from '@/components/ThemeToggle';

import { ROOM_MARK_STATE_SHORT, type RoomMark } from './marks';

/** The photo resolves on scroll. The data marks stay visible in every frame. */
/** The prototype's ordered dither matrix, normalised to thresholds. */
const BAYER: readonly (readonly number[])[] = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
].map((row) => row.map((value) => (value + 0.5) / 64));

type Rgb = readonly [number, number, number];
/** Dither dot and ground per theme. Dark lights the bright parts of the room: bone dots on black, a screen's
 *  glow. Paper prints the photograph as a positive: black ink where the room is dark, bare paper where a monitor
 *  is lit. */
const PALETTE: Record<'dark' | 'paper', { dot: Rgb; ground: Rgb }> = {
  dark: { dot: [232, 224, 213], ground: [10, 10, 10] },
  paper: { dot: [0, 0, 0], ground: [242, 239, 232] },
};
const css = ([r, g, b]: Rgb, a = 1) => `rgba(${r},${g},${b},${a})`;

/** The crop of the photograph the prototype takes, in source fractions. */
const CROP = { x: 0.02, y: 0, w: 0.98, h: 0.62 };

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const ease = (from: number, to: number, at: number) => clamp01((at - from) / (to - from));
const smooth = (x: number) => x * x * (3 - 2 * x);

export function RoomStage({
  marks,
  photoSrc,
  label,
  onPick,
}: {
  readonly marks: readonly RoomMark[];
  readonly photoSrc: string;
  /** What the drawing is, for a reader who cannot see it. */
  readonly label: string;
  /** Called with the mark under a click or a tap. */
  readonly onPick?: (mark: RoomMark) => void;
}) {
  const stageRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const theme = useTheme();
  const pickRef = useRef(onPick);
  useEffect(() => { pickRef.current = onPick; });

  useEffect(() => {
    const { dot: BONE, ground: GROUND } = PALETTE[theme];
    const paper = theme === 'paper';
    // proof comes from the theme's token, so paper gets its own ink. Unknown is drawn as faded ink, because paper's
    // unknown token is the same black as its ink and the two paid states would otherwise look identical.
    const PROOF = getComputedStyle(document.documentElement).getPropertyValue('--aan-proof').trim();
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const tip = tipRef.current;
    if (stage === null || canvas === null) return;
    // A canvas with no 2d context is an environment without one, not an error to
    // report: the page's readings are all in the document already, and the
    // arena simply stays unpainted.
    let context: CanvasRenderingContext2D | null = null;
    try {
      context = canvas.getContext('2d');
    } catch {
      context = null;
    }
    if (context === null) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const image = new Image();
    let disposed = false;

    let width = 0;
    let height = 0;
    const fine = 1;
    let ratio = 1;
    let fineWidth = 0;
    let fineHeight = 0;
    let luminance = new Float32Array(0);
    let cropX = 0;
    let cropY = 0;
    let cropWidth = 0;
    let cropHeight = 0;
    let out: HTMLCanvasElement | null = null;
    let outContext: CanvasRenderingContext2D | null = null;
    let progress = reduce ? 1 : 0;
    let hover = -1;
    let positions: { x: number; y: number }[] = [];
    // The scene is redrawn only when something moved it. `frameHandle` is the
    // one frame that is allowed to be outstanding: a scroll burst that fires
    // many times between two paints coalesces into that single frame, and a
    // page that nobody is touching schedules nothing at all.
    let frameHandle = 0;

    function layout() {
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas!.clientWidth;
      height = canvas!.clientHeight;
      if (width === 0 || height === 0) return;
      canvas!.width = Math.round(width * ratio);
      canvas!.height = Math.round(height * ratio);
      context!.setTransform(ratio, 0, 0, ratio, 0, 0);

      fineWidth = Math.ceil(width / fine);
      fineHeight = Math.ceil(height / fine);

      const sourceX = CROP.x * image.naturalWidth;
      const sourceY = CROP.y * image.naturalHeight;
      const sourceWidth = CROP.w * image.naturalWidth;
      const sourceHeight = CROP.h * image.naturalHeight;
      const scale = Math.max(fineWidth / sourceWidth, fineHeight / sourceHeight) * 1.06;
      cropWidth = sourceWidth * scale;
      cropHeight = sourceHeight * scale;
      cropX = (fineWidth - cropWidth) / 2;
      cropY = (fineHeight - cropHeight) * 0.25;

      const sample = document.createElement('canvas');
      sample.width = fineWidth;
      sample.height = fineHeight;
      const sampleContext = sample.getContext('2d');
      if (sampleContext === null) return;
      sampleContext.fillStyle = '#000';
      sampleContext.fillRect(0, 0, fineWidth, fineHeight);
      sampleContext.drawImage(
        image,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        cropX,
        cropY,
        cropWidth,
        cropHeight,
      );
      const data = sampleContext.getImageData(0, 0, fineWidth, fineHeight).data;
      luminance = new Float32Array(fineWidth * fineHeight);
      for (let index = 0; index < fineWidth * fineHeight; index += 1) {
        luminance[index] = Math.pow(data[index * 4]! / 255, 1.15);
      }

      out = document.createElement('canvas');
      outContext = out.getContext('2d');
    }

    function readProgress() {
      if (reduce) return;
      const box = stage!.getBoundingClientRect();
      progress = clamp01(-box.top / Math.max(box.height, 1));
    }

    function frame() {
      if (out === null || outContext === null || fineWidth === 0) return;
      const p = progress;
      const resolution = smooth(ease(0.05, 0.55, p));
      const cell = Math.round(1 - resolution) + fine;
      const exposure = 0.48 + 0.1 * resolution;

      // A cell is a whole number of device pixels. At a display scaling or zoom such as 1.25 a 2 px cell is 2.5
      // device pixels, and drawn through the scaled context it came out 2 or 3 pixels wide by turns, which
      // printed a lattice over the whole halftone.
      const cellDevice = Math.max(1, Math.round(cell * ratio));
      const cellCss = cellDevice / ratio;
      const columns = Math.ceil(width / cellCss);
      const rows = Math.ceil(height / cellCss);
      if (out.width !== columns || out.height !== rows) {
        out.width = columns;
        out.height = rows;
      }

      const frameData = outContext.createImageData(columns, rows);
      const pixels = frameData.data;
      const step = cellCss / fine;
      for (let y = 0; y < rows; y += 1) {
        for (let x = 0; x < columns; x += 1) {
          const sourceX = (x + 0.5) * step;
          const sourceY = (y + 0.5) * step;
          const ix = sourceX | 0;
          const iy = sourceY | 0;
          const inside = ix >= 0 && iy >= 0 && ix < fineWidth && iy < fineHeight;
          const vx = (x / columns - 0.5) * 2;
          const vy = (y / rows - 0.5) * 2;
          const vignette = 1 - 0.5 * Math.min(1, vx * vx * 0.6 + vy * vy * 1.1);
          const light = inside ? luminance[iy * fineWidth + ix]! : 0;
          // dark: a dot where the room is bright. paper: ink where it is dark, heavier toward the edges.
          const lit = (paper ? (1 - light * vignette) * exposure : light * exposure * vignette) > BAYER[y & 7]![x & 7]!;
          const offset = (y * columns + x) * 4;
          const colour = lit ? BONE : GROUND;
          pixels[offset] = colour[0];
          pixels[offset + 1] = colour[1];
          pixels[offset + 2] = colour[2];
          pixels[offset + 3] = 255;
        }
      }
      outContext.putImageData(frameData, 0, 0);
      context!.setTransform(1, 0, 0, 1, 0, 0);
      context!.imageSmoothingEnabled = false;
      context!.fillStyle = css(GROUND);
      context!.fillRect(0, 0, canvas!.width, canvas!.height);
      context!.drawImage(out, 0, 0, columns, rows, 0, 0, columns * cellDevice, rows * cellDevice);
      context!.setTransform(ratio, 0, 0, ratio, 0, 0);

      // The canvas has its own grid cell, separate from the controls and headline.
      positions = marks.map(mark => ({
        x: 16 + mark.u * (width - 32),
        y: 18 + mark.v * (height - 36) * 1.45,
      }));
      marks.forEach((mark, index) => {
        const at = positions[index]!;
        const half = 4;
        context!.fillStyle = css(GROUND);
        context!.fillRect(at.x - half - 1.5, at.y - half - 1.5, half * 2 + 3, half * 2 + 3);
        if (mark.observed === 'current') {
          context!.fillStyle = '#FF3D00';
        } else if (mark.tone !== undefined && mark.tone !== 'hollow') {
          context!.fillStyle = mark.tone === 'bone' ? css(BONE, 0.92) : mark.tone === 'unknown' ? css(BONE, 0.55) : PROOF;
        } else if (mark.tone === undefined) {
          context!.fillStyle = mark.observed === 'none'
            ? css(BONE, 0.55)
            : css(BONE, 0.92);
        }
        // a hollow mark is an outline on its dark square: a closed ask that paid nothing
        if (mark.tone === 'hollow' && mark.observed !== 'current') {
          context!.strokeStyle = css(BONE, 0.92);
          context!.lineWidth = 1.5;
          context!.strokeRect(at.x - half + 0.75, at.y - half + 0.75, half * 2 - 1.5, half * 2 - 1.5);
        } else {
          context!.fillRect(at.x - half, at.y - half, half * 2, half * 2);
        }
        if (index === hover) {
          context!.strokeStyle = css(BONE);
          context!.lineWidth = 1;
          context!.strokeRect(at.x - 9, at.y - 9, 18, 18);
        }
      });

    }

    function schedule() {
      if (frameHandle !== 0) return;
      frameHandle = window.requestAnimationFrame(() => {
        frameHandle = 0;
        frame();
      });
    }

    function onScroll() {
      const previous = progress;
      readProgress();
      if (previous !== progress) schedule();
    }

    function onResize() {
      layout();
      schedule();
    }

    function onPointerMove(event: PointerEvent) {
      const box = canvas!.getBoundingClientRect();
      const mx = event.clientX - box.left;
      const my = event.clientY - box.top;
      let nearest = -1;
      let nearestDistance = 16;
      positions.forEach((at, index) => {
        const distance = Math.hypot(at.x - mx, at.y - my);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = index;
        }
      });
      // Only a changed hover changes the picture. Every other pointer move keeps
      // the frame it already has, so sweeping the plate no longer redithers it.
      if (nearest !== hover) {
        hover = nearest;
        schedule();
      }
      if (tip === null) return;
      const mark = marks[nearest];
      const at = positions[nearest];
      if (mark === undefined || at === undefined) {
        tip.classList.remove('rc-on');
        return;
      }
      tip.textContent = mark.tip ?? mark.declaredHandle + ' · ' + ROOM_MARK_STATE_SHORT[mark.observed];
      tip.classList.add('rc-on');
      const half = tip.offsetWidth / 2;
      tip.style.left = String(Math.max(half, Math.min(width-half, at.x))) + 'px';
      tip.style.top = String(Math.max(tip.offsetHeight, at.y - 14)) + 'px';
    }

    // A tap has no pointer move before it, so the click finds its own mark.
    function onClick(event: MouseEvent) {
      const box = canvas!.getBoundingClientRect();
      let nearest = -1;
      let nearestDistance = 16;
      positions.forEach((at, index) => {
        const distance = Math.hypot(at.x - (event.clientX - box.left), at.y - (event.clientY - box.top));
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = index;
        }
      });
      const mark = marks[nearest];
      if (mark !== undefined) pickRef.current?.(mark);
    }

    function onPointerLeave() {
      hover = -1;
      schedule();
      tip?.classList.remove('rc-on');
    }

    const observer = new ResizeObserver(onResize);
    image.onload = () => {
      if (disposed) return;
      observer.observe(canvas);
      layout();
      readProgress();
      window.addEventListener('resize', onResize);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerleave', onPointerLeave);
      canvas.addEventListener('click', onClick);
      if (reduce) {
        schedule();
        return;
      }
      window.addEventListener('scroll', onScroll, { passive: true });
      schedule();
    };
    // The text register remains available when the decorative photograph fails.
    image.onerror = () => {
      if (disposed) return;
      stage.dataset.photo = 'none';
    };
    image.src = photoSrc;

    return () => {
      disposed = true;
      if (frameHandle !== 0) {
        window.cancelAnimationFrame(frameHandle);
        frameHandle = 0;
      }
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('click', onClick);
      observer.disconnect();
      stage.removeAttribute('data-photo');
    };
  }, [marks, photoSrc, theme]);

  return (
    <section className="rc-stage" ref={stageRef} aria-label={label}>
      <canvas className="rc-photo" ref={canvasRef} aria-hidden="true" />
      <div className="rc-tip" ref={tipRef} aria-hidden="true" />
    </section>
  );
}
