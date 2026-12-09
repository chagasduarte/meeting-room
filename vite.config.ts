import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Evita duas cópias do Phaser/React quando o engine é ligado por file:/link.
  resolve: { dedupe: ['phaser', 'react', 'react-dom'] },
  server: { port: 5173 },
  test: { environment: 'node' },
});
