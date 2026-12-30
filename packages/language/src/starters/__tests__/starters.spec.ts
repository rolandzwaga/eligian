/**
 * Project starters (audit idea #12). That every starter checks clean is
 * tested in the CLI (init.spec.ts); here: the files and their contents.
 */
import { describe, expect, test } from 'vitest';
import { findStarter, packageNameFor, STARTERS, starterFiles } from '../starters.js';

describe('project starters', () => {
  test.each(STARTERS.map(starter => starter.name))('%s has the project files', name => {
    const files = starterFiles(name, { title: 'Demo Talk' });
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        'main.eligian',
        'layout.html',
        'styles.css',
        'locales.json',
        'package.json',
        'README.md',
      ])
    );
    // The JSON files parse, the locales cover the declared languages
    expect(Object.keys(JSON.parse(files['locales.json']))).toEqual(['en-US', 'nl-NL']);
    const pkg = JSON.parse(files['package.json']);
    expect(pkg.name).toBe('demo-talk');
    expect(pkg.scripts.check).toBe('eligian check main.eligian');
    expect(files['main.eligian']).toMatch(/^languages \{/);
  });

  // Spec 065: `opacity: 0` alone leaves a beat to screen readers and the Tab key
  test.each(STARTERS.map(starter => starter.name))('%s has accessible styles', name => {
    const css = starterFiles(name)['styles.css'];
    expect(css).toMatch(/\.beat \{[^}]*visibility: hidden;/);
    expect(css).toMatch(/\.is-visible \{[^}]*visibility: inherit;/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.beat \{\s*transform: none;/);
    expect(css).toContain(':focus-visible {');
  });

  test('the title is used, with a default', () => {
    expect(starterFiles('blank', { title: 'Hello' })['main.eligian']).toContain('timeline "Hello"');
    expect(starterFiles('blank')['main.eligian']).toContain('timeline "My Presentation"');
  });

  test('the library starter has a library file', () => {
    const files = starterFiles('library');
    expect(files['lib/effects.eligian']).toMatch(/^library effects/);
    expect(files['main.eligian']).toContain('from "./lib/effects.eligian"');
  });

  test('package names and lookup', () => {
    expect(packageNameFor('My Talk!')).toBe('my-talk');
    expect(packageNameFor('!!!')).toBe('presentation');
    expect(findStarter('video')?.notes).toEqual([expect.stringContaining('media/intro.mp4')]);
    expect(findStarter('slides')).toBeUndefined();
  });

  // Recorded at 095e9d5, before the starters knew routes; not updated in spec 061 phase 4.
  // Spec 065 phase 1 updated the stylesheets only.
  describe('baseline (spec 061 phase 4)', () => {
    test.each(STARTERS.map(starter => starter.name))('%s without routes', name => {
      expect(starterFiles(name, { title: 'Demo Talk' })).toMatchSnapshot();
    });
  });

  // Spec 061 phase 4 (FR-016, SC-008); that the variant checks, plays and links is in init.spec.ts.
  test.each(['blank', 'video', 'library'] as const)('%s ignores routes', name => {
    expect(starterFiles(name, { title: 'Demo Talk', routes: true })).toEqual(
      starterFiles(name, { title: 'Demo Talk' })
    );
  });

  describe('chapters with routes', () => {
    const plain = starterFiles('chapters', { title: 'Demo Talk' });
    const routed = starterFiles('chapters', { title: 'Demo Talk', routes: true });

    /** The source of one timeline of the routed main.eligian, up to its closing brace. */
    const timeline = (name: string): string => {
      const source = routed['main.eligian'];
      const start = source.indexOf(`timeline "${name}"`);
      expect(start).toBeGreaterThan(-1);
      return source.slice(start, source.indexOf('\n}\n', start));
    };

    test('only main.eligian and layout.html differ from the plain starter', () => {
      expect(Object.keys(routed)).toEqual(Object.keys(plain));
      expect(Object.keys(plain).filter(file => routed[file] !== plain[file])).toEqual([
        'main.eligian',
        'layout.html',
      ]);
    });

    test.each(['Chapter 1', 'Chapter 2'])('the space key toggles %s', name => {
      expect(timeline(name)).toContain('on key "space" toggle');
    });

    test('the hub has one route menu that plays, and no click listener', () => {
      const hub = timeline('Hub');
      expect(hub.split('addController("NavigationController", true)')).toHaveLength(2);
      expect(hub.split('removeControllerFromElement("NavigationController")')).toHaveLength(2);
      expect(hub).not.toContain('on click');
    });
  });
});
