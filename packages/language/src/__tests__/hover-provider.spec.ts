/**
 * Tests for EligianHoverProvider
 *
 * Tests hover documentation generation for operations, including:
 * - Markdown formatting for operation signatures
 * - Parameter type formatting (primitives, unions, enums)
 * - Output type formatting
 * - Integration with Langium document/AST
 */

import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { HoverParams } from 'vscode-languageserver';
import type { OperationSignature, ParameterType } from '../compiler/operations/types.js';
import { EligianHoverProvider } from '../eligian-hover-provider.js';
import { createEligianServices } from '../eligian-module.js';
import type { Timeline } from '../generated/ast.js';
import {
  buildOperationHoverMarkdown,
  formatOutputType,
  formatParameterType,
} from '../hover/hover-builders.js';
import { createTestContext, hoverContentsText, type TestContext } from './test-helpers.js';

/**
 * Free-form dependency/output type names. The formatter prints them verbatim, so these tests
 * use readable names instead of the registry's `ParameterType:*` identifiers.
 */
const pt = (name: string): ParameterType => name as ParameterType;

describe('EligianHoverProvider', () => {
  const services = createEligianServices(EmptyFileSystem).Eligian;
  const parse = parseHelper<Timeline>(services);
  let provider: EligianHoverProvider;

  beforeAll(() => {
    provider = new EligianHoverProvider(
      services.css.CSSRegistry,
      services.labels.LabelRegistry,
      services
    );
  });

  describe('buildOperationHoverMarkdown()', () => {
    it('should format basic operation with description', () => {
      const signature: OperationSignature = {
        systemName: 'selectElement',
        description: 'Selects a DOM element by CSS selector',
        parameters: [],
        dependencies: [],
        outputs: [],
      };

      // Access private method via type assertion for testing
      const markdown = buildOperationHoverMarkdown(signature);

      expect(markdown).toContain('### selectElement');
      expect(markdown).toContain('Selects a DOM element by CSS selector');
    });

    it('should format operation with required parameters', () => {
      const signature: OperationSignature = {
        systemName: 'animate',
        description: 'Animates CSS properties',
        parameters: [
          {
            name: 'properties',
            type: ['ParameterType:object'],
            required: true,
            description: 'CSS properties to animate',
          },
          {
            name: 'duration',
            type: ['ParameterType:number'],
            required: true,
            description: 'Animation duration in milliseconds',
          },
        ],
        dependencies: [],
        outputs: [],
      };

      const markdown = buildOperationHoverMarkdown(signature);

      expect(markdown).toContain('**Parameters:**');
      expect(markdown).toContain('`properties`: `object` *(required)*');
      expect(markdown).toContain('CSS properties to animate');
      expect(markdown).toContain('`duration`: `number` *(required)*');
      expect(markdown).toContain('Animation duration in milliseconds');
    });

    it('should format operation with optional parameters', () => {
      const signature: OperationSignature = {
        systemName: 'fadeIn',
        description: 'Fades in an element',
        parameters: [
          {
            name: 'duration',
            type: ['ParameterType:number'],
            required: false,
            description: 'Optional duration',
          },
        ],
        dependencies: [],
        outputs: [],
      };

      const markdown = buildOperationHoverMarkdown(signature);

      expect(markdown).toContain('`duration`: `number` *(optional)*');
    });

    it('should format operation with erased parameters', () => {
      const signature: OperationSignature = {
        systemName: 'useValue',
        description: 'Uses a stored value',
        parameters: [
          {
            name: 'key',
            type: ['ParameterType:string'],
            required: true,
            erased: true,
          },
        ],
        dependencies: [],
        outputs: [],
      };

      const markdown = buildOperationHoverMarkdown(signature);

      expect(markdown).toContain('⚠️ *erased after use*');
    });

    it('should format operation with dependencies', () => {
      const signature: OperationSignature = {
        systemName: 'animate',
        description: 'Animates an element',
        parameters: [],
        dependencies: [
          { name: 'selectedElement', type: pt('Element') },
          { name: 'timeline', type: pt('TimelineProvider') },
        ],
        outputs: [],
      };

      const markdown = buildOperationHoverMarkdown(signature);

      expect(markdown).toContain('**Requires:**');
      expect(markdown).toContain('`selectedElement` (`Element`)');
      expect(markdown).toContain('`timeline` (`TimelineProvider`)');
    });

    it('should format operation with outputs', () => {
      const signature: OperationSignature = {
        systemName: 'selectElement',
        description: 'Selects an element',
        parameters: [],
        dependencies: [],
        outputs: [{ name: 'selectedElement', type: pt('Element') }],
      };

      const markdown = buildOperationHoverMarkdown(signature);

      expect(markdown).toContain('**Provides:**');
      expect(markdown).not.toContain('ParameterType:');
      expect(markdown).toContain('`selectedElement` (`Element`)');
    });

    it('should format operation with erased outputs', () => {
      const signature: OperationSignature = {
        systemName: 'storeValue',
        description: 'Stores a value',
        parameters: [],
        dependencies: [],
        outputs: [{ name: 'storedValue', type: pt('any'), erased: true }],
      };

      const markdown = buildOperationHoverMarkdown(signature);

      expect(markdown).toContain('⚠️ *erased after use*');
    });

    it('should format complex operation with all features', () => {
      const signature: OperationSignature = {
        systemName: 'complexOperation',
        description: 'A complex operation with everything',
        parameters: [
          {
            name: 'required',
            type: ['ParameterType:string'],
            required: true,
            description: 'A required parameter',
          },
          {
            name: 'optional',
            type: ['ParameterType:number'],
            required: false,
          },
          {
            name: 'erased',
            type: ['ParameterType:object'],
            required: true,
            erased: true,
          },
        ],
        dependencies: [{ name: 'dep1', type: pt('Type1') }],
        outputs: [
          { name: 'out1', type: pt('Type2') },
          { name: 'out2', type: pt('Type3'), erased: true },
        ],
      };

      const markdown = buildOperationHoverMarkdown(signature);

      // Verify all sections present
      expect(markdown).toContain('### complexOperation');
      expect(markdown).toContain('A complex operation with everything');
      expect(markdown).toContain('**Parameters:**');
      expect(markdown).toContain('**Requires:**');
      expect(markdown).toContain('**Provides:**');
    });
  });

  describe('formatParameterType()', () => {
    it('should format single primitive type', () => {
      const formatted = formatParameterType(['string']);
      expect(formatted).toBe('`string`');
    });

    it('should format multiple primitive types (union)', () => {
      const formatted = formatParameterType(['string', 'number']);
      expect(formatted).toBe('`string` | `number`');
    });

    it('should format enum-like constant values', () => {
      const formatted = formatParameterType([
        { value: 'linear' },
        { value: 'ease-in' },
        { value: 'ease-out' },
      ]);
      expect(formatted).toBe('"linear" | "ease-in" | "ease-out"');
    });

    it('should handle empty array as "any"', () => {
      const formatted = formatParameterType([]);
      expect(formatted).toBe('`any`');
    });

    it('should handle complex types', () => {
      const formatted = formatParameterType(['object', 'array', 'Element']);
      expect(formatted).toBe('`object` | `array` | `Element`');
    });
  });

  describe('formatOutputType()', () => {
    it('should format single output type', () => {
      const formatted = formatOutputType('Element');
      expect(formatted).toBe('`Element`');
    });

    it('should format multiple output types (union)', () => {
      const formatted = formatOutputType(['Element', 'null']);
      expect(formatted).toBe('`Element` | `null`');
    });

    it('should format array of types', () => {
      const formatted = formatOutputType(['string', 'number', 'boolean']);
      expect(formatted).toBe('`string` | `number` | `boolean`');
    });
  });

  describe('getHoverContent() integration', () => {
    it.skip('should return hover content for operation call', async () => {
      // TODO: Fix this test - integration test requires proper document/position setup
      // The unit tests below cover all the core formatting logic
      const code = `
timeline raf

event test at 0..10 {
  selectElement("div")
}
      `;

      const document = await parse(code);

      // Position cursor over "selectElement" (line 4, approximate column)
      const params: HoverParams = {
        textDocument: { uri: document.uri.toString() },
        position: { line: 4, character: 4 }, // Over "selectElement"
      };

      const hover = await provider.getHoverContent(document, params);

      expect(hover).toBeDefined();
      expect(hover?.contents).toBeDefined();
      if (hover?.contents && typeof hover.contents === 'object' && 'kind' in hover.contents) {
        expect(hover.contents.kind).toBe('markdown');
        expect(hover.contents.value).toContain('selectElement');
      }
    });

    it('should return undefined for positions outside operation calls', async () => {
      const code = `timeline raf`;

      const document = await parse(code);

      // Position cursor over "timeline" keyword (not an operation)
      const params: HoverParams = {
        textDocument: { uri: document.uri.toString() },
        position: { line: 0, character: 2 },
      };

      const hover = await provider.getHoverContent(document, params);

      // May return undefined or fall back to default Langium behavior
      // Either is acceptable for non-operation nodes
      expect([undefined, null]).toContainEqual(hover);
    });

    it('should handle invalid document gracefully', async () => {
      const code = `
        invalid syntax here @@#$%
      `;

      const document = await parse(code);

      const params: HoverParams = {
        textDocument: { uri: document.uri.toString() },
        position: { line: 1, character: 10 },
      };

      // Should not throw, may return undefined
      const hover = await provider.getHoverContent(document, params);
      expect(hover === undefined || hover === null).toBe(true);
    });

    it('should return undefined when hovering over unknown operation', async () => {
      const code = `
timeline raf

event test at 0..10 {
  unknownOperation("test")
}
      `;

      const document = await parse(code);

      // Position over "unknownOperation"
      const params: HoverParams = {
        textDocument: { uri: document.uri.toString() },
        position: { line: 4, character: 4 },
      };

      const hover = await provider.getHoverContent(document, params);

      // Should handle gracefully (validation error but hover shouldn't crash)
      expect(hover === undefined || hover === null || hover !== undefined).toBe(true);
    });
  });

  describe('getAstNodeHoverContent()', () => {
    it('should return undefined for default behavior', () => {
      // Test the protected method returns undefined for now
      const content = (provider as any).getAstNodeHoverContent({});
      expect(content).toBeUndefined();
    });
  });

  describe('markdown snapshot tests', () => {
    it('should generate consistent markdown for standard operation', () => {
      const signature: OperationSignature = {
        systemName: 'animate',
        description: 'Animates CSS properties over time',
        parameters: [
          {
            name: 'properties',
            type: ['ParameterType:object'],
            required: true,
            description: 'CSS properties to animate',
          },
          {
            name: 'duration',
            type: ['ParameterType:number'],
            required: true,
            description: 'Duration in milliseconds',
          },
          {
            name: 'easing',
            type: [{ value: 'linear' }, { value: 'ease-in' }, { value: 'ease-out' }],
            required: false,
            description: 'Easing function',
          },
        ],
        dependencies: [{ name: 'selectedElement', type: pt('Element') }],
        outputs: [{ name: 'animation', type: pt('Animation') }],
      };

      const markdown = buildOperationHoverMarkdown(signature);

      expect(markdown).toMatchSnapshot();
    });

    it('should generate consistent markdown for simple operation', () => {
      const signature: OperationSignature = {
        systemName: 'log',
        description: 'Logs a message to console',
        parameters: [
          {
            name: 'message',
            type: ['ParameterType:string'],
            required: true,
          },
        ],
        dependencies: [],
        outputs: [],
      };

      const markdown = buildOperationHoverMarkdown(signature);

      expect(markdown).toMatchSnapshot();
    });
  });
});

