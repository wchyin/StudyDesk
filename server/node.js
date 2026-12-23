import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { extname } from 'node:path';
import { handle } from './api.js';
import { localLibrary } from './files.js';
const dir = process.env.DATA_DIR || 'private';
mkdirSync(dir, { recursive: true });
const sqlite = new DatabaseSync(dir + '/desk.sqlite');
sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
sqlite.exec(readFileSync('migrations/0001_init.sql', 'utf8'));
const db = {
  prepare(sql) {
    const stmt = sqlite.prepare(sql);
    return {
      bind: (...args) => ({
        all: () => ({ results: stmt.all(...args) }),
        run: () => ({ meta: stmt.run(...args) }),
      }),
    };
  },
};
const port = Number(process.env.PORT || 8787);
const origin = process.env.ORIGIN || 'http://127.0.0.1:' + port;
const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};
createServer(async (req, res) => {
  try {
    const path = new URL(req.url, origin).pathname;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (path.startsWith('/api/')) {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 1800000) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const request = new Request(origin + req.url, {
        method: req.method,
        headers: req.headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      });
      let library;
      try {
        library = localLibrary();
      } catch (e) {
        console.error(e.message);
        res
          .writeHead(500, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ error: '请检查本地课程清单，用 npm run check:content 定位错误' }));
        return;
      }
      const response = await handle(
        request,
        db,
        process.env.DESK_PASSWORD,
        req.socket.remoteAddress,
        library,
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const file =
      path === '/'
        ? '/index.html'
        : path === '/calendar'
          ? '/calendar.html'
          : path === '/quiz'
            ? '/quiz.html'
            : path;
    if (!/^\/[a-z0-9-]+\.(html|css|js|svg|json)$/.test(file)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    res.setHeader('Content-Type', types[extname(file)] + '; charset=utf-8');
    res.end(readFileSync('web' + file));
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, process.env.HOST || '127.0.0.1', () => console.log('StudyDesk ' + origin));
