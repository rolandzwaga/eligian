/** The page with the QR code, for the big screen before the talk. */
import { renderSVG } from 'uqr';
import { escapeHtml } from '../bundler/html-generator.js';

const STYLE = `
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-content: center; justify-items: center; gap: 4vmin; padding: 4vmin; background: #fff; color: #14171f; font: 5vmin/1.3 system-ui, sans-serif; text-align: center; }
h1, p { margin: 0; }
h1 { font-size: 7vmin; }
svg { width: min(60vh, 80vw); height: auto; }
p { overflow-wrap: anywhere; font-weight: 600; }
`;

export function joinPage(address: string): string {
  const code = renderSVG(address, { border: 2 }).replace('<svg', '<svg aria-hidden="true"');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Join in</title>
<style>${STYLE}</style>
</head>
<body>
<h1>Join in with your phone</h1>
${code}
<p>${escapeHtml(address)}</p>
</body>
</html>
`;
}
