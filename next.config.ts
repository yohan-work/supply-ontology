import type { NextConfig } from "next";
const config: NextConfig = { outputFileTracingIncludes: { "/*": ["./fixtures/snapshot.json", "./fixtures/public_graph.json.gz"] }, devIndicators: false };
export default config;
