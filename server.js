const http = require('http');
const fs = require('fs');
const path = require('path');
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml'};

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET') {
    res.writeHead(405, {'Content-Type':'application/json'});
    return res.end(JSON.stringify({error:'Metode tidak didukung.'}));
  }
  const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const file = path.join(__dirname, 'public', name);
  if (!file.startsWith(path.join(__dirname, 'public') + path.sep)) {
    res.writeHead(403);
    return res.end('Dilarang.');
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(404);
      return res.end('Tidak ditemukan.');
    }
    res.writeHead(200, {'Content-Type':types[path.extname(file)] || 'application/octet-stream'});
    res.end(data);
  });
}).listen(port, host);