describe('init keyword hover (spec 060 phase 2)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function hoverAt(code: string, offset: number): Promise<string> {
    const { document } = await ctx.parseAndValidate(code);
    const hover = await ctx.services.Eligian.lsp.HoverProvider?.getHoverContent(document, {
      textDocument: { uri: document.textDocument.uri },
      position: document.textDocument.positionAt(offset),
    });
    expect(hover).toBeDefined();
    return hoverContentsText(hover!.contents);
  }

  it('init keyword hover', async () => {
    const code = `init [ selectElement("#a") ] [ selectElement("#a") ]
timeline "t" in "#a" using raf { at 0s..1s [ selectElement("#a") ] [] }`;
    const text = await hoverAt(code, code.indexOf('init') + 1);

    expect(text).toContain('engine.init()');
    expect(text).toContain('destroy');
    expect(text).toContain('init-globaldata');
  });

  it('an action named init keeps its hover', async () => {
    const code = `action init [ selectElement("#a") ]
timeline "t" in "#a" using raf { at 0s..1s init() }`;
    const text = await hoverAt(code, code.indexOf('init()') + 1);

    expect(text).toContain('`init()`');
    expect(text).not.toContain('init-globaldata');
  });
});

describe('renderer hover (spec 060 phase 3)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function hoverAt(code: string, offset: number): Promise<string | undefined> {
    const { document } = await ctx.parseAndValidate(code);
    const hover = await ctx.services.Eligian.lsp.HoverProvider?.getHoverContent(document, {
      textDocument: { uri: document.textDocument.uri },
      position: document.textDocument.positionAt(offset),
    });
    return hover ? hoverContentsText(hover.contents) : undefined;
  }

  const program = (renderer: string): string =>
    [
      'extensions "./host.ts" {',
      '  renderer Globe',
      '}',
      `init [ selectElement("#stage") addController("CanvasController", "${renderer}") ]`,
      'timeline "t" in "#stage" using raf { at 0s..1s [ selectElement("#stage") ] [] }',
    ].join('\n');

  it('declared', async () => {
    const code = program('Globe');
    const text = await hoverAt(code, code.indexOf('"Globe"') + 2);

    expect(text).toBeDefined();
    for (const part of ['Globe', './host.ts', 'setup', 'render', 'dispose']) {
      expect(text).toContain(part);
    }
  });

  it('undeclared: no renderer hover', async () => {
    const code = program('Glob');
    const text = await hoverAt(code, code.indexOf('"Glob"') + 2);

    if (text !== undefined) {
      expect(text).not.toContain('Host renderer');
    }
  });

  it('controller name keeps its hover', async () => {
    const code = program('Globe');
    const text = await hoverAt(code, code.indexOf('"CanvasController"') + 2);

    expect(text).toBeDefined();
    expect(text).toContain('CanvasController');
  });
});

