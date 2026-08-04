import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export -- FastAPI serves the resulting `out/` folder via
  // StaticFiles, same as it served app/static/index.html before. No Node
  // server, no API routes, no next/image optimization server -- everything
  // has to be resolvable at build time or purely client-side.
  output: "export",
  images: {
    unoptimized: true,
  },
  trailingSlash: true,
};

export default nextConfig;
