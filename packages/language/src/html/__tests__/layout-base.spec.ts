import { describe, expect, it } from 'vitest';
import { layoutForProgram } from '../layout-base.js';

describe('layoutForProgram', () => {
  it.each([
    ['./parts/layout.html', './logo.png', './parts/logo.png'],
    ['./parts/layout.html', 'logo.png?v=2#x', './parts/logo.png?v=2#x'],
    ['./parts/layout.html', '../img/a%20b.png', './img/a%20b.png'],
    ['../shared/layout.html', './logo.png', '../shared/logo.png'],
    ['../shared/layout.html', '../../logo.png', '../../logo.png'],
    ['./50%/layout.html', './logo.png', './50%25/logo.png'],
    ['./parts/layout.html', '/logo.png', '/logo.png'],
    ['./parts/layout.html', 'https://example.com/logo.png', 'https://example.com/logo.png'],
  ])('%s: %s is %s for the program', (layout, address, expected) => {
    expect(layoutForProgram(`<p>a</p><img src="${address}">`, layout)).toBe(
      `<p>a</p><img src="${expected}">`
    );
  });

  it('leaves a layout next to the program as it is written', () => {
    const html = '<img src=logo.png> <img srcset="a.png 1x, ./b.png 2x">';
    expect(layoutForProgram(html, './layout.html')).toBe(html);
  });
});