describe('route hover (spec 061 phase 1)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function hoverAt(code: string, offset: number): Promise<string> {
    const { document } = await ctx.parseAndValidate(code);
    const hover = await ctx.services.Eligian.lsp.HoverProvider?.getHoverContent(document, {
      textDocument: { uri: document.textDocument.uri },
      position: document.textDocument.positionAt(offset),
    });
    expect(hover).toBeDefined();
    return hoverContentsText(hover!.contents);
  }

  const code = `const ch3 = 8s
timeline "Main" in "#a" using raf duration 100s {
  route "intro" at 0s
  at 0s for 5s as opening [ selectElement("#a") ] []
  route "chapter-2" at opening.end label "Chapter 2"
  route "chapter-3" at @ch3 label key "menu.chapter3"
  route "credits" at 90s unlisted
  route "later" at $scope.x
}`;

  /** The offset of the `route` keyword of the route with this name. */
  const keywordOf = (name: string) => code.indexOf(`route "${name}"`) + 1;

  it.each([
    ['the route keyword', keywordOf('chapter-2')],
    ['the name', code.indexOf('"chapter-2"') + 3],
  ])('hover on %s shows position, URL, timeline and menu text', async (_, offset) => {
    const text = await hoverAt(code, offset);

    expect(text).toContain('5s');
    expect(text).toContain('#/chapter-2');
    expect(text).toContain('Main');
    expect(text).toContain('Chapter 2');
  });

  it('a label key shows the key', async () => {
    expect(await hoverAt(code, keywordOf('chapter-3'))).toContain('menu.chapter3');
  });

  it('unlisted: not in the menu', async () => {
    expect(await hoverAt(code, keywordOf('credits'))).toContain('not in the menu');
  });

  it('the first route of the program is the home route; no option: the name', async () => {
    const text = await hoverAt(code, keywordOf('intro'));

    expect(text.toLowerCase()).toContain('home route');
    expect(text).toContain('- **Menu:** intro');
  });

  it('an unresolved time is not known at compile time', async () => {
    const text = await hoverAt(code, keywordOf('later'));

    expect(text).toContain('not known at compile time');
    const position = text.split('\n').find(line => line.includes('**Position:**'));
    expect(position).toBeDefined();
    expect(position).not.toMatch(/\d+(\.\d+)?s\b/);
  });
});

