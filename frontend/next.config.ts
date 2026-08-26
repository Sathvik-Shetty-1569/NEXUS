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
  // Assets under public/ (e.g. waiting_room.riv) are referenced by a plain
  // path, so the browser can cache an old copy across rebuilds -- there's
  // no content hash in the URL the way Next.js chunks get one. Stamping a
  // fresh build id here and appending it as a query string (see
  // NEXT_PUBLIC_ASSET_VERSION usage) forces a re-fetch on every build
  // instead of relying on a manual hard-refresh.
  env: {
    NEXT_PUBLIC_ASSET_VERSION: String(Date.now()),
  },
};

export default nextConfig;
