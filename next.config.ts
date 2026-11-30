import type { NextConfig } from "next";
const config: NextConfig = {
  // The original dataset ships with the server so "Reset" and first-time setup can reload it.
  outputFileTracingIncludes: { "/api/reset": ["./data/original.json"], "/api/dashboard": ["./data/original.json"] },
};
export default config;
