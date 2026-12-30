import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vite';

// One self-contained dist/index.html: open it with a double click, mail it, or drop it on any host.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
});
