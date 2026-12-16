import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['unpdf', 'mammoth', 'mongoose'],
};

export default nextConfig;
