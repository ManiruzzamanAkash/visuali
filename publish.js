/** Collects the files a visitor needs into _site, for any static host. The singing server and tests stay behind. */
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const OUT = new URL('./_site/', import.meta.url);
const PUBLIC = ['index.html', 'credits.html', 'preview.png', '.nojekyll', 'js', 'samples', 'vendor'];
/** Link previews need the full address of the picture. */
const site = process.env.SITE_URL ? process.env.SITE_URL.replace(/\/*$/, '/') : '';

await mkdir(OUT); // stops here if _site is still there from last time
for (const name of PUBLIC) await cp(new URL(name, import.meta.url), new URL(name, OUT), { recursive: true });
const page = new URL('index.html', OUT);
await writeFile(page, (await readFile(page, 'utf8')).replace('content="preview.png"', `content="${site}preview.png"`));
console.log('Ready in _site');
