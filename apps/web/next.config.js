/** @type {import('next').NextConfig} */
const nextConfig = {
  // Internal workspace packages ship TypeScript source.
  transpilePackages: ["@repo/ui"],
  poweredByHeader: false,
};

export default nextConfig;
