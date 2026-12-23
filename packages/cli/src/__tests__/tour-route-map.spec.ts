/**
 * Spec 061 phase 4 (FR-020 to FR-023, SC-011, SC-012): the routes of the tour. The table below
 * says which route, hub card and digit key belong to each timeline; the compiled config of
 * examples/eligian-tour and its layout.html are compared with it. The hub's cards are the menu of
 * one `NavigationController`, every way back navigates to the route `hub`, and *Engine Reach* has
 * a beat that shows a deep link to *Logic*.
 *
 * The cases "in the engine" spawn the built CLI (`bin/cli.js` imports `dist/cli.mjs`;
 * `requireFreshBundle()` first, so a stale bundle fails instead of testing old code).
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { type ActionBody, type WalkEvent, walkOperations } from '@eligian/language/mcp';
import type { IEngineConfiguration } from 'eligius';
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileFile } from '../compile-file.js';
import { requireFreshBundle } from './fresh-bundle.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..', '..');
const CLI = path.resolve(import.meta.dirname, '..', '..', 'bin', 'cli.js');
const TOUR = path.join(REPO_ROOT, 'examples', 'eligian-tour');
const MAIN = path.join(TOUR, 'tour.eligian');

const HUB = { route: 'hub', timeline: 'Hub' };

/** The chapters in menu order; `back` is the chapter's "back to hub" button. */
const CHAPTERS = [
  {
    route: 'timeline-and-time',
    timeline: 'Timeline & Time',
    card: 'card-ch1',
    digit: '1',
    back: '#c1-to-hub',
  },
  { route: 'actions', timeline: 'Actions', card: 'card-ch2', digit: '2', back: '#c2-to-hub' },
  { route: 'logic', timeline: 'Logic', card: 'card-ch3', digit: '3', back: '#c3-to-hub' },
  {
    route: 'power-tools',
    timeline: 'Timeline Power Tools',
    card: 'card-ch4',
    digit: '4',
    back: '#c4-to-hub',
  },
  {
    route: 'files-and-imports',
    timeline: 'Files & Imports',
    card: 'card-chf',
    digit: '5',
    back: '#cf-to-hub',
  },
  {
    route: 'engine-reach',
    timeline: 'Engine Reach',
    card: 'card-ch5',
    digit: '6',
    back: '#c5-to-hub',
  },
  { route: 'the-editor', timeline: 'The Editor', card: 'card-ch6', digit: '7', back: '#c6-to-hub' },
  {
    route: 'the-command-line',
    timeline: 'The Command Line',
    card: 'card-chc',
    digit: '8',
    back: '#cc-to-hub',
  },
] as const;

/** Source lines of the hub and of the ways back before they navigated to routes. */
const OLD_HUB_CODE = ['on click "#card-', 'on key "Escape" navigate "Hub"'];

const read = (file: string): string =>
  fs.readFileSync(path.join(TOUR, file), 'utf8').replace(/\r\n/g, '\n');

type ControllerAdded = Extract<WalkEvent, { kind: 'controller-added' }>;
type ControllerRemoved = Extract<WalkEvent, { kind: 'controller-removed' }>;

