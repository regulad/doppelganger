// @ts-check
import path from "node:path";

import withMdxFactory from "@next/mdx";
import { withSentryConfig } from "@sentry/nextjs/config";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkToc from "remark-toc";

// From Next.js 16.2, webpack builds compile MDX pages outside the React Server
// Components layer, then reject their `export const metadata` as if they were
// Client Components (vercel/next.js#91735; Turbopack is unaffected). This gives
// the MDX rule's SWC loader that layer on the server, as the upstream fix
// (vercel/next.js#95057) does. The loader entry is copied rather than changed
// in place, as other rules may share it. Remove this once a release fixes it.
const pinMdxToServerComponents = (rules) => {
  for (const rule of rules) {
    if (!rule || typeof rule !== "object") continue;
    if (rule.test instanceof RegExp && rule.test.test("page.mdx")) {
      const uses = Array.isArray(rule.use) ? rule.use : [rule.use];
      rule.use = uses.map((entry) =>
        typeof entry?.loader === "string" &&
        entry.loader.includes("next-swc-loader") &&
        entry.options?.bundleLayer == null
          ? { ...entry, options: { ...entry.options, bundleLayer: "rsc" } }
          : entry,
      );
    }
    if (Array.isArray(rule.oneOf)) pinMdxToServerComponents(rule.oneOf);
    if (Array.isArray(rule.rules)) pinMdxToServerComponents(rule.rules);
  }
};

/** @type {import('next').NextConfig} */
const nextConfig = {
  // for sentry profiling
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Document-Policy",
            value: "js-profiling",
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/pricing",
        destination: "/subscribe",
        permanent: true,
        has: [
          {
            type: "query",
            key: "redirect",
            value: "pricing",
          },
        ],
      },
      {
        source: "/premium",
        destination: "/subscribe",
        permanent: true,
        has: [
          {
            type: "query",
            key: "redirect",
            value: "premium",
          },
        ],
      },
      {
        source: "/dashboard",
        destination: "/devices",
        permanent: true,
        has: [
          {
            type: "query",
            key: "redirect",
            value: "dashboard",
          },
        ],
      },
      // The blog is gone; its old links still land somewhere
      {
        source: "/blog/:slug*",
        destination: "/",
        permanent: true,
      },
    ];
  },
  pageExtensions: ["js", "jsx", "ts", "tsx", "md", "mdx"],
  output: "standalone",
  experimental: {
    // do not disable it
    forceSwcTransforms: true,
  },
  // These ship only ES modules. Next bundles them either way; listing them
  // here is for jest, which next/jest has compile only the node_modules
  // packages named here, and which can't load ES modules uncompiled.
  transpilePackages: ["@paralleldrive/cuid2", "@noble/hashes"],
  // ignore sentry utils from server action bundling
  serverExternalPackages: [
    // we load these in our server functions, if i ever split this won't be required
    "@sentry/node",
  ],
  // coding assistance for routes
  typedRoutes: true,
  // next dev writes a generated AGENTS.md into apps/web when it detects an AI
  // coding agent. The repository's own AGENTS.md, at its root, is theirs.
  agentRules: false,
  // https://nextjs.org/docs/pages/api-reference/next-config-js/reactStrictMode
  reactStrictMode: true,
  // https://nextjs.org/docs/app/api-reference/next-config-js/webpack
  // https://webpack.js.org/loaders/node-loader/
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.module.rules = [
        {
          test: /\.node$/,
          loader: "node-loader",
        },
        ...config.module.rules,
      ];
      pinMdxToServerComponents(config.module.rules);
    }
    // SVG imports. ws-scrcpy's SvgImage.ts takes its icons as markup, through
    // svg-inline-loader, as upstream ws-scrcpy does; every other SVG import,
    // such as the brand assets in @brand/*, is a static image for next/image.
    // Next drops SVG from its own image rule as soon as another top-level rule
    // tests .svg (customSvgRule in next/dist/build/webpack-config.js), so a
    // copy of that rule takes the other SVGs back, as SVGR's Next.js guide does
    // (https://react-svgr.com/docs/next/). The copy goes last, since Next
    // narrows the first next-image-loader rule it finds. svg-inline-loader's
    // repository has been archived since 2020.
    const wsScrcpy = path.join(import.meta.dirname, "src/ws-scrcpy");
    const imageRule = config.module.rules.find(
      (rule) => rule?.loader === "next-image-loader",
    );
    if (!imageRule) {
      throw new Error("next.config.mjs: Next's next-image-loader rule is gone");
    }
    config.module.rules = [
      { test: /\.svg$/, include: wsScrcpy, loader: "svg-inline-loader" },
      ...config.module.rules,
      { ...imageRule, test: /\.svg$/i, exclude: wsScrcpy },
    ];
    return config;
  },
  // turbopack is too experimental; let's not use it
  typescript: {
    // !! WARN !!
    // Dangerously allow production builds to successfully complete even if
    // your project has type errors.
    // !! WARN !!
    ignoreBuildErrors: true, // already checked by pre-commit, saves time in docker builds
  },
};

const sentryConfig = withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://github.com/getsentry/sentry-webpack-plugin#options

  org: "regulad",
  project: "doppelganger",

  // Off: in @sentry/nextjs 11.10 this plugin prepends a marker to each server
  // entry bundle after webpack has written its source map, so every frame on
  // that bundle's first line (all of its minified code) resolves to the wrong
  // place. It only compiles tracing hooks into bundled packages (ioredis);
  // the server's early Sentry setup instruments them at runtime instead.
  buildTimeInstrumentation: false,

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // Fail the build when creating the release or uploading source maps fails,
  // which would otherwise only be logged (and not at all while silent).
  // Without an auth token the plugin skips both with a warning instead, so
  // builds without one still pass.
  errorHandler: (err) => {
    throw err;
  },

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your hosting bill.
  // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
  // side errors will fail.
  tunnelRoute: "/monitoring",

  // Client source maps are hidden by default since Sentry v9 (hideSourceMaps
  // was removed)
  sourcemaps: {
    deleteSourcemapsAfterUpload: true,
  },

  webpack: {
    // Automatically tree-shake Sentry logger statements to reduce bundle size
    treeshake: {
      removeDebugLogging: true,
    },

    // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
    // See the following for more information:
    // https://docs.sentry.io/product/crons/
    // https://vercel.com/docs/cron-jobs
    automaticVercelMonitors: true,
  },

  _experimental: {
    // Keep the origin of browser stack frames from other sites' scripts. By
    // default the SDK turns every frame's origin into app://, so Google's
    // sign-in client (https://accounts.google.com/gsi/client) reads as our
    // own app:///gsi/client, with no source maps. With this on, our own
    // frames keep their https://doppelgangerhq.com URLs, which still resolve
    // through the debug IDs the plugin injects.
    thirdPartyOriginStackFrames: true,
  },
});

const mdxConfig = withMdxFactory({
  extension: /\.(md|mdx)$/,
  options: {
    remarkPlugins: [remarkGfm, remarkToc, remarkFrontmatter],
    rehypePlugins: [],
  },
})(sentryConfig);

export default mdxConfig;
