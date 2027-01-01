import type { NextConfig } from "next";
const config: NextConfig = { outputFileTracingIncludes: { "/*": ["./fixtures/snapshot.json"] }, devIndicators: false };
export default config;
