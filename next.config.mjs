/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  reactCompiler: true,
  serverExternalPackages: ["groq-sdk"],
  // Stops `next dev` from adding an AGENTS.md file to the project
  agentRules: false,
  experimental: { agentUpgrade: false },
};



export default nextConfig;
