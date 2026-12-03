import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (c >>> 8) ^ CRC_TABLE[(c ^ buf[i]) & 0xff];
  }
  return (c ^ 0xffffffff) >>> 0;
}

const ALLOWED_ROOT_FILES = new Set([
  'README.md',
  'package.json',
  'bun.lock',
  'metadata.json',
  'vercel.json',
  '.env.example',
  '.gitignore',
]);

const ALLOWED_DIRS = ['frontend', 'backend', 'api'];
const IGNORED_NAMES = new Set(['node_modules', 'dist', 'dev-dist', 'data', 'uploads', '.git']);

function collectFiles(rootDir: string): Array<{relPath: string; absPath: string}> {
  const results: Array<{relPath: string; absPath: string}> = [];

  for (const name of ALLOWED_ROOT_FILES) {
    const abs = path.resolve(rootDir, name);
    if (!abs.startsWith(rootDir + path.sep)) continue;
    if (fs.existsSync(abs)) {
      const stat = fs.lstatSync(abs);
      if (stat.isFile() && !stat.isSymbolicLink()) {
        results.push({relPath: name, absPath: abs});
      }
    }
  }

  const walk = (dirAbs: string, dirRel: string) => {
    if (!fs.existsSync(dirAbs)) return;
    const entries = fs.readdirSync(dirAbs, {withFileTypes: true});
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (entry.name.startsWith('.env') || IGNORED_NAMES.has(entry.name)) continue;
      const abs = path.resolve(dirAbs, entry.name);
      if (!abs.startsWith(rootDir + path.sep)) continue;
      const rel = `${dirRel}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(abs, rel);
      } else if (entry.isFile()) {
        results.push({relPath: rel, absPath: abs});
      }
    }
  };

  for (const dir of ALLOWED_DIRS) {
    walk(path.resolve(rootDir, dir), dir);
  }

  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

export function buildProjectZipBuffer(rootDir = path.resolve(import.meta.dirname, '..', '..')): Buffer {
  const safeRoot = path.resolve(rootDir);
  const files = collectFiles(safeRoot);

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const raw = fs.readFileSync(file.absPath);
    const compressed = zlib.deflateRawSync(raw, {level: 6});
    const crc = crc32(raw);
    const nameBuf = Buffer.from(`civicsaathi-ai/${file.relPath}`, 'utf8');

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // Compression: Deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(8, 10); // Deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    localParts.push(localHeader, nameBuf, compressed);
    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}
