/**
 * Side-effect stylesheet imports.
 *
 * The bundler turns `import './globals.css'` into a stylesheet link; there is
 * no value to import and no shape to describe. This declaration exists so the
 * type checker recognises the import instead of failing it, and so nothing has
 * to widen or silence a real module error to compile.
 */
declare module '*.css';
