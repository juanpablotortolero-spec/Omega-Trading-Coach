import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Librerías que van en su propio archivo JS. Por qué: cambian poco (solo al
// actualizar dependencias), así que el navegador las guarda en caché entre
// despliegues y solo vuelve a bajar el código de la app, que cambia en cada PR.
// También se descargan en paralelo con el JS de entrada en vez de en uno solo.
const VENDOR_CHUNKS: Record<string, readonly string[]> = {
  'vendor-react': [
    'react',
    'react-dom',
    'scheduler',
    'react-router',
    'react-router-dom',
    'cookie',
    'set-cookie-parser',
  ],
  'vendor-supabase': ['@supabase', 'iceberg-js', 'tslib'],
};

function vendorChunkFor(id: string): string | undefined {
  const match = id.match(/node_modules\/((?:@[^/]+)|[^/]+)/);
  if (!match) return undefined;
  const pkg = match[1];
  return Object.keys(VENDOR_CHUNKS).find((chunk) => VENDOR_CHUNKS[chunk].includes(pkg));
}

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: vendorChunkFor,
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
});
