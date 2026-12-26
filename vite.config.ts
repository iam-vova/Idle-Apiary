/// <reference types="vitest/config" />
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vue()],
  // Относительные пути: сборка открывается и из корня, и с GitHub Pages (/Idle-Apiary/).
  base: './',
  // css: архитектурный тест читает .scss как текст (?raw) — без этого vitest отдаёт пустую строку
  test: { environment: 'node', css: { include: [/\.scss/] }, setupFiles: ['src/test-setup.ts'] },
})
