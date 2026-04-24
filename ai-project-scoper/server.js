const http = require('http');
const https = require('https');

const PORT = 3000;
const API_KEY = process.env.ANTHROPIC_API_KEY;

if (!API_KEY) {
  console.error('Error: ANTHROPIC_API_KEY environment variable is not set.');
  process.exit(1);
}

const server = http.createServer(function(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');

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
  console.log('Proxy running at http://localhost:' + PORT);
  console.log('Open ai-project-scoper/index.html in your browser.');
});
