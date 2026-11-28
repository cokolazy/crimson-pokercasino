import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const APP_TITLE = "Crimson Hold'Em";

function appTitlePlugin(): Plugin {
  return {
    name: 'crimson-holdem-title',
    transformIndexHtml(html) {
      return html.replace(/<title>.*?<\/title>/i, `<title>${APP_TITLE}</title>`);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), appTitlePlugin()],
  server: {
    port: 5173,
    host: true,
  },
});
