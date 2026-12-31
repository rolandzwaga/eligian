/** Spec 068 phase 2: every example of the website that can run in the playground opens in it */
import { describe, expect, it } from 'vitest';
import {
  hasBrowser,
  isTrue,
  NO_PROBLEMS,
  openPage,
  projects,
  requested,
  tab,
  textOf,
  usePage,
} from './page-in-browser.js';

describe.skipIf(!hasBrowser)('the examples in the playground', () => {
  usePage();

  it('has examples to open', () => {
    expect(projects.length).toBeGreaterThan(5);
  });

  it.each(projects)('opens the example $name', async ({ id, name }) => {
    await openPage(`?example=${id}`);
    await isTrue(NO_PROBLEMS);
    await isTrue(`document.getElementById('scrubber').max > 0`);
    expect(await tab.evaluate('document.title')).toBe(`${name}: Eligian playground`);
    // It runs, and nothing fails in the first second
    await new Promise(done => setTimeout(done, 1000));
    expect(await textOf('#problems')).toBe('');
  });

  it('plays the film of an example from the website', () => {
    expect(requested).toContain('race/race.mp4');
  });
});
