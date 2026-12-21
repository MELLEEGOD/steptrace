import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

function cachedOnnxRuntime(): Plugin {
  const lock = JSON.parse(readFileSync(new URL('./package-lock.json', import.meta.url), 'utf8'));
  const version = lock.packages['node_modules/onnxruntime-web'].version;
  return {
    name: 'steptrace-onnx-runtime-url',
    enforce: 'pre',
    transform(code, id) {
      if (!/onnxruntime-web[/\\]dist[/\\].+\.[cm]?js$/.test(id)) return;
      // Use the same versioned runtime files Transformers.js fetches and caches.
      return code.replace(
        /new URL\(\s*(['"])(?:\.\/)?(ort-wasm-[a-z0-9.-]+\.(?:wasm|mjs))\1\s*,\s*import\.meta\.url\s*\)/g,
        (_, _quote, filename) => 'new URL("https://cdn.jsdelivr.net/npm/onnxruntime-web@' + version + '/dist/' + filename + '")',
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwind()],
  worker: { format: 'es', plugins: () => [cachedOnnxRuntime()] },
});
