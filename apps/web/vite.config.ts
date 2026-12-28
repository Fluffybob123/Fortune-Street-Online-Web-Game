import { defineConfig, type PluginOption } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  // The workspace can hold two Vite releases (the app's and Vitest's transitive copy).
  // The runtime plugin object is compatible; cast only to bridge the duplicate type identities.
  plugins: [react() as unknown as PluginOption],
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
  },
});
