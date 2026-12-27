import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const api = process.env.SMART_FINANCE_URL || 'http://localhost:8000';
const proxy = { '/api': { target: api, changeOrigin: true } };

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [vue(), mode === 'artifact' && {
    name: 'artifact-html',
    // O artifact já tem a própria política de segurança, que também bloqueia conexões externas.
    transformIndexHtml: (html) => html
      .replace(/\s*<!-- Trava[^]*?<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
      .replace('</title>', `</title>
    <meta name="claude:search" content="Ferramenta de teste que lê fatura de cartão, extrato bancário ou recibo, em PDF ou foto, dentro do navegador. A pessoa escolhe um arquivo, revisa os lançamentos em uma tabela e copia o resultado em JSON. Também: importador de documentos, OCR offline.">`),
  }],
  server: { proxy },
  preview: { proxy },
  build: { target: 'es2022', outDir: mode === 'artifact' ? 'dist-artifact' : 'dist' },
}));
