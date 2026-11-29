import withPWAInit from '@ducanh2912/next-pwa';

const withPWA = withPWAInit({
  dest: 'public',
  disable: process.env.NODE_ENV === 'development' || process.env.VERCEL_ENV === 'preview',
  register: true,
  skipWaiting: true,
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['cheerio'],
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'image.tmdb.org' },
      { protocol: 'https', hostname: 'www.kmdb.or.kr' },
      { protocol: 'https', hostname: 'www.koreafilm.or.kr' },
      { protocol: 'https', hostname: 'file.koreafilm.or.kr' },
    ],
  },
};

export default withPWA(nextConfig);