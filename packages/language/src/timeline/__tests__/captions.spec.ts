/** The `captions` block of a video or audio timeline (spec 065): a WebVTT file per language. */
import { Effect } from 'effect';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  createTestContext,
  DiagnosticSeverity,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { transformAST } from '../../compiler/ast-transformer.js';
import { messageText } from '../../utils/diagnostic-message.js';

describe('captions', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const film = (block: string, header = 'using video from "./film.mp4"') =>
    `timeline "Film" in "#player" ${header} {\n${block}\n  at 0s..1s [ log("x") ]\n}`;

  async function check(code: string) {
    const { diagnostics, program, document } = await ctx.parseAndValidate(code);
    expect(document.parseResult.parserErrors.map(e => e.message)).toEqual([]);
    const codes = diagnostics
      .filter(d => d.severity === DiagnosticSeverity.Error)
      .filter(d => !messageText(d.message).startsWith('Unknown CSS'))
      .map(d => d.code);
    return { codes, program };
  }

  async function positionSource(code: string) {
    const { codes, program } = await check(code);
    expect(codes).toEqual([]);
    const { config } = await Effect.runPromise(transformAST(program));
    return config.timelines[0].positionSource;
  }

  const TWO = '"en-US" "./film.en.vtt"\n"nl-NL" "../film.nl.vtt"';

  test('become the tracks of the position source, with the labels of the languages', async () => {
    const languages = 'languages {\n  * "en-US" "English"\n}\n';

    expect(await positionSource(`${languages}${film(`captions {\n${TWO}\n}`)}`)).toEqual({
      selector: '#player',
      sources: [{ src: './film.mp4', type: 'video/mp4' }],
      tracks: [
        { src: './film.en.vtt', srclang: 'en-US', label: 'English' },
        { src: '../film.nl.vtt', srclang: 'nl-NL' },
      ],
    });
  });

  test('captions shown are on from the start, also for audio', async () => {
    const audio = film(`captions shown { "en-US" "./a.vtt" }`, 'using audio from "./a.mp3"');

    expect(await positionSource(audio)).toMatchObject({
      tracks: [{ src: './a.vtt', srclang: 'en-US' }],
      showCaptions: true,
    });
  });

  test('without the block the position source has no tracks', async () => {
    const source = await positionSource(film(''));

    expect(source).not.toHaveProperty('tracks');
    expect(source).not.toHaveProperty('showCaptions');
  });

  test.each([
    ['a raf timeline', film('captions { "en-US" "./a.vtt" }', 'using raf'), 'captions-not-media'],
    [
      'a second block',
      film('captions { "en-US" "./a.vtt" }\ncaptions { "nl-NL" "./b.vtt" }'),
      'captions-duplicate',
    ],
    ['a wrong code', film('captions { "english" "./a.vtt" }'), 'invalid_language_code_format'],
    [
      'a language twice',
      film('captions { "en-US" "./a.vtt" "en-US" "./b.vtt" }'),
      'duplicate_language_code',
    ],
    ['an absolute path', film('captions { "en-US" "/a.vtt" }'), 'ABSOLUTE_PATH'],
  ])('%s is an error', async (_, code, expected) => {
    expect((await check(code)).codes).toEqual([expected]);
  });

  test('captions and shown stay usable as names', async () => {
    const code = `const shown = 5
action captions(shown: number) [ log(shown) ]
timeline "t" in "#stage" using raf {
  at 0s..1s captions(@shown)
}`;

    expect((await check(code)).codes).toEqual([]);
  });
});
