/**
 * Runtime Bundler Tests
 *
 * Tests for the runtime-bundler module that bundles Eligius runtime
 * with embedded configuration into a browser-compatible JavaScript file.
 *
 * Uses OS temp directory for test isolation per Vitest best practices:
 * @see https://sdorra.dev/posts/2024-02-12-vitest-tmpdir
 */

import * as fsSync from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, it, test } from 'vitest';
import {
  bundleRuntime,
  extractUsedOperations,
  extractUsedSystemEntries,
  generateEntryPoint,
} from '../../bundler/runtime-bundler.js';
import type { RuntimeBundleConfig } from '../../bundler/types.js';
import { buildConfig } from './config-fixtures.js';
import {
  ENTRY_POINT_GOLDEN_CONFIG,
  ENTRY_POINT_GOLDEN_HOST,
  ENTRY_POINT_GOLDEN_OPERATIONS,
} from './entry-point-golden-inputs.js';

/**
 * ES Module equivalent of __dirname
 * Uses fileURLToPath(import.meta.url) pattern for ES modules
 * @see https://nodejs.org/api/esm.html#importmetaurl
 */
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Creates a unique temporary directory for test isolation
 */
async function createTempDir(): Promise<string> {
  const ostmpdir = os.tmpdir();
  const tmpdir = path.join(ostmpdir, 'eligian-runtime-bundler-test-');
  return await fs.mkdtemp(tmpdir);
}

/**
 * Find node_modules paths for esbuild to resolve 'eligius' and 'jquery'
 * Walks up from current file to find monorepo's node_modules
 *
 * Uses ES module-compatible path resolution via import.meta.url
 * @see https://nodejs.org/api/esm.html#importmetaurl
 */
function getNodeModulesPaths(): string[] {
  // Start from the test file's directory and walk up to find node_modules
  // __dirname is derived from import.meta.url for ES module compatibility
  let currentDir = path.resolve(__dirname, '..', '..', '..', '..'); // packages/cli
  const paths: string[] = [];

  // Walk up to find node_modules directories
  while (true) {
    const nodeModulesPath = path.join(currentDir, 'node_modules');
    try {
      // Check if directory exists (sync for simplicity in test helper)
      const stat = fsSync.statSync(nodeModulesPath);
      if (stat.isDirectory()) {
        paths.push(nodeModulesPath);
      }
    } catch {
      // Ignore if doesn't exist
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      break; // Reached root
    }
    currentDir = parentDir;
  }

  return paths;
}

/**
 * Minimal Eligius configuration for testing
 */
function createMinimalConfig() {
  return buildConfig({
    containerSelector: '#presentation',
    initActions: [],
    actions: [],
    timelines: [
      {
        uri: 'main',
        timelineActions: [
          {
            startTime: 0,
            endTime: 5000,
            startOperations: [
              {
                systemName: 'selectElement',
                operationData: { selector: '#slide1' },
              },
            ],
          },
        ],
      },
    ],
  });
}

/**
 * Configuration with multiple operations
 */
function createConfigWithOperations() {
  return buildConfig({
    containerSelector: '#app',
    initActions: [
      {
        name: 'setup',
        startOperations: [
          { systemName: 'selectElement', operationData: { selector: '#container' } },
          { systemName: 'addClass', operationData: { className: 'initialized' } },
        ],
      },
    ],
    actions: [
      {
        name: 'fadeIn',
        startOperations: [
          { systemName: 'selectElement', operationData: { selector: '.item' } },
          { systemName: 'animate', operationData: { properties: { opacity: 1 }, duration: 500 } },
        ],
      },
    ],
    timelines: [
      {
        uri: 'main',
        timelineActions: [
          {
            startTime: 0,
            endTime: 3000,
            startOperations: [
              { systemName: 'requestAction', operationData: { name: 'fadeIn' } },
              { systemName: 'startAction', operationData: { name: 'fadeIn' } },
            ],
          },
        ],
      },
    ],
  });
}

/**
 * A media timeline as Eligian compiles it (`using video from "..."`): the
 * mediaplayer type with a VideoPositionSource, the timeline's own selector and
 * sources.
 */
