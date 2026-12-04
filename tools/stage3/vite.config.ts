import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // в режиме разработки запросы /api уходят на бэкенд FastAPI (docker compose up db backend)
    proxy: { '/api': 'http://localhost:8000' },
  },
  preview: {
    port: 4173,
    proxy: { '/api': 'http://localhost:8000' },
  },
  build: {
    // размер бандла в отчёте берём из вывода `npm run build` (колонка gzip)
    reportCompressedSize: true,
    // этап 3: библиотеки React — отдельным файлом, он кэшируется браузером между обновлениями сайта
    rollupOptions: {
      output: {
        manualChunks: { vendor: ['react', 'react-dom', 'react-router-dom'] },
      },
    },
  },
});
