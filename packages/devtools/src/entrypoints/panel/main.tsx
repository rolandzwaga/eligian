import { render } from 'preact';
import { browser } from 'wxt/browser';
import { App } from '../../panel/app.js';
import { inspectedPage } from '../../panel/inspected-page.js';
import { createSession } from '../../panel/session.js';
import './style.css';

if (browser.devtools.panels.themeName === 'dark') document.documentElement.classList.add('dark');

const session = createSession(inspectedPage);
session.start();
render(<App session={session} />, document.getElementById('app')!);
