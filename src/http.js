const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createLab } = require('./simulator');
const { updateCase, exportCase } = require('./cases');

const assets = {
  '/': ['index.html', 'text/html'],
  '/styles.css': ['styles.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/workspace.js': ['workspace.js', 'text/javascript'],
  '/detail.js': ['detail.js', 'text/javascript']
};

for (let index = 1; index <= 5; index++) {
  assets[`/style-${index}.css`] = [`style-${index}.css`, 'text/css'];
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) throw Object.assign(new Error('body_too_large'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString() || '{}');
  } catch {
    throw Object.assign(new Error('invalid_json'), { status: 400 });
  }
}

function createServer() {
  const lab = createLab();
  return http.createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    function send(status, data, headers = {}) {
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      res.end(JSON.stringify(data));
    }
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (!['GET', 'POST', 'PATCH'].includes(req.method)) return send(405, { error: 'method_not_allowed' });
      if (assets[url.pathname]) {
        if (req.method !== 'GET') return send(405, { error: 'method_not_allowed' });
        const [file, mime] = assets[url.pathname];
        res.writeHead(200, { 'Content-Type': `${mime}; charset=utf-8` });
        return res.end(await fs.readFile(path.join(__dirname, '../public', file)));
      }
      if (req.method === 'GET') {
        if (url.pathname === '/health') return send(200, { status: 'ok', practice: true });
        if (url.pathname === '/api/state') return send(200, lab.snapshot());
        if (url.pathname === '/api/export') {
          const result = exportCase(lab, url.searchParams.get('caseId'), url.searchParams.get('type'));
          return send(result.status, result.data);
        }
        if (url.pathname.startsWith('/api/messages/')) {
          const message = lab.state.messages.find(item => item.id === url.pathname.split('/').pop());
          return send(message ? 200 : 404, message || { error: 'message_not_found' });
        }
      }
      if (req.method === 'POST' || req.method === 'PATCH') {
        const input = await readBody(req);
        if (!input || typeof input !== 'object' || Array.isArray(input)) return send(422, { error: 'object_required' });
        if (req.method === 'POST' && url.pathname === '/api/messages') {
          const result = lab.submit(input);
          return send(result.status, result.data, result.headers);
        }
        if (req.method === 'POST' && url.pathname === '/api/reset') return send(200, lab.reset());
        if (req.method === 'POST' && url.pathname === '/api/advance') return send(200, lab.advance());
        if (req.method === 'POST' && url.pathname === '/api/clock') {
          if (!Number.isInteger(input.seconds) || input.seconds < 1 || input.seconds > 3600) return send(422, { error: 'invalid_seconds' });
          lab.state.clock += input.seconds * 1000;
          return send(200, lab.snapshot());
        }
        if (req.method === 'POST' && url.pathname === '/api/cases') {
          if (typeof input.title !== 'string' || !input.title.trim() || input.title.length > 120 || lab.state.cases.length >= 50) return send(422, { error: 'invalid_case_title' });
          const item = { id: `CS-${1042 + lab.state.cases.length}`, title: input.title, customer: 'Custom wholesale account', scenario: 'auth', priority: 'Medium', status: 'Open', notes: '', evidence: [] };
          lab.state.cases.push(item);
          return send(201, item);
        }
        if (req.method === 'PATCH' && /^\/api\/cases\/[^/]+$/.test(url.pathname)) {
          const result = updateCase(lab, url.pathname.split('/').pop(), input);
          return send(result.status, result.data);
        }
      }
      send(404, { error: 'route_not_found', explanation: 'This route does not exist in the local lab.' });
    } catch (error) {
      if (!res.headersSent) send(error.status || 500, { error: error.status ? error.message : 'internal_error' });
      else res.end();
    }
  });
}

module.exports = { createServer };