describe('the routes of the tour (spec 061 phase 4)', () => {
  let config: IEngineConfiguration;
  let document: Document;

  beforeAll(async () => {
    config = (await compileFile(MAIN)).config;
    document = new JSDOM(read('layout.html')).window.document;
  }, 60_000);

  /** The controllers a timeline's `on enter` attaches and its `on leave` removes. */
  function lifecycle(timeline: string): {
    added: ControllerAdded[];
    removed: ControllerRemoved[];
  } {
    const action = config.timelines
      .find(candidate => candidate.uri === timeline)
      ?.timelineActions.find(candidate => candidate.name === 'timeline-lifecycle');
    if (!action) throw new Error(`no lifecycle action in the timeline '${timeline}'`);
    const actions = new Map<string, ActionBody>(config.actions.map(entry => [entry.name, entry]));
    const enter = walkOperations(action.startOperations, actions);
    const leave = walkOperations(action.endOperations, actions);
    expect([...enter.unresolved, ...leave.unresolved]).toEqual([]);
    return {
      added: enter.events.flatMap(event => (event.kind === 'controller-added' ? [event] : [])),
      removed: leave.events.flatMap(event => (event.kind === 'controller-removed' ? [event] : [])),
    };
  }

  /** The `actions` of every `on key "<keys>"` listener among `added`. */
  const keyActions = (added: readonly ControllerAdded[], keys: string): unknown[] =>
    added
      .filter(event => event.controller === 'KeyboardController' && event.data.keys === keys)
      .map(event => event.data.actions);

  it('nine routes at 0s, the hub first and unlisted', () => {
    const routes = (config.routes ?? []).map(({ name, timelineUri, position, menu }) => ({
      name,
      timelineUri,
      position,
      menu,
    }));
    expect(routes).toEqual([
      { name: HUB.route, timelineUri: HUB.timeline, position: 0, menu: false },
      ...CHAPTERS.map(({ route, timeline }) => ({
        name: route,
        timelineUri: timeline,
        position: 0,
        menu: undefined,
      })),
    ]);
  });

  it('the cards are the menu', () => {
    const cards = [...document.querySelectorAll<HTMLElement>('#hub-cards .card')];
    expect(cards.map(card => ({ card: card.id, route: card.dataset.route }))).toEqual(
      CHAPTERS.map(({ card, route }) => ({ card, route }))
    );

    const { added, removed } = lifecycle(HUB.timeline);
    const menus = added.filter(event => event.controller === 'NavigationController');
    expect(menus.map(({ selector, data }) => ({ selector, play: data.play }))).toEqual([
      { selector: '#hub-cards', play: true },
    ]);
    expect(
      removed
        .filter(event => event.controller === 'NavigationController')
        .map(event => event.selector)
    ).toEqual(['#hub-cards']);
    // The only clicks of the hub's own are its language buttons
    expect(
      added
        .filter(event => event.controller === 'DOMEventListenerController')
        .map(event => event.selector)
    ).toEqual(['#lang-en', '#lang-fr', '#lang-de', '#lang-nl']);
  });

  it('each digit key starts its chapter', () => {
    const { added } = lifecycle(HUB.timeline);
    const keys = added.filter(event => event.controller === 'KeyboardController');
    expect(keys.map(event => event.data.keys)).toEqual(CHAPTERS.map(({ digit }) => digit));

    const started = keys.map(event => ({
      digit: event.data.keys,
      operations: (event.data.actions as readonly string[]).flatMap(name =>
        (config.actions.find(action => action.name === name)?.startOperations ?? []).map(
          ({ systemName, operationData }) => ({ systemName, operationData })
        )
      ),
    }));
    expect(started).toEqual(
      CHAPTERS.map(({ digit, route }) => ({
        digit,
        operations: [
          { systemName: 'navigateToRoute', operationData: { routeName: route, play: true } },
        ],
      }))
    );
  });

  it.each(CHAPTERS)('the back button and Escape run __route__hub: $timeline', chapter => {
    const { added } = lifecycle(chapter.timeline);
    const clicks = added.filter(
      event => event.controller === 'DOMEventListenerController' && event.selector === chapter.back
    );
    expect(clicks.map(event => event.data)).toEqual([
      { eventName: 'click', actions: ['__route__hub'] },
    ]);
    expect(keyActions(added, 'Escape')).toEqual([['__route__hub']]);
  });

  it('the deep link beat of Engine Reach', () => {
    const links = [...document.querySelectorAll('#ch5 .effect-pane a[href="#/logic"]')];
    expect(links.map(link => link.closest('.fx')?.id)).toEqual(['c5-fx-deeplink']);
    const code = [...document.querySelectorAll('#ch5 .code-pane > *')].filter(block =>
      block.textContent?.includes('route "logic" at 0s')
    );
    expect(code.map(block => block.id)).toContain('c5-code-deeplink');

    // The reveals of the chapter: `at <label>.start.. revealBlock("#id")` or `demo("#id")`
    const reveals = [
      ...read('tour.eligian').matchAll(
        /^\s*at (\w+)\.start\.\. (?:revealBlock|demo)\("#(c5-[\w-]+)"\)/gm
      ),
    ].map(([, label, id]) => ({ label, id }));
    const labelsOf = (id: string): string[] =>
      reveals.filter(reveal => reveal.id === id).map(reveal => reveal.label);
    const [recap] = labelsOf('c5-code-recap');
    const beats = [...new Set(reveals.map(reveal => reveal.label))];
    const beforeRecap = beats[beats.indexOf(recap) - 1];
    expect(beforeRecap, 'the beat before the recap').toBeDefined();
    expect(labelsOf('c5-code-deeplink')).toEqual([beforeRecap]);
    expect(labelsOf('c5-fx-deeplink')).toEqual([beforeRecap]);
  });

  it('no snippet quotes the old hub code', () => {
    // The snippets are split into <span>s, so the text is compared, not the markup
    const lines = (document.body.textContent ?? '').split('\n');
    for (const old of OLD_HUB_CODE) {
      expect(
        lines.filter(line => line.includes(old)),
        old
      ).toEqual([]);
    }
  });

  it('no document of the tour quotes the old hub code', () => {
    const documents = [
      '../README.md',
      'ELIGIUS_EXECUTION_MODEL.md',
      ...fs
        .readdirSync(path.join(TOUR, 'storyboards'))
        .filter(name => name.endsWith('.md'))
        .map(name => `storyboards/${name}`),
    ];
    expect(documents).toHaveLength(2 + CHAPTERS.length);
    const quotes = documents.flatMap(file =>
      read(file)
        .split('\n')
        .filter(line => OLD_HUB_CODE.some(old => line.includes(old)))
        .map(line => `${file}: ${line.trim()}`)
    );
    expect(quotes).toEqual([]);
  });

  describe('in the engine', () => {
    let tmp: string;

    beforeAll(() => {
      requireFreshBundle();
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-tour-routes-'));
    });
    afterAll(() => {
      if (tmp !== undefined) fs.rmSync(tmp, { recursive: true, force: true });
    });

    /** Plays the scenario on the tour with the real entry: its exit status and problems. */
    function smoke(name: string, scenario: { steps: object[]; assertions: object[] }) {
      const file = path.join(tmp, `${name}.scenario.json`);
      fs.writeFileSync(file, JSON.stringify(scenario));
      const result = spawnSync(
        process.execPath,
        [CLI, 'smoke', MAIN, '--scenario', file, '--format', 'json'],
        { cwd: REPO_ROOT, encoding: 'utf8' }
      );
      const output = `${result.stderr}\n${result.stdout}`;
      expect(result.stdout, output).toMatch(/^\s*\[/);
      const files = JSON.parse(result.stdout) as {
        readonly problems: readonly { readonly message: string }[];
      }[];
      expect(files).toHaveLength(1);
      return {
        status: result.status,
        problems: files[0].problems.map(problem => problem.message),
        output,
      };
    }

    it('the key 1 plays the first chapter from the ended hub', () => {
      // The first wait lets the zero-length hub end, so the key comes from a stopped presentation
      const { status, problems, output } = smoke('key-plays', {
        steps: [
          { wait: 300 },
          { snapshot: 'hub' },
          { key: '1' },
          { wait: 500 },
          { snapshot: 'chapter' },
        ],
        assertions: [
          { after: 'hub', timeline: 'Hub', position: 0 },
          { after: 'chapter', timeline: 'Timeline & Time', position: { greaterThan: 'hub' } },
        ],
      });
      expect(problems).toEqual([]);
      expect(status, output).toBe(0);
    }, 180_000);

    it('a card, Escape, another card', () => {
      const { status, problems, output } = smoke('card-escape-card', {
        steps: [
          { wait: 300 },
          { click: '#card-ch1' },
          { wait: 300 },
          { snapshot: 'first' },
          { key: 'Escape' },
          { wait: 300 },
          { snapshot: 'hub' },
          { click: '#card-ch3' },
          { wait: 300 },
          { snapshot: 'second' },
        ],
        assertions: [
          { after: 'first', timeline: 'Timeline & Time' },
          { after: 'hub', timeline: 'Hub' },
          { after: 'second', timeline: 'Logic' },
        ],
      });
      expect(problems).toEqual([]);
      expect(status, output).toBe(0);
    }, 180_000);
  });
});
