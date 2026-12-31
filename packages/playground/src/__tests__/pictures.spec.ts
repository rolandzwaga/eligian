import { describe, expect, it } from 'vitest';
import { addressFrom } from '../page/pictures.js';

describe('the address of a picture in the code', () => {
  it.each([
    ['main.eligian', 'me.jpg', './me.jpg'],
    ['race/play.eligian', 'race/me.jpg', './me.jpg'],
    ['controls/controls.css', 'race/me.jpg', '../race/me.jpg'],
    ['a/b/c.html', 'a/me.jpg', '../me.jpg'],
    ['main.eligian', 'race/me.jpg', './race/me.jpg'],
  ])('from %s to %s is %s', (file, picture, address) => {
    expect(addressFrom(file, picture)).toBe(address);
  });
});
