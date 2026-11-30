import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // import du CV (PDF jusqu'à 5 Mo) via une action serveur
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
