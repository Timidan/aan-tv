
import { useEffect, useRef, type ReactNode } from 'react';
import { useTheme } from '@/components/ThemeToggle';

import { ROOM_MARK_STATE_SHORT, type RoomMark } from './marks';

/**
 * The arena.
 *
 * A carried-across port of the pinned, scroll-scrubbed canvas in
 * `design/ui/roll-call-a2-control-room.html`: a photograph of a television
 * control room, thresholded through an ordered 8×8 Bayer matrix into two
 * colours, pushed in on as the page is scrolled, with one mark drawn over it
 * for every registered application the Publication carries.
 *
 * Three things about it are worth stating plainly, because a picture this large
 * can be read as a claim:
 *
 *   - **The photograph is decoration.** It is a stock control room, credited
 *     below the fold, and it is hidden from assistive technology. Nothing in it
 *     is evidence and nothing is derived from it.
 *   - **The marks are read.** Position on the wall carries nothing, but which
 *     of three states a mark is drawn in is the measurement `/network` draws as
 *     a field: named this window, named only last window, named in neither.
 *   - **Nothing is animated into existence.** The reveal and the push-in are
 *     driven by scroll position alone. There is no clock in this file, so
 *     nothing on screen can appear to be happening now.
 *
 * With no script, under `prefers-reduced-motion`, or when the photograph never
 * arrives, the stage renders once in its resolved state: the layers read down
 * the arena in order rather than stacked into one screen, the arena is as tall
 * as what it carries rather than the 420vh the scrub travels through, and there
 * is no listener. That state is the page, not a fallback for it.
 */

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
/** Dither dot and ground per theme. On paper the same mask is drawn in ink, a negative of the photograph: a print
 *  halftone (ink where the room is dark) would black out most of the stage. */
const PALETTE: Record<'dark' | 'paper', { dot: Rgb; ground: Rgb }> = {
  dark: { dot: [232, 224, 213], ground: [10, 10, 10] },
  paper: { dot: [0, 0, 0], ground: [242, 239, 232] },
};
const css = ([r, g, b]: Rgb, a = 1) => `rgba(${r},${g},${b},${a})`;

/** The crop of the photograph the prototype takes, in source fractions. */
const CROP = { x: 0.02, y: 0, w: 0.98, h: 0.62 };

