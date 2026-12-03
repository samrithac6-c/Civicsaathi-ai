import express from 'express';
import fs from 'fs';
import path from 'path';
import {createApp} from './src/app.ts';

async function startServer() {
  const app = createApp();
  const PORT = Number(process.env.PORT) || 4000;

  const frontendDistDir = path.resolve(import.meta.dirname, '..', 'frontend', 'dist');
  if (process.env.NODE_ENV === 'production' && fs.existsSync(frontendDistDir)) {
    app.use(express.static(frontendDistDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(frontendDistDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        service: 'CivicSaathi AI Backend',
        status: 'ok',
        apiBase: '/api',
      });
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicSaathi AI backend running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
