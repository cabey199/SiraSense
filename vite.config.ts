import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  root: 'client',
  publicDir: path.resolve(process.cwd(), 'public'),
  plugins: [
    react(),
    {
      name: 'sirasense-disable-middleware-hmr-client',
      transformIndexHtml: {
        order: 'post',
        handler(html: string) {
          return html.replace(/<script\b[^>]*src=["']\/@vite\/client["'][^>]*><\/script>\s*/g, '');
        },
      },
    },
  ],
  server: {
    port: 5173,
    strictPort: true,
    hmr: false,
  },
  build: {
    outDir: '../dist/client',
    emptyOutDir: true,
  },
});
