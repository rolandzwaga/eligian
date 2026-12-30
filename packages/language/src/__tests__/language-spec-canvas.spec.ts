/**
 * Spec 060 phase 5 (SC-001 to SC-005, SC-006 fragments): LANGUAGE_SPEC.md documents canvas
 * rendering. Renderers in `extensions` (§3.2.5), shader imports (§3.2.2, §3.2.6), the controller
 * table and its IDE support (§8.1.1), canvases and pinned labels (§8.1.2), frame parameters
 * (§8.1.3), the keywords, the grammar summary, the version and the diagnostic codes. Every
 * `eligian` fragment of the canvas sections parses; the complete programs are checked by
 * `language-spec-canvas-blocks.spec.ts`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONTROLLERS } from '../completion/metadata/controllers.generated.js';
import { getAllOperations } from '../completion/registry.js';
import { createTestContext, type TestContext } from './test-helpers.js';

const SPEC = fs
  .readFileSync(path.resolve(__dirname, '../../../../LANGUAGE_SPEC.md'), 'utf8')
  .replace(/\r\n?/g, '\n');

interface Fence {
  readonly lang: string;
  readonly body: string;
  /** The last non-blank line before the opening fence. */
  readonly before: string;
}

/** The fenced code blocks of `text`, in order. */
function fencesOf(text: string): Fence[] {
  const lines = text.split('\n');
  const fences: Fence[] = [];
  let open: { lang: string; before: string; body: string[] } | undefined;
  let lastNonBlank = '';
  for (const line of lines) {
    if (open) {
      if (/^```\s*$/.test(line)) {
        fences.push({ lang: open.lang, body: open.body.join('\n'), before: open.before });
        open = undefined;
      } else {
        open.body.push(line);
      }
      continue;
    }
    const opening = /^```(\S*)\s*$/.exec(line);
    if (opening) {
      open = { lang: opening[1], before: lastNonBlank, body: [] };
      continue;
    }
    if (line.trim() !== '') lastNonBlank = line.trim();
  }
  return fences;
}

/**
 * The section from the line that starts with `headingPrefix` to the next heading of the same or a
 * higher level (lines inside code fences are not headings). Throws when the heading is missing.
 */
function sectionOf(spec: string, headingPrefix: string): string {
  const lines = spec.split('\n');
  const start = lines.findIndex(line => line.startsWith(headingPrefix));
  if (start < 0) throw new Error(`LANGUAGE_SPEC.md has no heading "${headingPrefix}"`);
  const level = /^#+/.exec(headingPrefix)![0].length;
  const heading = new RegExp(`^#{1,${level}} `);
  let inFence = false;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^```/.test(lines[i])) inFence = !inFence;
    else if (!inFence && heading.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

/** The `eligian` blocks of a section, without the `**Syntax**:` ones. */
function eligianBlocks(section: string): string[] {
  return fencesOf(section)
    .filter(fence => fence.lang === 'eligian' && fence.before !== '**Syntax**:')
    .map(fence => fence.body);
}

const isProgram = (block: string): boolean => /^timeline\s+"/m.test(block);

/** The lines of `text` from the one starting with `lead` up to the next blank line. */
function paragraphOf(text: string, lead: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex(line => line.startsWith(lead));
  if (start < 0) throw new Error(`no paragraph starting "${lead}"`);
  const rest = lines.slice(start);
  const blank = rest.findIndex(line => line.trim() === '');
  return (blank < 0 ? rest : rest.slice(0, blank)).join('\n');
}

const lineStarting = (text: string, lead: string): string | undefined =>
  text.split('\n').find(line => line.startsWith(lead));

const CODES = [
  'invalid-pinned-label-anchor',
  'animate-parameter-placement',
  'animate-parameter-open-range',
  'animate-parameter-in-end',
  'unknown-parameter-target',
  'duplicate-init-block',
  'canvas-controller-in-timeline',
  'unknown-renderer',
  'renderer-not-literal',
  'host-name-clash',
  'shader-import-error',
  'shader-outside-renderer-options',
  'shader-file-as-html',
] as const;

describe('§3.2.5 renderers', () => {
  it.each([
    'renderer Globe',
    'renderers',
    'IRenderer',
    '`setup(context)`',
    '`render(frame)`',
    '`dispose()`',
    'class methods',
    'contextType',
    "'webgl2'",
    "'none'",
    '`new Renderer(eventbus)`',
    'host-name-clash',
    'unknown-renderer',
    'renderer-not-literal',
    'host_controller_builtin',
    'stand-in',
  ])('names %s', term => {
    expect(sectionOf(SPEC, '#### 3.2.5')).toContain(term);
  });
});

describe('§8.1.2 canvas and pinned labels', () => {
  it.each([
    'CanvasController',
    'PinnedLabelController',
    'maxPixelRatio',
    'renderWhenHidden',
    'rendererOptions',
    '"ISS"',
    'descendant',
    'margin',
    '`init`',
    '**Attach canvases in `init`**',
    'canvas-controller-in-timeline',
    'invalid-pinned-label-anchor',
  ])('names %s', term => {
    expect(sectionOf(SPEC, '### 8.1.2')).toContain(term);
  });

  it('has a point anchor', () => {
    const section = sectionOf(SPEC, '### 8.1.2');
    expect(section.includes('[0, 0, 0]') || section.includes('[x, y, z]')).toBe(true);
  });

  it('§3.5 points to Attach canvases in', () => {
    expect(sectionOf(SPEC, '### 3.5')).toContain('Attach canvases in');
  });
});

describe('§8.1.1 table', () => {
  it('one row per controller of the installed eligius', () => {
    const section = sectionOf(SPEC, '### 8.1.1');
    const rows = [...section.matchAll(/^\| `(\w+)`/gm)].map(m => m[1]);
    expect([...rows].sort()).toEqual(CONTROLLERS.map(c => c.name).sort());
    const lines = section.split('\n');
    expect(lines.filter(line => line.startsWith('| `CanvasController`'))).toHaveLength(1);
    expect(lines.filter(line => line.startsWith('| `PinnedLabelController`'))).toHaveLength(1);
  });

  it('LottieController has target', () => {
    const row = lineStarting(sectionOf(SPEC, '### 8.1.1'), '| `LottieController`');
    expect(row).toBeDefined();
    expect(row).toContain('target');
  });

  it('IDE Support names the labelId parameters and the canvas completions', () => {
    const section = sectionOf(SPEC, '### 8.1.1');
    const labelLine = lineStarting(section, '- **Label ID autocomplete**');
    expect(labelLine).toBeDefined();
    expect(labelLine).toContain('LabelController');
    expect(labelLine).toContain('PinnedLabelController');

    const ide = section.indexOf('**IDE Support**:');
    expect(ide).toBeGreaterThanOrEqual(0);
    const ideLines = section.slice(ide).split('\n');
    expect(ideLines.some(l => l.includes('CanvasController') && l.includes('renderer'))).toBe(true);
    expect(ideLines.some(l => l.includes('PinnedLabelController') && l.includes('target'))).toBe(
      true
    );
  });
});

describe('§8.1.3 frame parameters', () => {
  it('names every easing of the metadata', () => {
    const easing = getAllOperations()
      .find(o => o.systemName === 'animateParameter')!
      .parameters.find(p => p.name === 'easing')!;
    expect(Array.isArray(easing.type)).toBe(true);
    const values = (easing.type as Array<{ value: string }>).map(t => t.value);
    expect(values.length).toBeGreaterThan(0);
    const section = sectionOf(SPEC, '### 8.1.3');
    for (const value of values) expect(section, value).toContain(value);
  });

  it.each([
    'setParameter',
    'animateParameter',
    'LottieController',
    'unknown-parameter-target',
    'animate-parameter-placement',
    'animate-parameter-in-end',
    'animate-parameter-open-range',
  ])('names %s', term => {
    expect(sectionOf(SPEC, '### 8.1.3')).toContain(term);
  });
});

describe('§3.2.2 and §3.2.6 shaders', () => {
  it('the Import Types list has shader', () => {
    expect(paragraphOf(sectionOf(SPEC, '#### 3.2.2'), '**Import Types**')).toContain('`shader`');
  });

  it('the .frag line also names .vert, .glsl and shader', () => {
    const inference = paragraphOf(sectionOf(SPEC, '#### 3.2.2'), '**Type Inference**');
    const fragLines = inference.split('\n').filter(line => line.includes('.frag'));
    expect(fragLines).toHaveLength(1);
    for (const term of ['.vert', '.glsl', 'shader']) expect(fragLines[0]).toContain(term);
  });

  it.each([
    'template:shader/',
    'rendererOptions',
    'shader-outside-renderer-options',
    'shader-file-as-html',
    'shader-import-error',
    '.templates.json',
    'eligius-E001',
  ])('§3.2.6 names %s', term => {
    expect(sectionOf(SPEC, '#### 3.2.6')).toContain(term);
  });
});

describe('keywords, grammar summary, version', () => {
  it('§2.4 block has renderer and shader', () => {
    const [keywords] = fencesOf(sectionOf(SPEC, '### 2.4'));
    expect(keywords).toBeDefined();
    const words = keywords.body.split(/\s+/);
    expect(words).toContain('renderer');
    expect(words).toContain('shader');
  });

  it('Import keywords marks them contextual', () => {
    const line = lineStarting(SPEC, '- **Import keywords**');
    expect(line).toBeDefined();
    expect(line).toContain('`renderer`');
    expect(line).toContain('`shader`');
    expect(line).toContain('contextual');
  });

  it('reserved sentence has neither', () => {
    const reserved = paragraphOf(SPEC, '**Reserved keywords**');
    expect(reserved).not.toContain('`renderer`');
    expect(reserved).not.toContain('`shader`');
  });

  it('grammar summary', () => {
    const summary = fencesOf(SPEC).find(fence => fence.body.includes('EligianFile     :='));
    expect(summary).toBeDefined();
    expect(summary!.body).toContain('InitBlock');
    expect(summary!.body).toContain('HostRenderer');
    expect(summary!.body).toContain("'shader'");
  });

  it('version 1.9.0 or later and Appendix C', () => {
    const version = /\*\*Version\*\*: (\d+)\.(\d+)\.(\d+)/.exec(SPEC);
    expect(version).not.toBeNull();
    const [major, minor] = [Number(version![1]), Number(version![2])];
    expect(major > 1 || (major === 1 && minor >= 9)).toBe(true);
    expect(SPEC.split('\n').some(line => line.startsWith('| 1.9.0 |'))).toBe(true);
  });

  it.each(CODES)('documents %s', code => {
    expect(SPEC).toContain(code);
  });
});

// The blocks are listed at collection time (it.each needs them). A missing section does not
// stop the collection: it becomes a failing case below, so the other sections' cases still run.
const CANVAS_SECTIONS = ['#### 3.2.2', '#### 3.2.5', '#### 3.2.6', '### 8.1.2', '### 8.1.3'];
const sections = CANVAS_SECTIONS.map(heading => {
  try {
    return { heading, text: sectionOf(SPEC, heading) };
  } catch (error) {
    return { heading, error: (error as Error).message };
  }
});
const blocks = sections.flatMap(s => ('text' in s && s.text ? eligianBlocks(s.text) : []));
const programs = blocks.filter(isProgram);
const fragments = blocks.filter(block => !isProgram(block));

describe('code blocks', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  it.each(CANVAS_SECTIONS)('section %s exists', heading => {
    const found = sections.find(s => s.heading === heading)!;
    expect('error' in found ? found.error : undefined).toBeUndefined();
  });

  it('the sections hold a complete program', () => {
    expect(programs.length).toBeGreaterThanOrEqual(1);
  });

  it.each(fragments)('fragment %# parses', async block => {
    const { parseResult } = await ctx.parse(block);
    expect(parseResult.lexerErrors).toEqual([]);
    expect(parseResult.parserErrors).toEqual([]);
  });

  it('§3.2.2 Examples has the shader line', () => {
    expect(sectionOf(SPEC, '#### 3.2.2')).toMatch(
      /^import globeFrag from "\.\/globe\.frag"\s*(\/\/.*)?$/m
    );
  });
});
