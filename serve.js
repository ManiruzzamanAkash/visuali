/** A tiny static server for development, plus the singing route. No dependencies, and only this computer can reach it. */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { elevenLabs } from './server/elevenlabs.js';
import { createSing, keyReader } from './server/sing.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT) || 5180;
/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm', '.bin': 'application/octet-stream', '.png': 'image/png', '.mp3': 'audio/mpeg',
};

const sing = createSing({
  provider: elevenLabs(),
  readKey: keyReader('ELEVENLABS_API_KEY', join(ROOT, '.env')),
  cacheDir: join(ROOT, '.cache', 'songs'),
});

const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    if (pathname === '/api/sing' || pathname === '/api/sing/status') return await sing(request, response, pathname);
    const file = normalize(join(ROOT, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)));
    const type = TYPES[extname(file)];
    if (!file.startsWith(ROOT) || file.includes(`${sep}.`) || !type) throw new Error('not served');
    const { size } = await stat(file);
    response.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Cache-Control': 'no-cache' });
    createReadStream(file).pipe(response);
  } catch {
    response.writeHead(404).end('Not found');
  }
});

server.on('error', (error) => {
  const busy = /** @type {NodeJS.ErrnoException} */ (error).code === 'EADDRINUSE';
  console.error(busy ? `Port ${PORT} is in use. Try: PORT=${PORT + 1} npm start` : error);
  process.exit(1);
});
server.listen(PORT, 'localhost', () => console.log(`Visuali is running at http://localhost:${PORT}`));
