/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      { source: "/pile", destination: "/lessons", permanent: true },
      { source: "/quotes", destination: "/lessons", permanent: true },
    ];
  },
};

export default nextConfig;
