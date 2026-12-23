import path from "node:path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

// AAN-TV frontend: capture-pinned data comes from the local core read API.
export default defineConfig({
  base: "/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: { port: 5174, strictPort: true, host: "127.0.0.1", proxy: { "/v1/live": "http://127.0.0.1:3113", "/v1": "http://127.0.0.1:3111", "/intake": "http://127.0.0.1:3112" } },
  preview: { host: "127.0.0.1", proxy: { "/v1/live": "http://127.0.0.1:3113", "/v1": "http://127.0.0.1:3111", "/intake": "http://127.0.0.1:3112" } },
})
