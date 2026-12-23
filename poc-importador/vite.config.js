import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const api = process.env.SMART_FINANCE_URL || 'http://localhost:8000';
const proxy = { '/api': { target: api, changeOrigin: true } };
export default defineConfig({
  plugins: [vue()],
  server: { proxy },
  preview: { proxy },
  build: { target: 'es2022' },
});
