import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  trailingSlash: false,
  // Instant navigation (Next.js 16.5). Every route is prerendered. A link prefetches its route's shared App Shell,
  // and a sidebar link the reader points at also prefetches that page's content.
  cacheComponents: true,
  partialPrefetching: true,
  // Next.js 16.3+: the Rust port of the React Compiler memoizes components at build time, with no Babel plugin.
  reactCompiler: true,
  experimental: {
    turbopackRustReactCompiler: true,
  },
  images: {
    unoptimized: true,
  },
  // The 3.0 and 3.1 upgrade guides were removed. Published CHANGELOGs link to them.
  async redirects() {
    return ["upgrading-to-v3", "upgrading-to-v3-1"].map((page) => ({
      source: `/docs/ocpp-ws-io/${page}`,
      destination: "/docs/ocpp-ws-io/upgrading-to-v3-2",
      permanent: true,
    }));
  },
  async rewrites() {
    return [
      {
        source: "/docs/:path*.mdx",
        destination: "/llms.mdx/docs/:path*",
      },
    ];
  },
};

export default withMDX(config);
