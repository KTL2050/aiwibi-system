import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'export',      // plain files Netlify can serve, no server
  basePath: '/sm',       // live at lumio.ug/sm
  trailingSlash: true,   // /sm/earnings/ -> earnings/index.html
  images: { unoptimized: true },
  // Always set, so the build fills it in and drops sample mode when it isn't '1' (src/lib/sample.ts).
  env: { NEXT_PUBLIC_SM_PREVIEW: process.env.NEXT_PUBLIC_SM_PREVIEW === '1' ? '1' : '0' },
  allowedDevOrigins: ['192.168.1.133', '192.168.1.84'], // preview only: lets a phone on the office Wi-Fi open npm run dev
};

export default nextConfig;