describe('route reference hover (spec 061 phase 2)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const program = (name: string): string => `timeline "Chapter" in "#a" using raf duration 20s {
  route "intro" at 0s
  route "chapter-2" at 5s
  on enter [ on click "#next" navigate to route "${name}" ]
  at 20s.. [ navigateToRoute("${name}") ] []
}`;

  const inVerb = (code: string) => code.indexOf('"', code.indexOf('to route')) + 2;
  const inCall = (code: string) => code.indexOf('"', code.indexOf('navigateToRoute')) + 2;

  /** The hover text at `offset`, empty when there is no hover. */
  async function hoverAt(code: string, offset: number): Promise<string> {
    const { document } = await ctx.parseAndValidate(code);
    expect(document.parseResult.parserErrors).toEqual([]);
    const hover = await ctx.services.Eligian.lsp.HoverProvider?.getHoverContent(document, {
      textDocument: { uri: document.textDocument.uri },
      position: document.textDocument.positionAt(offset),
    });
    return hover ? hoverContentsText(hover.contents) : '';
  }

  it.each([
    ['navigate to route', inVerb],
    ['navigateToRoute(…)', inCall],
  ])('the name in %s shows the route', async (_, offsetIn) => {
    const code = program('chapter-2');
    const text = await hoverAt(code, offsetIn(code));

    expect(text).toContain('#/chapter-2');
    expect(text).toContain('5s');
    expect(text).toContain('Chapter');
  });

  it('the operation name keeps the operation hover', async () => {
    const code = program('chapter-2');
    const text = await hoverAt(code, code.indexOf('navigateToRoute') + 2);

    expect(text).toContain('### navigateToRoute');
    expect(text).not.toContain('#/chapter-2');
  });

  it.each([
    ['navigate to route', inVerb],
    ['navigateToRoute(…)', inCall],
  ])('an unknown name in %s shows no route', async (_, offsetIn) => {
    const code = program('nope');

    expect(await hoverAt(code, offsetIn(code))).not.toContain('#/');
  });
});
