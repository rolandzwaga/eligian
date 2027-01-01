import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC_CODES } from '../validators/codes.js';
import { fencesOf, lineStarting, paragraphOf, SPEC, sectionOf } from './language-spec.js';

/** The sentences of the prose of `text`: no code blocks, line wraps joined, split at list items. */
function sentencesOf(text: string): string[] {
  return text
    .replace(/^```[\s\S]*?^```\s*$/gm, '\n\n')
    .split(/\n\s*\n|\n(?=[-|#])/)
    .flatMap(block => block.replace(/\s+/g, ' ').split(/(?<=\.)\s+/));
}

/** The grammar summary of Appendix A. */
const summary = (): string => {
  const fence = fencesOf(SPEC).find(({ body }) => body.includes('EligianFile     :='));
  if (!fence) throw new Error('LANGUAGE_SPEC.md has no grammar summary');
  return fence.body;
};

/** The text of one rule of the grammar summary, up to the next rule or blank line. */
function ruleOf(name: string): string {
  const lines = summary().split('\n');
  const start = lines.findIndex(line => new RegExp(`^${name}\\s*:=`).test(line));
  if (start < 0) throw new Error(`the grammar summary has no rule ${name}`);
  let end = start + 1;
  while (end < lines.length && /^\s+\S/.test(lines[end])) end++;
  return lines.slice(start, end).join('\n');
}

const ROUTES = '#### Routes';

const ROUTE_CODES = DIAGNOSTIC_CODES.map(({ code }) => code).filter(
  code => code.startsWith('route-') || code === 'navigation-controller-without-routes'
);

describe('Routes', () => {
  it('stands in §6.1, after the interactions', () => {
    const timelines = sectionOf(SPEC, '### 6.1');
    expect(timelines).toContain(`\n${ROUTES}\n`);
    expect(timelines.indexOf(ROUTES)).toBeGreaterThan(timelines.indexOf('#### Interactions'));
  });

  it.each([
    'label key',
    'unlisted',
    'home route',
    '#/',
    'smoke --determinism',
    '__route__',
    'history entry',
    'play state',
    'console warning',
    'Back',
    'navigate to route "<name>" play',
  ])('names %s', term => {
    expect(sectionOf(SPEC, ROUTES)).toContain(term);
  });

  it('there are eleven route codes', () => {
    expect(ROUTE_CODES).toHaveLength(11);
  });

  it.each(ROUTE_CODES)('documents %s', code => {
    expect(sectionOf(SPEC, ROUTES)).toContain(`\`${code}\``);
  });

  it('one sentence says that Back leaves a chapter stopped', () => {
    const sentences = sentencesOf(sectionOf(SPEC, ROUTES));
    expect(sentences.some(s => s.includes('Back') && s.includes('stopped'))).toBe(true);
  });

  it('one sentence names both the preview and smoke', () => {
    const sentences = sentencesOf(sectionOf(SPEC, ROUTES));
    expect(sentences.some(s => s.includes('preview') && s.includes('smoke'))).toBe(true);
  });

  it.each(['Wrong:', 'Right:'])('one line starts with %s, before an eligian block', lead => {
    const section = sectionOf(SPEC, ROUTES);
    expect(section.split('\n').filter(line => line.startsWith(lead))).toHaveLength(1);
    const introduced = fencesOf(section).filter(fence => fence.before.startsWith(lead));
    expect(introduced.map(fence => fence.lang)).toEqual(['eligian']);
  });

  it('the verb table of "Interactions" has navigate to route', () => {
    const rows = sectionOf(SPEC, '#### Interactions')
      .split('\n')
      .filter(line => line.startsWith('|'));
    expect(rows.some(row => row.includes('navigate to route'))).toBe(true);
  });
});

describe('the rest', () => {
  const KEYWORDS = ['route', 'to', 'label', 'key', 'unlisted'];

  it.each(KEYWORDS)('§2.4 lists %s and marks it contextual', keyword => {
    const section = sectionOf(SPEC, '### 2.4');
    expect(fencesOf(section)[0].body.split(/\s+/)).toContain(keyword);
    const bullets = section.split('\n').filter(line => line.startsWith('- **'));
    expect(
      bullets.some(line => line.includes(`\`${keyword}\``) && line.includes('contextual'))
    ).toBe(true);
    expect(paragraphOf(section, '**Reserved keywords**')).not.toContain(`\`${keyword}\``);
  });

  it('the grammar summary has the route declaration', () => {
    expect(ruleOf('Timeline')).toContain('RouteDeclaration');
    const route = ruleOf('RouteDeclaration');
    for (const keyword of ["'route'", "'at'", "'label'", "'key'", "'unlisted'"]) {
      expect(route).toContain(keyword);
    }
  });

  it('the grammar summary has the interactions with every verb', () => {
    const rule = ruleOf('InteractionStatement');
    for (const word of [
      'navigate',
      'to',
      'route',
      'play',
      'pause',
      'toggle',
      'stop',
      'seek',
      'run',
    ]) {
      expect(rule).toContain(`'${word}'`);
    }
    expect(ruleOf('Operations')).toContain('InteractionStatement');
  });

  it('§11.2 describes routes in the output', () => {
    expect(sectionOf(SPEC, '### 11.2')).toContain('`routes`');
  });

  it('the NavigationController row of §8.1.1 links to Routes', () => {
    const row = lineStarting(sectionOf(SPEC, '### 8.1.1'), '| `NavigationController`');
    expect(row).toContain('(#routes)');
  });

  it('the header, Recent Changes and Appendix C agree on the version; 1.11.0 is in the history', () => {
    const version = /^\*\*Version\*\*: (\S+)$/m.exec(SPEC)?.[1];
    expect(SPEC).toContain(`**Recent Changes** (v${version}):`);
    const rows = sectionOf(SPEC, '## Appendix C')
      .split('\n')
      .filter(line => line.startsWith('|'));
    // The header row and the separator come first
    expect(rows[2].startsWith(`| ${version} |`)).toBe(true);
    expect(rows.some(row => row.startsWith('| 1.11.0 |'))).toBe(true);
  });
});
