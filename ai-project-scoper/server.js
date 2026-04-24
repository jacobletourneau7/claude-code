const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const API_KEY = process.env.ANTHROPIC_API_KEY;
const INDEX_PATH = path.join(__dirname, 'index.html');

if (!API_KEY) {
  console.error('Error: ANTHROPIC_API_KEY environment variable is not set.');
  process.exit(1);
}

const server = http.createServer(function(req, res) {
  // Serve index.html at / and /index.html
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    fs.readFile(INDEX_PATH, function(err, data) {
      if (err) {
        res.writeHead(500);
        res.end('Error loading index.html');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(data);
    });
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== 'POST' || req.url !== '/v1/messages') {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  var body = [];
  req.on('data', function(chunk) { body.push(chunk); });
  req.on('end', function() {
    var payload = Buffer.concat(body);

    var options = {
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'x-api-key': API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
        'content-length': payload.length
      }
    };

    var proxy = https.request(options, function(apiRes) {
      res.writeHead(apiRes.statusCode, { 'content-type': 'application/json' });
      apiRes.pipe(res);
    });

    proxy.on('error', function(err) {
      res.writeHead(502);
      res.end(JSON.stringify({ error: { message: err.message } }));
    });

    proxy.write(payload);
    proxy.end();
  });
});

server.listen(PORT, function() {
  console.log('Server running at http://localhost:' + PORT);
  console.log('Open that URL in your browser (or the forwarded port URL in Codespaces).');
});
