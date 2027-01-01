/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      { source: "/pile", destination: "/lessons", permanent: true },
      { source: "/quotes", destination: "/lessons", permanent: true },
      // Folded into the Goals tab. Not permanent, so a browser does not
      // remember it if a page comes back.
      ...["/ideas", "/ideas/:path*", "/books", "/books/:path*", "/work", "/ladders", "/ladders/:path*"].map(
        (source) => ({ source, destination: "/goals", permanent: false }),
      ),
    ];
  },
};

export default nextConfig;
