/** Temporary: where does IndexedDB of the Chrome of the runner get stuck? */
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { it } from 'vitest';
import { findBrowser, launchBrowser } from '../../../cli/src/render/browser.js';

const STEPS = `(async () => {
  let step = 'open';
  const done = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const work = (async () => {
    const opening = indexedDB.open('one', 1);
    opening.onupgradeneeded = () => { step = 'upgrade'; opening.result.createObjectStore('s'); };
    const database = await done(opening);
    for (const size of [300, 400000]) {
      step = 'put ' + size;
      await done(database.transaction('s', 'readwrite').objectStore('s').put({ a: new Uint8Array(size) }, 'k'));
      step = 'get ' + size;
      await done(database.transaction('s', 'readwrite').objectStore('s').get('k'));
    }
    return 'ok';
  })();
  return Promise.race([work.catch(String), new Promise(late => setTimeout(() => late('NO ANSWER at ' + step), 6000))]);
})()`;

it('tells', async () => {
  const server = http.createServer((_, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end('<title>x</title>');
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const seen: string[] = [];
  const end = Date.now() + 75_000;
  const worker = async () => {
    while (Date.now() < end) {
      const browser = await launchBrowser(findBrowser());
      try {
        const tab = await browser.openTab();
        const loaded = tab.once('Page.loadEventFired');
        await tab.send('Page.navigate', {
          url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
        });
        await loaded;
        seen.push(await tab.evaluate<string>(STEPS));
      } finally {
        await browser.close();
      }
    }
  };
  await Promise.all([worker(), worker()]);
  server.close();
  const counts = seen.reduce<Record<string, number>>(
    (all, one) => ({ ...all, [one]: (all[one] ?? 0) + 1 }),
    {}
  );
  console.log('IDB', JSON.stringify(counts));
}, 120_000);
