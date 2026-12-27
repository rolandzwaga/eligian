// node render.mjs <bundle dir> <out.mp4> <from s> <length s> [fps] [w] [h] [probe expression]
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, resolve, sep } from 'node:path';
const [dir, out, from, length, fps = 30, w = 1280, h = 720, probe] = process.argv.slice(2);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg' };
const root = resolve(dir);
const server = createServer((q, r) => {
  const p = resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root + sep) || !existsSync(p)) return r.writeHead(404).end();
  const body = readFileSync(p), range = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? '');
  if (range) { const a = +range[1], b = range[2] ? +range[2] : body.length - 1; return r.writeHead(206, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${body.length}` }).end(body.subarray(a, b + 1)); }
  r.writeHead(200, { 'accept-ranges': 'bytes', 'content-type': MIME[extname(p)] ?? 'application/octet-stream' }).end(readFileSync(p));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const profile = mkdtempSync(join(tmpdir(), 'eligian-render-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' });
const portFile = join(profile, 'DevToolsActivePort');
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; !existsSync(portFile) && i < 100; i++) await sleep(100);
await sleep(100);
const port = readFileSync(portFile, 'utf8').split('\n')[0];
const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => (ws.onopen = r));
let id = 0; const wait = new Map(); const problems = [];
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const { ok, no } = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console: ' + m.params.args.map(a => a.description ?? a.value).join(' '));
};
const cdp = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
const run = async expression => {
  const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
let code = 0;
try {
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: process.env.MOTION ?? 'no-preference' }] });
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(new URL('./clock.js', import.meta.url), 'utf8') + readFileSync(new URL('./media.js', import.meta.url), 'utf8') });
  await cdp('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  for (let i = 0; !(await run('!!window.EligiusBundled?.ready')) && i < 100; i++) await sleep(50);
  const ready = await run(`Promise.race([window.EligiusBundled.ready.then(() => 'ready'), new Promise(r => __render.realTimeout(() => r('timeout'), 15000))])`);
  if (ready !== 'ready') throw new Error('engine not ready: ' + JSON.stringify(await run('__render.stats()')));
  await run('document.fonts.ready.then(() => 1)');
  if (process.env.KEEP !== '1') await run(readFileSync(new URL('./controls.js', import.meta.url), 'utf8'));
  let hidden;
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise(r => ff.on('close', r));
  const first = Math.round(from * fps), last = first + Math.round(length * fps);
  const hashes = [], values = []; const t0 = Date.now();
  for (let n = 0; n < last; n++) {
    await run(`__render.step(${(n * 1000) / fps})`);
    if (process.env.KEEP !== '1') hidden = await run('__render.hide()');
    if (n < first) continue;
    if (probe) values.push(await run(probe));
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
    const png = Buffer.from(data, 'base64');
    hashes.push(createHash('sha1').update(png).digest('hex'));
    if (process.env.DUMP) writeFileSync(join(process.env.DUMP, String(n).padStart(4,'0') + '.png'), png);
    if (!ff.stdin.write(png)) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  code = await done;
  const s = (Date.now() - t0) / 1000;
  writeFileSync(out + '.json', JSON.stringify({ hashes, values }));
  console.log(JSON.stringify({ media: await run('__render.media()'), webcodecs: await run(`(async () => { const r = {}; for (const codec of ['avc1.640028', 'av01.0.08M.08', 'vp09.00.40.08']) r[codec] = (await VideoEncoder.isConfigSupported({ codec, width: 1280, height: 720, framerate: 30, bitrate: 8e6 })).supported; r.aac = (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 })).supported; r.opus = (await AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 })).supported; return r; })()`), hidden, out, frames: hashes.length, distinct: new Set(hashes).size, seconds: s, stats: await run('__render.stats()'), ffmpeg: code, problems: [...new Set(problems)] }, null, 1));
} catch (e) { console.error(e, problems); code = 1; }
finally { await cdp('Browser.close').catch(() => {}); server.close(); process.exit(code); }
