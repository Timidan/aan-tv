import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

/**
 * jsdom implements `<canvas>` as an element and not as a drawing surface: it
 * has no 2d context, and every call to `getContext` is reported through the
 * virtual console as a not-implemented error. The arena on `/` asks for one on
 * mount, so a run that renders Home printed that error once per render and
 * buried real output under it.
 *
 * The precise fact — this environment has no 2d context — is stated here once,
 * by returning null from `getContext` rather than by suppressing the report.
 * That is the same answer a browser with canvas disabled gives, and it is the
 * branch `RoomStage` already handles by leaving the arena unpainted. No other
 * console output is touched, and nothing about the component changes: in a real
 * browser `getContext` still returns a context and the arena still paints.
 */
HTMLCanvasElement.prototype.getContext = function getContext(): null {
  return null;
};

afterEach(() => {
  cleanup();
});
