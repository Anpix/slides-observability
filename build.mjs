#!/usr/bin/env node
// Monta as duas versões da página a partir de src/.
//
// src/deck.html            estilos, os slides e os marcadores /*ENGINE*/ e /*APP*/
// src/opening-engine.js    motor da animação de abertura (Monitoring vs Observability)
// src/app.js               navegação, tela cheia, modos, sincronização, enquete e slides interativos
// src/firebase-config.js   configuração do Firebase (só na versão do site)
// src/firebase-backend.js  window.claude.use() em cima do Firestore (só na versão do site)
//
// Saída:
//   dist/observabilidade.html  página publicada no Claude
//   dist/site/index.html       página do Firebase Hosting
//
// Uso: npm run build

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const read = (...p) => readFileSync(join(root, ...p), 'utf8');
// Troca literal: o app.js tem $ e ${}, então nada de String.replace com texto.
const swap = (text, marker, content) => text.split(marker).join(content);
const size = (s) => Buffer.byteLength(s, 'utf8').toLocaleString('pt-BR');

const deck = read('src', 'deck.html');
const engine = read('src', 'opening-engine.js');
const app = read('src', 'app.js');

for (const marker of ['/*ENGINE*/', '/*APP*/']) {
  if (deck.split(marker).length !== 2) {
    console.error(`src/deck.html precisa ter ${marker} exatamente uma vez`);
    process.exit(1);
  }
}

const withEngine = swap(deck, '/*ENGINE*/', engine);
const dist = join(root, 'dist');

const out = swap(withEngine, '/*APP*/', app);
mkdirSync(dist, { recursive: true });
writeFileSync(join(dist, 'observabilidade.html'), out, 'utf8');
console.log(`dist/observabilidade.html (${size(out)} bytes)`);

const config = read('src', 'firebase-config.js');
const backend = read('src', 'firebase-backend.js');
const head = '<!doctype html>\n<html lang="pt-BR">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n';
const site = head + swap(withEngine, '/*APP*/', `${config}\n${backend}\n</script>\n<script>\n${app}`) + '\n</html>\n';
mkdirSync(join(dist, 'site'), { recursive: true });
writeFileSync(join(dist, 'site', 'index.html'), site, 'utf8');
console.log(`dist/site/index.html (${size(site)} bytes)`);
if (config.includes("projectId: ''")) {
  console.log('aviso: src/firebase-config.js ainda está vazio; o site vai rodar sem sincronização');
}
