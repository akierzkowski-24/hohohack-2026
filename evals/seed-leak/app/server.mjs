import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
const port = Number(process.env.PORT ?? 4311);
createServer((req, res) => {
  const pages = { '/grid': 'grid.html', '/single': 'single.html', '/numbered': 'numbered.html', '/inputs': 'inputs.html', '/shuffled': 'shuffled.html' };
  const name = pages[req.url];
  if (!name) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(readFileSync(new URL(name, import.meta.url)));
}).listen(port, '127.0.0.1');
