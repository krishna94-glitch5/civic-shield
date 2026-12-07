export default function manifest() {
  return {
    name: "Civic Shield — Anonymous Civic Reporting",
    short_name: "Civic Shield",
    description:
      "Anonymous, privacy-first civic issue reporting, PostGIS ward routing, and RTI drafting for Bengaluru.",
    start_url: "/",
    display: "standalone",
    background_color: "#020617",
    theme_color: "#020617",
    orientation: "portrait",
    icons: [
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any maskable",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}