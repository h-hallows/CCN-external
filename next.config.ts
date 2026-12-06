import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  typescript: { ignoreBuildErrors: false },

  /*
   * `x-powered-by: Next.js` off. The console set this on day one and the public platform
   * never did, so the three portals and every marketing page announced the framework —
   * and therefore which advisory list is worth trying against them. It buys little on its
   * own; it costs nothing, and the asymmetry between two applications on one database is
   * the part worth removing.
   */
  poweredByHeader: false,
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  transpilePackages: ['@h-hallows/core'],

  /*
   * SUPABASE RUNS ITS OWN CERTIFICATE AUTHORITY, AND NODE HAS NEVER HEARD OF IT.
   *
   * The pooler presents `*.pooler.supabase.com` signed by `Supabase Intermediate 2021
   * CA`, signed by a self-signed `Supabase Root 2021 CA`. `pg` verifies against Node's
   * built-in roots and nothing else, so every query from a deployment failed with
   * SELF_SIGNED_CERT_IN_CHAIN — here that surfaced as /api/health reporting
   * `database: "unreachable"` against a database with forty tables in it, and both
   * portals serving their "unavailable" page.
   *
   * The certificate is a public trust anchor, not a secret. It ships with the bundle and
   * `NODE_EXTRA_CA_CERTS` points Node at it, which keeps verification ON. The way around
   * is `sslmode=no-verify`, and a site that takes a household's telephone number is the
   * wrong place to stop checking who you are talking to.
   */
  outputFileTracingIncludes: {
    '/**': ['./supabase-root-ca.crt'],
  },

  /**
   * Architecture spec § 6.2 and § 7. The marketing routes are indexable; the three
   * portals never are. This is the inverse of the console, which is noindex everywhere.
   */
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
      /*
       * `/portal-file/:path*` WAS MISSING, and it is the route that hands out the
       * documents.
       *
       * The four here are the screens. `/portal-file/[documentId]` is the bytes — a
       * household's shared agreement, a provider's filed paperwork — and it matched
       * none of these patterns, so it carried no `X-Robots-Tag` at all. It sets
       * `no-store` in its own handler, which is why the omission was invisible, and
       * `robots.txt` catches it only because `Disallow: /portal` happens to be a prefix
       * match on `/portal-file`. Two accidents in a row is not a control.
       */
      ...['/portal/:path*', '/pro/:path*', '/partner/:path*', '/invite/:path*',
        '/portal-file/:path*'].map((source) => ({
        source,
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
          { key: 'Cache-Control', value: 'no-store, max-age=0' },
        ],
      })),
    ];
  },
};

export default nextConfig;
