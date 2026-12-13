import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve('src/shared'),
      'pdfjs-dist/build/pdf.worker.min.mjs?url': resolve('tests/stubs/worker-url.ts')
    }
  }
})
