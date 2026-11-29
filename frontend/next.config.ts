import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Erzeugt unter .next/standalone einen minimalen Node-Server inkl. benoetigter node_modules.
  // Damit wird das Docker-Image deutlich kleiner.
  output: "standalone",
};

export default nextConfig;
