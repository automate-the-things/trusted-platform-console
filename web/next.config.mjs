import bundleAnalyzer from "@next/bundle-analyzer";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  // With output: 'export' this is where the export goes; the build itself
  // stays in .next. build/web.mk packs dist/ of every unit.
  distDir: 'dist',
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
  reactStrictMode: true,
  // Bundle the SDK package with this application, so it uses its React
  transpilePackages: ["trusted-platform-sdk"],
  turbopack: {
    resolveExtensions: [".tsx", ".ts", ".jsx", ".js", ".mjs", ".json"],
  },
};

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

export default withBundleAnalyzer(nextConfig);
