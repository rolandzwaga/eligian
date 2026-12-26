import { render } from 'preact';
import { browser } from 'wxt/browser';
import { createElementSession } from '../../panel/element-session.js';
import { ElementView } from '../../panel/element-view.js';
import { inspectedPage } from '../../panel/inspected-page.js';
import '../panel/style.css';

if (browser.devtools.panels.themeName === 'dark') document.documentElement.classList.add('dark');

const session = createElementSession(inspectedPage);
session.start();
render(<ElementView session={session} />, document.getElementById('app')!);
