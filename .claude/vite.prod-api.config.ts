// Só para testar o front local com os dados de produção: a API não aceita CORS de localhost, então o Vite
// faz de proxy (/api e /media saem da mesma origem). Uso: VITE_API_URL=http://localhost:5179.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const target = 'https://gameplanner.paradoxbh.cloud'

export default defineConfig({
  plugins: [react()],
  base: '/game-planner/',
  server: {
    proxy: {
      // POST de consulta é recusado com Origin de outro site: o proxy se apresenta como o próprio site.
      '/api': { target, changeOrigin: true, secure: true, headers: { origin: target, referer: target + '/' } },
      '/media': { target, changeOrigin: true, secure: true },
    },
  },
})
