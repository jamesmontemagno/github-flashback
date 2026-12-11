import { mergeConfig } from 'vite'
import app from '../vite.config.ts'

// Keep the signed-in fixture out of both the public entry point and the deployable dist directory.
export default mergeConfig(app, {
  build: {
    outDir: 'e2e/__artifacts__/site',
    rolldownOptions: { input: ['index.html', 'harness/signed-in.html'] },
  },
})
