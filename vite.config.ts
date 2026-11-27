import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Keep even small font subsets on the same origin so they satisfy font-src.
  build: { assetsInlineLimit: 0 },
});