function createMediaConfig() {
  return buildConfig({
    containerSelector: '#app',
    timelineProviderSettings: {
      mediaplayer: { positionSource: { systemName: 'VideoPositionSource', selector: '' } },
    },
    initActions: [],
    actions: [],
    timelines: [
      {
        id: 'media-timeline',
        uri: 'intro.mp4',
        type: 'mediaplayer',
        duration: 0,
        loop: false,
        selector: '#stage',
        positionSource: {
          selector: '#stage',
          sources: [{ src: 'intro.mp4', type: 'video/mp4' }],
        },
        timelineActions: [],
      },
    ],
  });
}

/**
 * Configuration exercising non-operation system entries: a raf position source
 * (from timelineProviderSettings) and a controller (via getControllerInstance).
 */
function createConfigWithSystemEntries() {
  return buildConfig({
    containerSelector: '#app',
    timelineProviderSettings: {
      animation: { positionSource: { systemName: 'RafPositionSource' } },
    },
    initActions: [],
    actions: [
      {
        name: 'wireButton',
        startOperations: [
          { systemName: 'selectElement', operationData: { selector: '#btn' } },
          {
            systemName: 'getControllerInstance',
            operationData: { systemName: 'DOMEventListenerController' },
          },
          {
            systemName: 'addControllerToElement',
            operationData: { eventName: 'click', actions: ['x'] },
          },
        ],
      },
    ],
    timelines: [{ uri: 'main', timelineActions: [] }],
  });
}

