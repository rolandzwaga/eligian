/** A frame with a presentation (frame.ts): what it says, and what it hears once it is loaded */
import type { FromFrame, ToFrame } from '../frame-protocol.js';

type Listeners = {
  readonly [Type in Exclude<FromFrame['type'], 'ready'>]: (
    message: Extract<FromFrame, { type: Type }>
  ) => void;
};

/** @param folder the address of the folder with the scripts */
export function openFrame(
  frame: HTMLIFrameElement,
  folder: string,
  listeners: Listeners
): (message: ToFrame) => void {
  let ready: () => void;
  const isReady = new Promise<void>(done => {
    ready = done;
  });
  addEventListener('message', ({ source, data }: MessageEvent<FromFrame>) => {
    if (source !== frame.contentWindow) return;
    switch (data.type) {
      case 'ready':
        return ready();
      case 'state':
        return listeners.state(data);
      case 'error':
        return listeners.error(data);
      case 'relay':
        return listeners.relay(data);
    }
  });
  // An example uses the fonts of the website
  frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>The presentation</title>
<link rel="stylesheet" href="${folder}fonts.css"></head>
<body><div id="eligius-container"></div><script src="${folder}frame.js"></script></body></html>`;
  return message => void isReady.then(() => frame.contentWindow?.postMessage(message, '*'));
}
