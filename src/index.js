const http = require('node:http');

const project = "Technical Support Engineer 2 API Diagnostics Lab";
const requestLog = [];

function diagnostics() {
  return { project, status: 'ok', requests: requestLog.length, checkedAt: new Date().toISOString() };
}

const server = http.createServer((req, res) => {
  requestLog.push({ method: req.method, url: req.url, at: Date.now() });
  if (requestLog.length > 100) requestLog.shift();
  res.setHeader('content-type', 'application/json');
  if (req.url === '/health') { res.end(JSON.stringify({ status: 'ok' })); return; }
  if (req.url === '/api/diagnostics') { res.end(JSON.stringify(diagnostics())); return; }
  if (req.url === '/api/requests') { res.end(JSON.stringify(requestLog)); return; }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'not_found' }));
});

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, () => console.log(project + ' listening on ' + port));
}

module.exports = { server, diagnostics, requestLog };
