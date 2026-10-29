// Servidor estático simples para pré-visualização local (desenvolvimento).
// Uso: node scripts/dev-server.mjs  →  abre em http://localhost:3000
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = normalize(join(fileURLToPath(import.meta.url), '..', '..'));
const PORTA = Number(process.env.PORT) || 3000;

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

const servidor = createServer(async (req, res) => {
  try {
    let caminho = decodeURIComponent(new URL(req.url, `http://localhost:${PORTA}`).pathname);
    if (caminho === '/') caminho = '/index.html';

    // Impede sair da raiz do projeto.
    const alvo = normalize(join(RAIZ, caminho));
    if (!alvo.startsWith(RAIZ)) {
      res.writeHead(403).end('Acesso negado');
      return;
    }

    const dados = await readFile(alvo);
    res.writeHead(200, {
      'Content-Type': TIPOS[extname(alvo).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(dados);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h1>404</h1><p>Arquivo nao encontrado.</p>');
  }
});

servidor.listen(PORTA, () => {
  console.log(`Servidor de pre-visualizacao em http://localhost:${PORTA}`);
  console.log(`  Painel:  http://localhost:${PORTA}/index.html`);
  console.log(`  Movel:   http://localhost:${PORTA}/app.html`);
});
