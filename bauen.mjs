// Baut aus quelle/ die fertige index.html. Aufruf: npm run bauen
import { build } from 'esbuild'; import fs from 'fs'; import { fileURLToPath } from 'url';
const d = fileURLToPath(new URL('.', import.meta.url));
const r = await build({ entryPoints: [d + 'quelle/welt.js'], bundle: true, minify: true, format: 'iife', write: false, charset: 'utf8', legalComments: 'inline' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
fs.writeFileSync(d + 'index.html', fs.readFileSync(d + 'quelle/vorlage.html', 'utf8').replace('/*CODE*/', () => js));
console.log('index.html ist fertig:', js.length >> 10, 'KB');
