import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {createServer as createViteServer} from 'vite';
import {initDatabase} from './server/db.ts';
import {createApiRouter} from './server/routes.ts';

async function startServer() {
  initDatabase();

  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({limit: '10mb'}));
  app.use(express.urlencoded({extended: true}));

  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, {recursive: true});
  }
  app.use('/uploads', express.static(uploadsDir));

  app.use('/api', createApiRouter());

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicSaathi AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
