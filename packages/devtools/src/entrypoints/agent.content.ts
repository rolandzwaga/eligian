import { defineContentScript } from 'wxt/utils/define-content-script';
import { installAgent } from '../agent/agent.js';

/**
 * Only on this computer. On any other site the panel's *Reload with DevTools* button runs this
 * same file, for that one page load, so the extension asks for no access to other sites.
 */
export default defineContentScript({
  matches: ['*://localhost/*', '*://127.0.0.1/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main: () => installAgent(window),
});
