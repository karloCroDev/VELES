import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@veles/shared"],
  webpack: (config, { isServer }) => {
    config.externals.push("pino-pretty", "lokijs", "encoding");
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        net: false,
        tls: false,
        readline: false,
      };
    }
    return config;
  },
};

export default nextConfig;
