import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { NextConfig } from 'next';

/**
 * AAN-TV reads every public value over the T09 HTTP interface at request time.
 * There is no build-time evidence, so nothing here may be statically exported
 * with a Publication baked into it.
 */

/**
 * Public origins allowed to post a Server Action.
 *
 * The dispute surface submits through a Server Action. Next checks that such a
 * request's `Origin` matches the host it believes it is serving, which is a
 * cross-site request defence and is worth keeping.
 *
 * Terminating TLS in front of this process does not by itself make those two
 * differ. The checked-in edge configuration, `ops/caddy/Caddyfile.example`,
 * passes the incoming `Host` through to the upstream untouched and adds
 * `X-Forwarded-Host` and `X-Forwarded-Proto`, so the process is already serving
 * the same public host the browser sent and the two agree with nothing set
 * here.
 *
 * They differ under a proxy that rewrites the host on the way upstream — an
 * nginx `location` left on its default `proxy_set_header Host $proxy_host`, or
 * a load balancer that presents its own name. There the browser sends the
 * public origin while the process sees an internal host and port, and every
 * submission is refused with no message that says why.
 *
 * `AAN_WEB_ALLOWED_ORIGINS` is the escape hatch for that case, and only for a
 * topology someone has read and confirmed rewrites the host. It is
 * configuration and never a constant: no hostname belonging to any deployment
 * is written into this build. Set it to the public origins that may post a
 * Server Action, comma separated, each as `host` or `host:port` with no scheme.
 *
 * Unset, this adds nothing: Next keeps its own default of the host it is
 * serving, which is what a host-preserving proxy and a deployment with no proxy
 * both want.
 */
const allowedOrigins = (process.env.AAN_WEB_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter((origin) => origin !== '');

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // This package is the tracing root. Without it the build walks up past the
  // repository looking for a lockfile and traces files that are not part of
  // this deployment.
  outputFileTracingRoot: dirname(fileURLToPath(import.meta.url)),
  // Evidence is fetched per request from the read interface; images are brand
  // assets served from web/public, so no remote loader is configured.
  images: { unoptimized: true },
  ...(allowedOrigins.length === 0
    ? {}
    : { experimental: { serverActions: { allowedOrigins } } }),
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'x-content-type-options', value: 'nosniff' },
          { key: 'x-frame-options', value: 'DENY' },
          { key: 'referrer-policy', value: 'no-referrer' },
        ],
      },
    ];
  },
};

export default config;
