// 구글 없이 화면을 시험하는 로컬 서버.
// 실행: node test/dev_server.js  →  브라우저에서 http://localhost:8787
// docs/ 를 그대로 보여주고, POST /api 는 메모리 속 가짜 시트로 Code.gs 를 실행한다.
// 서버를 끄면 데이터는 처음(가상 30건)으로 돌아간다.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadGas } = require('./gas_mock');

const PORT = Number(process.env.PORT) || 8787;
const DOCS = path.join(__dirname, '..', 'docs');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const gas = loadGas({ verbose: true });

http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on('end', () => {
      const out = gas.ctx.doPost({ postData: { contents: body } }).getContent();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(out);
    });
    return;
  }
  const rel = decodeURIComponent((req.url.split('?')[0] === '/' ? '/index.html' : req.url.split('?')[0]));
  const file = path.join(DOCS, path.normalize(rel));
  if (!file.startsWith(DOCS) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('없음'); return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => {
  console.log('팀 예산관리 로컬 시험 서버: http://localhost:' + PORT + '  (끄기: Ctrl+C)');
});
