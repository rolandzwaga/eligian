/**
 * Spec 061 Phase 4 (FR-014, FR-015, FR-018; SC-007, SC-024): tree version 3 adds I6. The tree is
 * the real one (`brief-tool-tree-version.spec.ts` mocks it): a brief of version 2, and the
 * version-2 section of an added view, through `eligian_brief`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BRIEF_FILE, parseBrief, writeBrief } from '../mcp/brief/brief-file.js';
import { approve, type BriefState, confirm, evaluate, type Facts } from '../mcp/brief/engine.js';
import { makeFacts } from '../mcp/brief/facts.js';
import { RECORD_FILE, writeRecordText } from '../mcp/brief/known-programs.js';
import { additionHeading, scopedTree } from '../mcp/brief/scoped.js';
import { ensureKey, makeSigner } from '../mcp/brief/signature.js';
import { TREE } from '../mcp/brief/tree.js';
import { tempProject } from './brief-helpers.js';
import { loadPersona, runPersona, type Step } from './brief-persona-driver.js';
import { type InMemoryServer, startInMemoryServer } from './mcp-test-client.js';

const FIXTURES = path.join(import.meta.dirname, '__fixtures__', 'mcp');
const DOCS = path.join(FIXTURES, 'docs-mini');
const PROGRAM = path.join(FIXTURES, 'brief', 'gate', 'program');

describe('eligian_brief on a version-2 brief', () => {
  let root: string;
  let server: InMemoryServer;
  let file: string;

  beforeEach(async () => {
    root = tempProject();
    file = path.join(root, 'BRIEF.md');
    server = await startInMemoryServer({ cwd: root, docsRoot: DOCS });
  });

  afterEach(async () => {
    await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const brief = async (args: Record<string, unknown>): Promise<Step> => {
    const { payload, isError } = await server.callTool('eligian_brief', args);
    expect(isError, JSON.stringify(payload)).toBe(false);
    return payload as Step;
  };

  /** The complete two-view brief of the vague persona, as a version-2 server left it: no I6. */
  const versionTwoBrief = async (): Promise<string> => {
    const persona = loadPersona('vague');
    await runPersona(
      persona,
      answers => brief({ action: 'answer', answers }),
      () => brief({ action: 'status', idea: persona.idea })
    );
    const complete = fs.readFileSync(file, 'utf8');
    const text = complete
      .replace(/^### I6: [\s\S]*?(?=^##)/m, '')
      .replace(/^- tree: 5$/m, '- tree: 2');
    expect(complete).toContain('### I6: ');
    expect(text).not.toContain('### I6: ');
    expect(text).toMatch(/^- tree: 2$/m);
    return text;
  };

  it('an unconfirmed version-2 brief is asked I6 and records the current version', async () => {
    const text = await versionTwoBrief();
    fs.writeFileSync(file, text);

    // A call that writes nothing leaves the file as it is.
    const status = await brief({ action: 'status' });
    expect(status.state).toBe('open');
    expect(status.round.map(item => item.id)).toEqual(['I6']);
    expect(fs.readFileSync(file, 'utf8')).toBe(text);

    const answered = await brief({ action: 'answer', answers: [{ id: 'I6', value: true }] });
    expect(answered.rejected).toEqual([]);
    // W1 depends on every other question, so only its review is left.
    expect(answered.round.map(item => item.id)).toEqual(['W1']);
    const written = fs.readFileSync(file, 'utf8');
    expect(written).toMatch(/^- tree: 5$/m);
    expect(written).toMatch(/^### I6: [^\n]*\n\n- by: user\n- round: \d+\n\nyes$/m);
  });
});