describe('Runtime Bundler (Feature 040, Phase 3)', () => {
  let tmpdir: string;

  // Create fresh temp directory before each test
  beforeEach(async () => {
    tmpdir = await createTempDir();
  });

  // Clean up temp directory after each test
  afterEach(async () => {
    try {
      await fs.rm(tmpdir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  describe('extractUsedOperations', () => {
    test('should extract operations from initActions', () => {
      const config = createConfigWithOperations();
      const operations = extractUsedOperations(config);

      expect(operations).toContain('selectElement');
      expect(operations).toContain('addClass');
    });

    test('should extract operations from actions', () => {
      const config = createConfigWithOperations();
      const operations = extractUsedOperations(config);

      expect(operations).toContain('animate');
    });

    test('should extract operations from timeline eventActions', () => {
      const config = createMinimalConfig();
      const operations = extractUsedOperations(config);

      expect(operations).toContain('selectElement');
    });

    test('should deduplicate operations', () => {
      const config = createConfigWithOperations();
      const operations = extractUsedOperations(config);

      // selectElement appears multiple times in config but should be unique
      const selectElementCount = operations.filter(op => op === 'selectElement').length;
      expect(selectElementCount).toBe(1);
    });

    test('should return empty array for empty config', () => {
      const config = buildConfig({
        containerSelector: '#app',
        initActions: [],
        actions: [],
        timelines: [],
      });
      const operations = extractUsedOperations(config);

      expect(operations).toEqual([]);
    });
  });

  describe('extractUsedSystemEntries', () => {
    test('should collect the timeline position source as a provider', () => {
      const config = createConfigWithSystemEntries();
      const entries = extractUsedSystemEntries(config);

      expect(entries.providers).toEqual(['RafPositionSource']);
    });

    test('should collect controllers referenced via getControllerInstance', () => {
      const config = createConfigWithSystemEntries();
      const entries = extractUsedSystemEntries(config);

      expect(entries.controllers).toEqual(['DOMEventListenerController']);
    });

    test("a timeline's own positionSource / containerProvider and the settings' container and playlist are providers", () => {
      const config = buildConfig({
        containerSelector: '#app',
        timelineProviderSettings: {
          animation: {
            positionSource: { systemName: 'RafPositionSource' },
            container: { systemName: 'DomContainerProvider' },
            playlist: { systemName: 'SimplePlaylist' },
          },
        },
        initActions: [],
        actions: [],
        timelines: [
          {
            id: 't1',
            uri: 'story',
            type: 'animation',
            duration: 10,
            loop: false,
            selector: '#stage',
            positionSource: { systemName: 'ScrollPositionSource', selector: '#scroller' },
            containerProvider: { systemName: 'MyContainer' },
            timelineActions: [],
          },
        ],
      });

      expect(extractUsedSystemEntries(config)).toEqual({
        providers: [
          'RafPositionSource',
          'DomContainerProvider',
          'SimplePlaylist',
          'ScrollPositionSource',
          'MyContainer',
        ],
        controllers: [],
      });
    });

    test('should return no entries when there are no providers or controllers', () => {
      const config = createMinimalConfig();
      const entries = extractUsedSystemEntries(config);

      expect(entries).toEqual({ providers: [], controllers: [] });
    });
  });

  describe('generateEntryPoint', () => {
    test('should generate valid JavaScript entry point', () => {
      const config = createMinimalConfig();
      const operations = ['selectElement'];

      const entryPoint = generateEntryPoint(config, operations);

      expect(entryPoint).toContain('import');
      expect(entryPoint).toContain('eligius');
      expect(entryPoint).toContain('selectElement');
      expect(entryPoint).toContain('CONFIG');
      expect(entryPoint).toContain('#presentation');
    });

    test('should start playback (init + start), not init alone', () => {
      // A standalone bundle must start the engine or it renders blank.
      const config = createMinimalConfig();
      const entryPoint = generateEntryPoint(config, ['selectElement']);

      expect(entryPoint).toContain('engine.start()');
    });

    test('connects a program with messages, except when a video or a check is made of it', () => {
      const config = {
        ...createMinimalConfig(),
        messages: { channel: 'night', declarations: [{ name: 'reset' }] },
      };
      expect(generateEntryPoint(config, [])).not.toContain('messages: false');
      const alone = (of: Parameters<typeof generateEntryPoint>[0]) =>
        generateEntryPoint(of, [], undefined, undefined, false);
      expect(alone(config)).toContain("{ motion: 'system', messages: false }");
      expect(alone(createMinimalConfig())).not.toContain('messages');
    });

    test('should import and register position sources and controllers', () => {
      const config = createConfigWithSystemEntries();
      const entryPoint = generateEntryPoint(config, ['selectElement']);

      // imported from eligius/runtime...
      expect(entryPoint).toContain("import { RafPositionSource } from 'eligius/runtime';");
      expect(entryPoint).toContain("import { DOMEventListenerController } from 'eligius/runtime';");
      // ...and registered with createImporter, each in its own map
      expect(entryPoint).toContain('providers: { RafPositionSource },');
      expect(entryPoint).toContain('controllers: { DOMEventListenerController },');
    });

    test('a media timeline imports its VideoPositionSource, and no player library', () => {
      const entryPoint = generateEntryPoint(createMediaConfig(), ['selectElement']);

      expect(entryPoint).toContain("import { VideoPositionSource } from 'eligius/runtime';");
      expect(entryPoint).toContain('providers: { VideoPositionSource },');
      expect(entryPoint).not.toContain('video.js');
      expect(entryPoint).not.toContain('TimelineProvider');
    });

    test('registers the operations with createImporter from eligius/runtime', () => {
      const config = createMinimalConfig();
      const operations = ['selectElement', 'addClass'];

      const entryPoint = generateEntryPoint(config, operations);

      expect(entryPoint).toContain(
        "import { createImporter, EngineFactory } from 'eligius/runtime';"
      );
      expect(entryPoint).toContain("import { selectElement, addClass } from 'eligius/runtime';");
      expect(entryPoint).toContain('operations: { selectElement, addClass },');
      // Nothing from the main entry: it keeps every operation and controller alive
      expect(entryPoint).not.toMatch(/from 'eligius';/);
      // createImporter supplies the engine (engines defaults to { EligiusEngine })
      expect(entryPoint).not.toMatch(/import \{[^}]*EligiusEngine/);
    });

    test('should include DOMContentLoaded auto-init', () => {
      const config = createMinimalConfig();
      const operations = ['selectElement'];

      const entryPoint = generateEntryPoint(config, operations);

      expect(entryPoint).toContain('DOMContentLoaded');
      expect(entryPoint).toContain('init');
    });

    test('should export EligiusBundled to window', () => {
      const config = createMinimalConfig();
      const operations: string[] = [];

      const entryPoint = generateEntryPoint(config, operations);

      expect(entryPoint).toContain('window.EligiusBundled');
    });
  });

  describe('renderers (spec 060 phase 3)', () => {
    const trimmed = (entry: string) => entry.split('\n').map(l => l.trim());

    it('every declared renderer in createImporter', () => {
      const lines = trimmed(
        generateEntryPoint(ENTRY_POINT_GOLDEN_CONFIG, ENTRY_POINT_GOLDEN_OPERATIONS, {
          ...ENTRY_POINT_GOLDEN_HOST,
          renderers: ['Globe', 'Moon'],
          choreographies: [],
          setup: false,
        })
      );

      expect(lines).toContain('renderers: {');
      expect(lines).toContain('"Globe": host.renderers?.["Globe"],');
      expect(lines).toContain('"Moon": host.renderers?.["Moon"],');
      const functionsLine = lines.findIndex(l => l.startsWith('functions:'));
      expect(functionsLine).toBeGreaterThanOrEqual(0);
      expect(lines.indexOf('renderers: {')).toBeGreaterThan(functionsLine);
    });

    it('canvas controllers from eligius/runtime, no LabelController', () => {
      const config = buildConfig({
        containerSelector: '#stage',
        initActions: [
          {
            name: 'init',
            startOperations: [
              { systemName: 'selectElement', operationData: { selector: '#stage' } },
              {
                systemName: 'getControllerInstance',
                operationData: { systemName: 'CanvasController' },
              },
              {
                systemName: 'addControllerToElement',
                operationData: { renderer: 'Globe', target: 'g' },
              },
              {
                systemName: 'getControllerInstance',
                operationData: { systemName: 'PinnedLabelController' },
              },
              {
                systemName: 'addControllerToElement',
                operationData: { target: 'g', anchor: [0, 0, 0] },
              },
            ],
          },
        ],
        actions: [],
        timelines: [],
      });
      const entry = generateEntryPoint(config, [
        'selectElement',
        'getControllerInstance',
        'addControllerToElement',
      ]);
      const lines = entry.split('\n');
      const controllersLine = lines[lines.indexOf('// Controllers') + 1];

      expect(lines).toContain('// Controllers');
      expect(controllersLine).toContain('CanvasController');
      expect(controllersLine).toContain('PinnedLabelController');
      expect(controllersLine.replace('PinnedLabelController', '')).not.toMatch(
        /\bLabelController\b/
      );
    });

    it('no renderers: no key', () => {
      const lines = trimmed(
        generateEntryPoint(ENTRY_POINT_GOLDEN_CONFIG, ENTRY_POINT_GOLDEN_OPERATIONS, {
          ...ENTRY_POINT_GOLDEN_HOST,
          renderers: [],
          choreographies: [],
          setup: false,
        })
      );

      expect(lines.some(l => l.startsWith('renderers:'))).toBe(false);
    });

    it.each([
      ['no-host', undefined],
      ['host-without-renderers', ENTRY_POINT_GOLDEN_HOST],
    ] as const)('entry equals the golden: %s', (name, host) => {
      const golden = fsSync
        .readFileSync(
          path.join(__dirname, '__fixtures__', 'entry-point', `${name}.golden.js`),
          'utf8'
        )
        .replace(/\r\n/g, '\n');

      expect(
        generateEntryPoint(ENTRY_POINT_GOLDEN_CONFIG, ENTRY_POINT_GOLDEN_OPERATIONS, host)
      ).toBe(golden);
    });
  });

  describe('choreographies and setup (Eligius 4.7)', () => {
    const entryLines = (host: Partial<typeof ENTRY_POINT_GOLDEN_HOST>) =>
      generateEntryPoint(ENTRY_POINT_GOLDEN_CONFIG, ENTRY_POINT_GOLDEN_OPERATIONS, {
        ...ENTRY_POINT_GOLDEN_HOST,
        ...host,
      })
        .split('\n')
        .map(l => l.trim());

    it('declared choreographies are registered', () => {
      const lines = entryLines({ choreographies: ['Orbit'] });
      expect(lines).toContain('choreographies: {');
      expect(lines).toContain('"Orbit": host.choreographies?.["Orbit"],');
    });

    it('setup runs after the engine is created and before init', () => {
      const lines = entryLines({ setup: true });
      const created = lines.indexOf('const { engine, eventbus } = factory.createEngine(CONFIG);');
      const setup = lines.indexOf('host.setup({ engine, eventbus });');
      const init = lines.findIndex(l => l.startsWith('return engine.init()'));
      expect(created).toBeGreaterThan(0);
      expect(setup).toBeGreaterThan(created);
      expect(init).toBeGreaterThan(setup);
    });

    it('neither declared: no trace of them', () => {
      const lines = entryLines({});
      expect(lines.some(l => l.includes('choreographies') || l.includes('host.setup'))).toBe(false);
    });
  });

  describe('templates (spec 060 phase 4)', () => {
    const host = { ...ENTRY_POINT_GOLDEN_HOST, renderers: ['Globe'] };

    it('a sorted templates map after the renderers', () => {
      const templates = { 'shader/b.frag': 'void main(){}\n', 'shader/a.vert': 'x"y' };
      const lines = generateEntryPoint(
        ENTRY_POINT_GOLDEN_CONFIG,
        ENTRY_POINT_GOLDEN_OPERATIONS,
        host,
        templates
      ).split('\n');

      const start = lines.findIndex(l => l.trim() === 'templates: {');
      expect(start).toBeGreaterThanOrEqual(0);
      const end = lines.findIndex((l, i) => i > start && l.trim() === '},');
      expect(end).toBeGreaterThan(start);
      const block = lines
        .slice(start, end + 1)
        .join('\n')
        .trim()
        .replace(/^templates: /, '')
        .replace(/,$/, '');
      const parsed = JSON.parse(block) as Record<string, string>;

      expect(parsed).toEqual(templates);
      expect(Object.keys(parsed)).toEqual(['shader/a.vert', 'shader/b.frag']);
      const lastRenderers = lines.reduce((last, l, i) => (l.includes('renderers') ? i : last), -1);
      expect(lastRenderers).toBeGreaterThanOrEqual(0);
      expect(start).toBeGreaterThan(lastRenderers);
      expect(start).toBeLessThan(lines.indexOf('  });'));
    });

    it.each([undefined, {}])('no templates: no key (%s)', templates => {
      const lines = generateEntryPoint(
        ENTRY_POINT_GOLDEN_CONFIG,
        ENTRY_POINT_GOLDEN_OPERATIONS,
        host,
        templates
      ).split('\n');

      expect(lines.some(l => l.trim().startsWith('templates:'))).toBe(false);
    });
  });

  describe('routes (spec 061 phase 3)', () => {
    const ROUTE = { name: 'a', timelineUri: 'main', position: 0 };

    /** A config whose init action creates the controller, as a route menu does. */
    const controllerConfig = (controller: string, route: { translationKey?: string }) => ({
      ...buildConfig({
        containerSelector: '#app',
        initActions: [
          {
            name: 'init',
            startOperations: [
              { systemName: 'selectElement', operationData: { selector: '#menu' } },
              { systemName: 'getControllerInstance', operationData: { systemName: controller } },
              { systemName: 'addControllerToElement', operationData: {} },
            ],
          },
        ],
        actions: [],
        timelines: [{ uri: 'main', timelineActions: [] }],
      }),
      routes: [{ ...ROUTE, ...route }],
    });

    it('turns the URL sync on for a program with routes', () => {
      const entry = generateEntryPoint({ ...createMinimalConfig(), routes: [ROUTE] }, [
        'selectElement',
      ]);

      expect(entry).toContain(
        "new EngineFactory(createBundleImporter(), window, { routeHistory: true, motion: 'system' });"
      );
      expect(entry.split('routeHistory: true')).toHaveLength(2);
    });

    it('remembers the language of a program with a LanguageController', () => {
      const { routes: _, ...config } = controllerConfig('LanguageController', {});

      const entry = generateEntryPoint(config, ['selectElement']);

      expect(entry).toContain(
        "new EngineFactory(createBundleImporter(), window, { motion: 'system', languagePreference: true });"
      );
      expect(entry).toContain('const { engine, eventbus, localeManager } =');
      expect(entry).toContain('document.documentElement.lang = localeManager.locale;');
      expect(entry).toContain("eventbus.on('language-change', showLanguage);");
    });

    it('combines the language with routes', () => {
      const entry = generateEntryPoint(controllerConfig('LanguageController', {}), []);

      expect(entry).toContain("{ routeHistory: true, motion: 'system', languagePreference: true }");
    });

    it('stores no language without a LanguageController', () => {
      const entry = generateEntryPoint(controllerConfig('LabelController', {}), []);

      expect(entry).not.toContain('languagePreference');
      expect(entry).not.toContain('localeManager');
    });

    it('leaves the entry alone for an empty routes array', () => {
      const entry = generateEntryPoint({ ...createMinimalConfig(), routes: [] }, ['selectElement']);

      expect(entry).not.toContain('routeHistory');
      expect(entry.split('\n').map(l => l.trim())).toContain(
        "const factory = new EngineFactory(createBundleImporter(), window, { motion: 'system' });"
      );
    });

    it('keeps navigateToRoute of a __route__ action', () => {
      const config = buildConfig({
        containerSelector: '#app',
        initActions: [],
        actions: [
          {
            name: '__route__a',
            startOperations: [{ systemName: 'navigateToRoute', operationData: { routeName: 'a' } }],
          },
        ],
        timelines: [{ uri: 'main', timelineActions: [] }],
      });

      expect(extractUsedOperations({ ...config, routes: [ROUTE] })).toContain('navigateToRoute');
    });

    it('imports LabelController for a translated route menu', () => {
      const config = controllerConfig('NavigationController', { translationKey: 'menu.a' });

      expect(extractUsedSystemEntries(config).controllers).toContain('LabelController');
      const lines = generateEntryPoint(config, extractUsedOperations(config)).split('\n');
      expect(lines[lines.indexOf('// Controllers') + 1]).toBe(
        "import { NavigationController, LabelController } from 'eligius/runtime';"
      );
    });

    it('no LabelController without NavigationController', () => {
      const config = controllerConfig('DOMEventListenerController', { translationKey: 'menu.a' });

      expect(extractUsedSystemEntries(config).controllers).toEqual(['DOMEventListenerController']);
    });

    it('no LabelController without a translationKey', () => {
      const config = controllerConfig('NavigationController', {});

      expect(extractUsedSystemEntries(config).controllers).toEqual(['NavigationController']);
    });
  });

  // NOTE: bundleRuntime tests require 'eligius' and 'jquery' packages to be installed
  // These packages are available in the monorepo root dependencies
  describe('bundleRuntime (integration - requires eligius package)', () => {
    // Get node_modules paths once for all integration tests
    const nodePaths = getNodeModulesPaths();

    test('should bundle minimal config successfully', async () => {
      const bundleConfig: RuntimeBundleConfig = {
        eligiusConfig: createMinimalConfig(),
        usedOperations: ['selectElement'],
        minify: false,
        sourcemap: false,
        tempDir: tmpdir,
        nodePaths,
      };

      const result = await Effect.runPromise(bundleRuntime(bundleConfig));

      // Should return JavaScript content
      expect(result).toBeDefined();
      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(0);
    });

    test('should produce browser-compatible ESM format', async () => {
      const bundleConfig: RuntimeBundleConfig = {
        eligiusConfig: createMinimalConfig(),
        usedOperations: ['selectElement'],
        minify: false,
        sourcemap: false,
        tempDir: tmpdir,
        nodePaths,
      };

      const result = await Effect.runPromise(bundleRuntime(bundleConfig));

      // ESM format should not have IIFE wrapper, uses modern ES module syntax
      // ESM bundles typically start with comments, imports, or variable declarations
      expect(result).not.toMatch(/^var\s+\w+\s*=\s*\(/); // No IIFE pattern
      // Should contain modern ES features used by esbuild ESM output
      expect(result.length).toBeGreaterThan(0);
    });

    test('should minify output when minify option is true', async () => {
      const config = createMinimalConfig();

      const unminifiedConfig: RuntimeBundleConfig = {
        eligiusConfig: config,
        usedOperations: ['selectElement'],
        minify: false,
        sourcemap: false,
        tempDir: tmpdir,
        nodePaths,
      };

      const minifiedConfig: RuntimeBundleConfig = {
        eligiusConfig: config,
        usedOperations: ['selectElement'],
        minify: true,
        sourcemap: false,
        tempDir: tmpdir,
        nodePaths,
      };

      const unminified = await Effect.runPromise(bundleRuntime(unminifiedConfig));
      const minified = await Effect.runPromise(bundleRuntime(minifiedConfig));

      // Minified should be smaller
      expect(minified.length).toBeLessThan(unminified.length);
    });

    test('should include inline source map when sourcemap option is true', async () => {
      const bundleConfig: RuntimeBundleConfig = {
        eligiusConfig: createMinimalConfig(),
        usedOperations: ['selectElement'],
        minify: false,
        sourcemap: true,
        tempDir: tmpdir,
        nodePaths,
      };

      const result = await Effect.runPromise(bundleRuntime(bundleConfig));

      // Should contain inline source map
      expect(result).toContain('//# sourceMappingURL=data:');
    });

    test('should not include source map when sourcemap option is false', async () => {
      const bundleConfig: RuntimeBundleConfig = {
        eligiusConfig: createMinimalConfig(),
        usedOperations: ['selectElement'],
        minify: false,
        sourcemap: false,
        tempDir: tmpdir,
        nodePaths,
      };

      const result = await Effect.runPromise(bundleRuntime(bundleConfig));

      // Should NOT contain source map
      expect(result).not.toContain('//# sourceMappingURL=');
    });

    test('should embed configuration as JSON', async () => {
      const config = createMinimalConfig();
      const bundleConfig: RuntimeBundleConfig = {
        eligiusConfig: config,
        usedOperations: ['selectElement'],
        minify: false,
        sourcemap: false,
        tempDir: tmpdir,
        nodePaths,
      };

      const result = await Effect.runPromise(bundleRuntime(bundleConfig));

      // Should contain the container selector from config
      expect(result).toContain('#presentation');
    });

    test('should handle config with multiple operations', async () => {
      const bundleConfig: RuntimeBundleConfig = {
        eligiusConfig: createConfigWithOperations(),
        usedOperations: ['selectElement', 'addClass', 'animate', 'requestAction', 'startAction'],
        minify: false,
        sourcemap: false,
        tempDir: tmpdir,
        nodePaths,
      };

      const result = await Effect.runPromise(bundleRuntime(bundleConfig));

      expect(result).toBeDefined();
      expect(typeof result).toBe('string');
    });

    test('bundles a media timeline with the native video position source', async () => {
      const bundleConfig: RuntimeBundleConfig = {
        eligiusConfig: createMediaConfig(),
        usedOperations: [],
        minify: false,
        sourcemap: false,
        tempDir: tmpdir,
        nodePaths,
      };

      const result = await Effect.runPromise(bundleRuntime(bundleConfig));

      expect(result).toBeDefined();
    });

    test('should handle empty operations list', async () => {
      const bundleConfig: RuntimeBundleConfig = {
        eligiusConfig: buildConfig({
          containerSelector: '#app',
          initActions: [],
          actions: [],
          timelines: [],
        }),
        usedOperations: [],
        minify: false,
        sourcemap: false,
        tempDir: tmpdir,
        nodePaths,
      };

      const result = await Effect.runPromise(bundleRuntime(bundleConfig));

      expect(result).toBeDefined();
      expect(typeof result).toBe('string');
    });

    test('should clean up temporary files after bundling', async () => {
      const bundleConfig: RuntimeBundleConfig = {
        eligiusConfig: createMinimalConfig(),
        usedOperations: ['selectElement'],
        minify: false,
        sourcemap: false,
        tempDir: tmpdir,
        nodePaths,
      };

      await Effect.runPromise(bundleRuntime(bundleConfig));

      // Check that temp directory doesn't contain leftover entry point files
      const files = await fs.readdir(tmpdir);
      const entryFiles = files.filter(f => f.includes('entry'));
      expect(entryFiles.length).toBe(0);
    });
  });
});