/** Which layer is on screen at which scroll position, from the prototype. */
function layerVisibility(p: number): Readonly<Record<string, boolean>> {
  return {
    headline: p < 0.42,
    deck: p >= 0.42 && p < 0.68,
    register: p > 0.2 && p < 0.68,
    named: p >= 0.68,
    tape: p > 0.8,
    cue: p < 0.08,
  };
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const ease = (from: number, to: number, at: number) => clamp01((at - from) / (to - from));
const smooth = (x: number) => x * x * (3 - 2 * x);

export function RoomStage({
  marks,
  photoSrc,
  label,
  children,
}: {
  readonly marks: readonly RoomMark[];
  readonly photoSrc: string;
  /** What the drawing is, for a reader who cannot see it. */
  readonly label: string;
  readonly children: ReactNode;
}) {
  const stageRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef<HTMLElement | null>(null);
  const theme = useTheme();

  useEffect(() => {
    const { dot: BONE, ground: GROUND } = PALETTE[theme];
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
    let fine = 2;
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

      fine = width < 700 ? 3 : 2;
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
      const total = box.height - window.innerHeight;
      progress = total <= 0 ? 0 : clamp01(-box.top / total);
    }

    function applyLayers() {
      if (reduce) return;
      const visible = layerVisibility(progress);
      for (const node of stage!.querySelectorAll<HTMLElement>('[data-layer]')) {
        const key = node.dataset.layer ?? '';
        node.classList.toggle('rc-hid', visible[key] === false);
      }
      if (progressRef.current !== null) {
        progressRef.current.style.height = String(progress * 100) + '%';
      }
    }

    function frame() {
      if (out === null || outContext === null || fineWidth === 0) return;
      const p = progress;
      const resolution = smooth(ease(0.05, 0.55, p));
      // On paper the grain is fine from the first frame: a cell is never larger than twice the finest, so the dither
      // reads as a halftone behind the marks. At the 12 px the dark stage opens with, black cells on a bright sheet
      // are the size and the ink of a program mark and cannot be told from one.
      const coarse = theme === 'paper' ? 2 : 10;
      const cell = Math.max(fine, Math.round((1 - resolution) * coarse + fine));
      const zoom = 1 + 0.18 * smooth(ease(0.1, 0.95, p));
      const pan = 0.04 * smooth(ease(0.1, 0.95, p));
      const exposure = 0.22 + 0.58 * smooth(ease(0, 0.45, p));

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
      const centreX = fineWidth / 2;
      const centreY = fineHeight / 2;
      const step = cellCss / fine;
      for (let y = 0; y < rows; y += 1) {
        for (let x = 0; x < columns; x += 1) {
          const sourceX = centreX + ((x + 0.5) * step - centreX) / zoom + pan * fineWidth;
          const sourceY = centreY + ((y + 0.5) * step - centreY) / zoom;
          const ix = sourceX | 0;
          const iy = sourceY | 0;
          const inside = ix >= 0 && iy >= 0 && ix < fineWidth && iy < fineHeight;
          const vx = (x / columns - 0.5) * 2;
          const vy = (y / rows - 0.5) * 2;
          const vignette = 1 - 0.5 * Math.min(1, vx * vx * 0.6 + vy * vy * 1.1);
          const value = (inside ? luminance[iy * fineWidth + ix]! : 0) * exposure * vignette;
          const lit = value > BAYER[y & 7]![x & 7]!;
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

      positions = marks.map((mark) => {
        const fx = cropX + mark.u * cropWidth;
        const fy = cropY + mark.v * cropHeight;
        return {
          x: (centreX + (fx - centreX - pan * fineWidth) * zoom) * fine,
          y: (centreY + (fy - centreY) * zoom) * fine,
        };
      });
      // The wall is the register, so every registered application has to have a
      // place on it at every width and every scroll position. The photograph's
      // crop is scaled to cover the plate and then pushed in, which used to
      // carry the outer marks off the edge, where they were dropped. The field
      // is one rigid grid, so it is fitted instead: scaled about its own centre
      // and moved back inside a box that also clears the strip at the top.
      if (positions.length > 0) {
        const padX = 36;
        const padTop = 128;
        const padBottom = 24;
        const boxWidth = Math.max(1, width - padX * 2);
        const boxHeight = Math.max(1, height - padTop - padBottom);
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const at of positions) {
          minX = Math.min(minX, at.x);
          maxX = Math.max(maxX, at.x);
          minY = Math.min(minY, at.y);
          maxY = Math.max(maxY, at.y);
        }
        const fieldScale = Math.min(
          1,
          boxWidth / Math.max(1, maxX - minX),
          boxHeight / Math.max(1, maxY - minY),
        );
        const fieldX = (minX + maxX) / 2;
        const fieldY = (minY + maxY) / 2;
        const halfWidth = ((maxX - minX) * fieldScale) / 2;
        const halfHeight = ((maxY - minY) * fieldScale) / 2;
        const shiftX = Math.min(
          Math.max(fieldX, padX + halfWidth),
          width - padX - halfWidth,
        ) - fieldX;
        const shiftY = Math.min(
          Math.max(fieldY, padTop + halfHeight),
          height - padBottom - halfHeight,
        ) - fieldY;
        positions = positions.map((at) => ({
          x: fieldX + (at.x - fieldX) * fieldScale + shiftX,
          y: fieldY + (at.y - fieldY) * fieldScale + shiftY,
        }));
      }

      // Every registered application is on the wall from the first frame. The
      // scrub resolves the photograph and ignites the marks named in the
      // current window; it does not decide how much of the register is drawn.
      const ignition = ease(0.66, 0.86, p);
      const named = marks
        .map((mark, index) => (mark.observed === 'current' ? index : -1))
        .filter((index) => index >= 0);

      // One size for every mark, three tones for the three states the key on the
      // stage names. A mark the reader cannot separate from the dither is not a
      // register entry, so each one is set on its own dark square first, and the
      // ignition changes only how hard a named mark burns, never its colour.
      marks.forEach((mark, index) => {
        const at = positions[index]!;
        const half = 4;
        context!.fillStyle = css(GROUND);
        context!.fillRect(at.x - half - 1.5, at.y - half - 1.5, half * 2 + 3, half * 2 + 3);
        if (mark.observed === 'current') {
          const place = named.indexOf(index);
          const lit = ease(place / named.length, (place + 1) / named.length, ignition);
          context!.shadowColor = 'rgba(255,61,0,.95)';
          context!.shadowBlur = 26 * lit;
          context!.fillStyle = '#FF3D00';
        } else {
          context!.fillStyle = mark.observed === 'none'
            ? css(BONE, 0.55)
            : css(BONE, 0.92);
        }
        context!.fillRect(at.x - half, at.y - half, half * 2, half * 2);
        context!.shadowBlur = 0;
        if (index === hover) {
          context!.strokeStyle = css(BONE);
          context!.lineWidth = 1;
          context!.strokeRect(at.x - 9, at.y - 9, 18, 18);
        }
      });

      applyLayers();
    }

    function schedule() {
      if (frameHandle !== 0) return;
      frameHandle = window.requestAnimationFrame(() => {
        frameHandle = 0;
        frame();
      });
    }

    function onScroll() {
      readProgress();
      schedule();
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
      tip.textContent = mark.declaredHandle + ' · ' + ROOM_MARK_STATE_SHORT[mark.observed];
      tip.style.left = String(at.x) + 'px';
      tip.style.top = String(at.y - 14) + 'px';
      tip.classList.add('rc-on');
    }

    function onPointerLeave() {
      hover = -1;
      schedule();
      tip?.classList.remove('rc-on');
    }

    image.onload = () => {
      if (disposed) return;
      // the pin is 100svh only once the scrub is on; measured before that, the canvas is sized for the content-tall
      // unpinned plate and then squashed into the pinned one, which flattens every cell and mark
      if (!reduce) stage.dataset.scrub = 'on';
      layout();
      readProgress();
      window.addEventListener('resize', onResize);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerleave', onPointerLeave);
      if (reduce) {
        schedule();
        return;
      }
      applyLayers();
      window.addEventListener('scroll', onScroll, { passive: true });
      schedule();
    };
    // The photograph is decoration, so a photograph that does not arrive is not
    // a read that did not complete and there is nothing to report in its place.
    // With no picture there is nothing to dither and nothing to scrub, so the
    // stage is left in its resolved state — every layer drawn, read down the
    // arena — and the canvas that would have carried the picture is taken out of
    // it rather than left as an empty plate under the veil.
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
      stage.removeAttribute('data-scrub');
      stage.removeAttribute('data-photo');
    };
  }, [marks, photoSrc, theme]);

  return (
    <section className="rc-stage" ref={stageRef} aria-label={label}>
      <div className="rc-pin">
        <canvas className="rc-photo" ref={canvasRef} aria-hidden="true" />
        <div className="rc-veil" aria-hidden="true" />
        <div className="rc-tip" ref={tipRef} aria-hidden="true" />
        <div className="rc-layer">{children}</div>
        <div className="rc-prog" aria-hidden="true">
          <i ref={progressRef} />
        </div>
      </div>
    </section>
  );
}
