import { defineConfig } from '@playwright/test';
import path from 'node:path';
import os from 'node:os';

const E2E_DB = path.join(os.tmpdir(), 'growsync-e2e.sqlite');
const E2E_UPLOADS = path.join(os.tmpdir(), 'growsync-e2e-uploads');

export default defineConfig({
  testDir: './tests',
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  use: {
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  webServer: [
    {
      command:
        'node -e "require(\'fs\').rmSync(process.env.DATABASE_PATH,{force:true})" && node seed.js --demo && node server.js',
      cwd: '../backend',
      url: 'http://localhost:5000/api/health',
      reuseExistingServer: !process.env.CI,
      env: {
        JWT_SECRET: 'e2e-test-secret',
        DATABASE_PATH: E2E_DB,
        UPLOAD_DIR: E2E_UPLOADS,
      },
    },
    {
      command: 'npm run dev -- --port 5173 --strictPort',
      cwd: '../frontend',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
    },
  ],
});