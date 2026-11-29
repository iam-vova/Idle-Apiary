/// <reference types="vitest/config" />
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vue()],
  build: { rollupOptions: { input: { main: 'index.html', visual: 'visual.html', blender: 'blender.html' } } },
  // css: архитектурный тест читает .scss как текст (?raw) — без этого vitest отдаёт пустую строку
  test: { environment: 'node', css: { include: [/\.scss/] } },
})
