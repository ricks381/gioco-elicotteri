import { defineConfig } from 'vitest/config';
// la macchina che pubblica il gioco è circa tre volte più lenta di quella in cui si lavora: i 5 secondi normali non bastano ai test più lunghi
export default defineConfig({ test: { include: ['test/**/*.test.ts'], environment: 'node', testTimeout: 20_000 } });