describe('view additions', () => {
  const OUTRO = { addition: 'view', name: 'Outro' } as const;
  const HEADING = additionHeading(OUTRO);

  /** The answers of the Outro view, by template id. */
  const VALUES: Readonly<Record<string, unknown>> = {
    S4: 'none',
    S5: { end: 'stay' },
    S6: { provider: 'raf', source: '-' },
    V1: 'Thanks for watching.',
    V2: 'Thank you',
    V3: 'none',
    V4: 'The thanks fades in and stays.',
    V5: { duration: 'none', pacing: 'none', 'cues-from': '-' },
    V6: 'none',
    I4: 'restart',
    I6: false,
    D5: { layout: 'title' },
  };

  let root: string;
  let stateDir: string;
  let server: InMemoryServer;
  let file: string;

  /** The gate's fixture program (`main.eligian`, view `hours`), known to the record as it is. */
  beforeEach(async () => {
    stateDir = tempProject();
    root = tempProject({
      [RECORD_FILE]: writeRecordText([
        {
          path: 'main.eligian',
          timelines: ['hours'],
          languages: [],
          extensions: false,
          via: 'first-run',
        },
      ]),
    });
    fs.cpSync(PROGRAM, root, { recursive: true });
    file = path.join(root, BRIEF_FILE);
    server = await startInMemoryServer({ cwd: root, docsRoot: DOCS, brief: { stateDir } });
  });

  afterEach(async () => {
    await server.close();
    for (const dir of [root, stateDir]) fs.rmSync(dir, { recursive: true, force: true });
  });

  const brief = async (args: Record<string, unknown>): Promise<any> => {
    const { payload, isError } = await server.callTool('eligian_brief', args);
    expect(isError, JSON.stringify(payload)).toBe(false);
    return payload;
  };

  const roundIds = (reply: { readonly round: readonly { readonly id: string }[] }): string[] =>
    reply.round.map(item => item.id);

  /** The complete Outro section of the interview, as a version-2 server left it: no I6. */
  const versionTwoSection = async (): Promise<void> => {
    let reply = await brief({ action: 'status', scope: OUTRO });
    for (let round = 0; round < 10 && reply.state === 'open'; round++) {
      const answers = roundIds(reply).map(id => ({ id, value: VALUES[id.split(':')[0]] }));
      reply = await brief({ action: 'answer', scope: OUTRO, answers });
      expect(reply.rejected).toEqual([]);
    }
    expect(reply.state).toBe('complete');
    const complete = fs.readFileSync(file, 'utf8');
    const text = complete
      .replace(/^### I6: [\s\S]*?(?=^##)/m, '')
      .replace(/^- tree: 5$/m, '- tree: 2');
    expect(complete).toContain('### I6: ');
    expect(text).not.toContain('### I6: ');
    expect(text).toMatch(/^- tree: 2$/m);
    fs.writeFileSync(file, text);
  };

  /** The section signed up to `state`, as a version-2 server with this server's key signed it. */
  const signSection = async (state: 'confirmed' | 'approved'): Promise<void> => {
    const signer = makeSigner(await ensureKey(stateDir));
    const parsed = parseBrief(fs.readFileSync(file, 'utf8'));
    const [addition, ...others] = parsed.brief.additions ?? [];
    expect(others).toEqual([]);
    expect(addition.heading).toBe(HEADING);
    const facts: Facts = { ...makeFacts(root, root), signer, section: HEADING, views: ['Outro'] };
    const versionTwo = scopedTree(OUTRO, { get: () => undefined, timelines: ['hours'] }).filter(
      q => q.since <= 2
    );
    let section: BriefState = {
      treeVersion: parsed.brief.treeVersion,
      answers: addition.answers,
      additions: [],
    };
    const evaluation = evaluate(versionTwo, section, facts);
    expect(evaluation.state).toBe('complete');
    const now = new Date();
    section = confirm(section, 'elicitation', undefined, now, evaluation, signer, HEADING);
    if (state === 'approved') {
      section = approve(section, 'elicitation', undefined, now, evaluation, signer, HEADING);
    }
    expect(evaluate(versionTwo, section, facts).state).toBe(state);
    const signed = {
      ...addition,
      ...(section.confirmation === undefined ? {} : { confirmation: section.confirmation }),
      ...(section.approval === undefined ? {} : { approval: section.approval }),
    };
    const text = writeBrief(
      TREE,
      { ...parsed, brief: { ...parsed.brief, additions: [signed] } },
      {
        state: 'open',
        additionStates: new Map([[HEADING, state]]),
        serverEligian: '0.0.0-test',
        eligianInstalled: undefined,
        packageManager: undefined,
        textDirection: undefined,
        assets: [],
      }
    );
    expect(text).toMatch(/^- tree: 2$/m);
    fs.writeFileSync(file, text);
  };

  const appendOutro = (): void =>
    fs.appendFileSync(
      path.join(root, 'main.eligian'),
      [
        '',
        'timeline "Outro" in "#stage" using raf {',
        '  at 0s..2s [',
        '    selectElement("#stage")',
        '  ] [',
        '    selectElement("#stage")',
        '  ]',
        '}',
        '',
      ].join('\n')
    );

  const check = () => server.callTool('eligian_check', { paths: ['main.eligian'] });

  /** The tool and the gate both read the section as open, with I6 alone in its round. */
  const expectAsksI6 = async (): Promise<void> => {
    const status = await brief({ action: 'status', scope: OUTRO });
    expect(status.state).toBe('open');
    expect(roundIds(status)).toEqual(['I6']);
    const { payload, isError } = await check();
    expect(isError).toBe(true);
    expect(payload.error.gate.code).toBe('addition-not-briefed');
    expect(payload.error.gate.scope).toEqual(OUTRO);
    expect(roundIds(payload.error.gate)).toEqual(['I6']);
  };

  /** The tool and the gate both read the section as approved. */
  const expectApproved = async (): Promise<void> => {
    const status = await brief({ action: 'status', scope: OUTRO });
    expect(status.state).toBe('approved');
    expect(status.round).toEqual([]);
    const { payload, isError } = await check();
    expect(isError, JSON.stringify(payload)).toBe(false);
  };

  it('an unconfirmed section is asked I6', async () => {
    await versionTwoSection();
    appendOutro();
    await expectAsksI6();
  });

  it('a section that is confirmed and not approved is asked I6 again', async () => {
    await versionTwoSection();
    await signSection('confirmed');
    appendOutro();
    await expectAsksI6();
    const answers = [{ id: 'I6', value: true }];
    const answered = await brief({ action: 'answer', scope: OUTRO, answers });
    expect(answered.rejected).toEqual([]);
    // The old confirmation does not cover the new answer.
    expect(answered.state).toBe('complete');
  });

  it('an approved section stays approved, and the program with the view runs', async () => {
    await versionTwoSection();
    await signSection('approved');
    appendOutro();
    await expectApproved();
  });

  it('an approved section of an adopted presentation stays approved after an answer to the main brief records the current version', async () => {
    expect((await brief({ action: 'status', scope: 'adopt' })).refused).toBeUndefined();
    await versionTwoSection();
    await signSection('approved');
    appendOutro();
    await expectApproved();
    expect(fs.readFileSync(file, 'utf8')).toMatch(/^- tree: 2$/m);

    const answers = [{ id: 'C1', value: 'self-paced' }];
    expect((await brief({ action: 'answer', answers })).rejected).toEqual([]);
    const written = fs.readFileSync(file, 'utf8');
    expect(written).toMatch(/^- tree: 5$/m);
    expect(written.slice(written.indexOf(`## ${HEADING}`))).toMatch(/^- state: approved$/m);
    await expectApproved();
  });
});
