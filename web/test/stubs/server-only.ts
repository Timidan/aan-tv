/**
 * Test stub for the `server-only` package.
 *
 * In a Next.js build, importing `server-only` from a client module is a build
 * error, which is how the read layer's boundary is enforced. Vitest has no such
 * boundary, so the import resolves here and the guard is asserted by lint and
 * by `next build` instead.
 */
export {};
