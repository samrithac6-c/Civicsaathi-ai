import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {initDatabase} from './db.ts';
import {createApiRouter} from './routes.ts';

let envLoaded = false;
export function loadBackendEnv() {
  if (envLoaded) return;
  envLoaded = true;
  const backendEnvPath = path.resolve(import.meta.dirname, '..', '.env');
  const rootEnvPath = path.resolve(import.meta.dirname, '..', '..', '.env');
  if (fs.existsSync(backendEnvPath)) {
    dotenv.config({path: backendEnvPath});
  } else if (fs.existsSync(rootEnvPath)) {
    dotenv.config({path: rootEnvPath});
  }
}

export function createApp() {
  loadBackendEnv();
  initDatabase();

  const app = express();
  app.use(express.json({limit: '10mb'}));
  app.use(express.urlencoded({extended: true}));

  const uploadsDir = process.env.VERCEL
    ? path.join('/tmp', 'civicsaathi-uploads')
    : path.resolve(import.meta.dirname, '..', 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, {recursive: true});
  }
  app.use('/uploads', express.static(uploadsDir));
  app.use('/api', createApiRouter());

  return app;
}
