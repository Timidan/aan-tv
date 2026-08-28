import nextPlugin from '@next/eslint-plugin-next';
import eslint from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

/**
 * Two build-time plugins, and only their own recommended rules.
 *
 * `@next/eslint-plugin-next` and `eslint-plugin-react-hooks` are development
 * dependencies: they are linters, they never run in a request, and nothing they
 * export is imported by `app/`, `components/` or `lib/`. They are not in the
 * production dependency set and do not appear in the deployed bundle.
 *
 * They are here because both check something this package can actually get
 * wrong. The Next rules cover App Router correctness — a raw `<a>` to an
 * internal route, a synchronous script, a `<head>` element, a stylesheet in a
 * page — on a package whose every link is a plain anchor by design, so the one
 * rule that would fight that is turned off below with the reason written down.
 * The hooks rules cover the two client components in this package,
 * `DisputeForm` and `ReceiptLookup`, which both call `useActionState`; a hook
 * called conditionally there is a runtime failure no other gate here catches.
 *
 * Only each plugin's own recommended set is configured. No rule is invented and
 * no unrelated package is added.
 */

export default tseslint.config(
  {
    ignores: [
      '.next/**',
      'coverage/**',
      'next-env.d.ts',
      'lib/api/contracts/**',
      'public/**',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Registered without a file restriction, because `next build` decides
    // whether the plugin is configured by resolving the config for
    // `eslint.config.js` itself and looking for this namespace. Registering a
    // plugin enables no rule on its own; the rules are scoped below.
    plugins: { '@next/next': nextPlugin },
  },
  {
    files: ['app/**/*.{ts,tsx}', 'components/**/*.{ts,tsx}'],
    rules: {
      ...nextPlugin.flatConfig.recommended.rules,
      // Every link in this package is a plain anchor on purpose: a full page
      // load is what makes a `notFound()` able to set a 404 status, and there
      // is no client-side transition anywhere for a router link to improve.
      // README, `app/not-found.tsx` and the route tests all rest on that.
      '@next/next/no-html-link-for-pages': 'off',
    },
  },
  {
    files: ['components/**/*.{ts,tsx}'],
    ...reactHooks.configs.flat['recommended-latest'],
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      // A leading underscore marks a binding that exists for its type rather
      // than its value: the compile-time contract assertions in
      // `test/unit/contract-conformance.test.ts`, and parameters a test double
      // declares only to keep the real signature.
      '@typescript-eslint/no-unused-vars': ['error', {
        varsIgnorePattern: '^_',
        argsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      }],
    },
  },
  {
    // Product surfaces must not import test fixtures. Fixture bytes exist so
    // states can be rendered in tests; a fixture reachable from app/** or
    // components/** would put invented counts, IDs and timestamps on a page
    // that claims to show live evidence.
    files: ['app/**/*.{ts,tsx}', 'components/**/*.{ts,tsx}', 'lib/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          {
            group: ['**/test/fixtures/**', '@/test/**'],
            message:
              'Fixtures are test-only. Rendered surfaces read evidence from the T09 read interface.',
          },
          {
            group: ['better-sqlite3', 'node:sqlite', '**/core/src/**', '@aan-tv/core*'],
            message:
              'The web package reads public evidence only over the T09 HTTP interface.',
          },
        ],
      }],
    },
  },
);
