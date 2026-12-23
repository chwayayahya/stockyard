import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep CJS/native-friendly packages out of the server bundle so they load
  // from node_modules at runtime (jsonwebtoken, bcryptjs, jsPDF).
  serverExternalPackages: ["jspdf", "jsonwebtoken", "bcryptjs", "pg"],
};

export default nextConfig;
