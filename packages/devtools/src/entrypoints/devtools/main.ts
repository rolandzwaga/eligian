/// <reference types="wxt/vite-builder-env" />
import { type Browser, browser } from 'wxt/browser';

const { panels } = browser.devtools;

void panels.create('Eligius', '', 'panel.html');

const fill = (sidebar: Browser.devtools.panels.ExtensionSidebarPane) =>
  sidebar.setPage('element.html');

// Chrome returns a promise from version 152 on only
if (import.meta.env.FIREFOX) void panels.elements.createSidebarPane('Eligius').then(fill);
else panels.elements.createSidebarPane('Eligius', fill);
