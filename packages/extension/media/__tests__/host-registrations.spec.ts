/**
 * The preview's registrations for a host module (audit idea #24): the
 * declared names of the bundled module, or stand-ins in an untrusted workspace.
 */
import { createRequire } from 'node:module';
import type { IEligiusEngine } from 'eligius';
import { Eventbus } from 'eligius';
import { describe, expect, it, vi } from 'vitest';
import { hostRegistrations, runHostSetup, stubRegistrations } from '../host-registrations.js';

const HOST = {
  path: './host.ts',
  operations: ['trackEvent'],
  controllers: ['Confetti'],
  functions: ['formatPrice'],
  renderers: [] as string[],
  choreographies: [] as string[],
  setup: false,
};

class Confetti {
  name = 'Confetti';
  init() {}
  attach() {}
  detach() {}
}

describe('host registrations', () => {
  it('nothing without a host module', async () => {
    expect(await hostRegistrations(undefined)).toEqual({ registrations: {} });
  });

  it('the declared names of the bundled module', async () => {
    const trackEvent = (data: unknown) => data;
    const formatPrice = (n: number) => n.toFixed(2);
    const load = vi.fn().mockResolvedValue({
      operations: { trackEvent, other: () => {} },
      controllers: { Confetti },
      functions: { formatPrice },
    });
    const { registrations } = await hostRegistrations(
      { ...HOST, url: 'https://file/host-1.js' },
      load
    );
    expect(load).toHaveBeenCalledWith('https://file/host-1.js');
    expect(registrations).toEqual({
      operations: { trackEvent },
      controllers: { Confetti },
      functions: { formatPrice },
      renderers: {},
      choreographies: {},
    });
  });

  it('renderers are picked', async () => {
    class Globe {}
    const { registrations } = await hostRegistrations(
      { ...HOST, url: 'x', renderers: ['Globe'] },
      async () => ({
        operations: { trackEvent: (data: unknown) => data },
        controllers: { Confetti },
        functions: { formatPrice: (n: number) => n.toFixed(2) },
        renderers: { Globe },
      })
    );
    expect(registrations.renderers).toEqual({ Globe });
  });

  it('a missing renderer export rejects', async () => {
    class Globe {}
    const load = vi.fn().mockResolvedValue({
      operations: { trackEvent: (data: unknown) => data },
      controllers: { Confetti },
      functions: { formatPrice: (n: number) => n.toFixed(2) },
      renderers: { Globe },
    });
    await expect(
      hostRegistrations({ ...HOST, url: 'x', renderers: ['Globe', 'Moon'] }, load)
    ).rejects.toThrow(/renderers\.Moon/);
  });

  it('untrusted: a stand-in renderer', () => {
    const Stub = (
      stubRegistrations({ ...HOST, renderers: ['Globe'] }).renderers as unknown as Record<
        string,
        new () => { contextType: string; setup(): void }
      >
    ).Globe;
    const methods = Object.getOwnPropertyNames(Stub.prototype);
    expect(methods).toContain('setup');
    expect(methods).toContain('render');
    expect(methods).toContain('dispose');
    expect(new Stub().contextType).toBe('none');
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      new Stub().setup();
      expect(info).toHaveBeenCalledTimes(1);
      const text = String(info.mock.calls[0][0]);
      expect(text).toContain('Globe');
      expect(text).toContain('not trusted');
    } finally {
      info.mockRestore();
    }
  });

  it('a declared name the module does not export is an error', async () => {
    const load = vi.fn().mockResolvedValue({ operations: {}, controllers: { Confetti } });
    await expect(hostRegistrations({ ...HOST, url: 'u' }, load)).rejects.toThrow(
      'The extensions module ./host.ts does not export operations.trackEvent, functions.formatPrice'
    );
  });

  it('stand-ins in an untrusted workspace: operations pass their data on', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const { registrations } = (await hostRegistrations({ ...HOST, stub: true })) as unknown as {
      registrations: Record<string, never>;
    } & {
      registrations: {
        operations: Record<string, (d: unknown) => unknown>;
        controllers: Record<string, new () => { name: string; attach(): void }>;
        functions: Record<string, () => unknown>;
      };
    };
    expect(registrations.operations.trackEvent({ a: 1 })).toEqual({ a: 1 });
    const controller = new registrations.controllers.Confetti();
    expect(controller.name).toBe('Confetti');
    controller.attach();
    expect(registrations.functions.formatPrice()).toBeUndefined();
    expect(info).toHaveBeenCalledWith(
      '[Eligian preview] trackEvent from ./host.ts skipped: the workspace is not trusted'
    );
    info.mockRestore();
    expect(Object.keys(stubRegistrations(HOST))).toEqual([
      'operations',
      'controllers',
      'functions',
      'renderers',
      'choreographies',
    ]);
  });
});

describe('choreographies, setup and GSAP (Eligius 4.7)', () => {
  const EMPTY = { ...HOST, operations: [], controllers: [], functions: [] };
  const page = globalThis as Record<string, unknown>;

  it('declared choreographies and setup are picked, a missing setup is an error', async () => {
    class Hop {}
    const setup = () => {};
    const host = { ...EMPTY, url: 'x', choreographies: ['Hop'], setup: true };
    const loaded = await hostRegistrations(
      host,
      async () => ({ choreographies: { Hop }, setup }) as never
    );
    expect(loaded.registrations.choreographies).toEqual({ Hop });
    expect(loaded.setup).toBe(setup);
    await expect(
      hostRegistrations(host, async () => ({ choreographies: { Hop } }) as never)
    ).rejects.toThrow('does not export setup');
  });

  it("hands the project's GSAP to the page, and takes it back for a program without it", async () => {
    const gsap = { name: 'first', timeline: () => 'first timeline' };
    await hostRegistrations({ ...EMPTY, url: 'x' }, async () => ({ __eligianGsap: gsap }) as never);
    expect(page.__eligianGsap).toBe(gsap);
    const shim = createRequire(import.meta.url)('../gsap-shim.cjs') as { gsap: typeof gsap };
    // Eligius keeps what it imported; a save of the host module brings a new copy
    const kept = shim.gsap;
    expect(kept.timeline()).toBe('first timeline');
    const second = { name: 'second', timeline: () => 'second timeline' };
    await hostRegistrations(
      { ...EMPTY, url: 'y' },
      async () => ({ __eligianGsap: second }) as never
    );
    expect([kept.name, kept.timeline()]).toEqual(['second', 'second timeline']);

    await hostRegistrations(undefined);
    expect(page.__eligianGsap).toBeUndefined();
    expect(() => shim.gsap).toThrow('gsap is not installed');
  });

  it('untrusted: no setup and no GSAP', async () => {
    const loaded = await hostRegistrations({ ...EMPTY, setup: true, stub: true });
    expect(loaded.setup).toBeUndefined();
    expect(page.__eligianGsap).toBeUndefined();
  });

  it('what setup subscribed to the shared eventbus ends with its engine', () => {
    const eventbus = new Eventbus();
    let destroyed = () => {};
    const engine = {
      on: (event: string, handler: () => void) => {
        if (event === 'destroyed') destroyed = handler;
        return () => {};
      },
    } as unknown as IEligiusEngine;
    const heard = vi.fn();
    runHostSetup(context => context.eventbus.on('language-change', heard), engine, eventbus);
    eventbus.broadcast('language-change', ['nl-NL']);
    expect(heard).toHaveBeenCalledTimes(1);
    destroyed();
    eventbus.broadcast('language-change', ['en-US']);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
