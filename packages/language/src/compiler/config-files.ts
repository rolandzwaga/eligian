/**
 * The local files that a compiled configuration refers to, read and replaced in one pass: the
 * sources and captions of the media timelines, the `loadJson` files, the pictures of the layout,
 * and the pictures, sound and video that operations put in the page. `--bundle` maps them to the
 * files of the bundle, the preview to addresses of its webview, and `eligian check` reports the
 * ones that do not exist.
 */

import { fileType, isLocalAddress } from '@eligian/shared-utils';
import type { IEngineConfiguration } from 'eligius';
import { isPropertyChain } from 'eligius/metadata';
import { rewriteCssAddresses } from '../css/css-addresses.js';
import { rewriteHtmlAddresses } from '../html/html-addresses.js';

/**
 * Who loads the file: a position source or provider (`settings`), `loadJson` (`data`), the layout,
 * or what an operation or a translation puts in the page (`content`). The last is told from the
 * text of the address, so it can be something else after all.
 */
export type ConfigFileOrigin = 'settings' | 'data' | 'layout' | 'content';

export interface ConfigFile {
  /** As written: a URL relative to the program's directory */
  readonly address: string;
  readonly origin: ConfigFileOrigin;
  /** Where in the configuration, as `locateConfigPath` reads it */
  readonly path: string;
  /** Layout: where in its HTML */
  readonly at?: number;
}

/** What to put in the place of an address; undefined leaves it as written. */
export type MapConfigFile = (address: string, file: ConfigFile) => string | undefined;

/** An address that only exists while the presentation plays: `"./img/" + name + ".png"`. */
export interface ComputedAddress {
  /** With `…` for what is not known */
  readonly address: string;
  readonly path: string;
}

type Json = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** Properties that hold the address of a picture, sound or video, also one without a `./` */
const ADDRESS_NAME =
  /^(?:src|url|source|file|path|poster|videosrc|audiosrc|imagesrc)s?$|(?:Src|Url|Source|File|Path|Poster)s?$/;
/** Properties that hold a text or HTML: `setElementContent("./a.png")` shows those characters */
const TEXT_NAME = /^(?:template|text)$/;

const RELATIVE = /^\.\.?\//;

/** Between the parts of a text that is put together while playing, and in the place of a part that is not known here */
const BETWEEN = '\uE000';
const UNKNOWN = '\uE001';
const COMPUTED = /[\uE000\uE001]+/g;
const isComputed = (address: string): boolean => /[\uE000\uE001]/.test(address);

interface Walk {
  readonly map: MapConfigFile;
  readonly computed: (address: ComputedAddress) => void;
  /** A media timeline has its file as its name: a navigation to it is no reference to that file */
  readonly timelineUris: ReadonlySet<string>;
}

/** The address in the config, when it names a local file and `map` has another for it */
function mapped(
  { map, computed }: Walk,
  address: string,
  origin: ConfigFileOrigin,
  path: string,
  at?: number
): string | undefined {
  const isChain: boolean = isPropertyChain(address);
  if (isChain || !isLocalAddress(address)) return undefined;
  if (isComputed(address)) {
    // The start tells that it is a file of the presentation, the end that it is a picture or so
    if (/^[^\s/\uE000\uE001][^\s\uE000\uE001]*\//.test(address) && fileType(address)) {
      computed({ address: address.replace(COMPUTED, '…'), path });
    }
    return undefined;
  }
  return map(address, { address, origin, path, ...(at === undefined ? {} : { at }) });
}

/** Whether a whole text is the address of a file. `name`: the property that holds it. */
function isFileAddress(text: string, name: string, { timelineUris }: Walk): boolean {
  if (/[\r\n<]/.test(text)) return false;
  const kind = fileType(text)?.kind;
  const media = kind !== undefined && kind !== 'font';
  if (ADDRESS_NAME.test(name) && media) return true;
  if (timelineUris.has(text)) return false;
  if (RELATIVE.test(text)) return media || (/\.json$/i.test(text) && !ADDRESS_NAME.test(name));
  return isComputed(text) && media;
}

/** A text in operation data: an address, HTML, or CSS with `url(…)` */
function mapText(walk: Walk, text: string, name: string, path: string): string {
  const one = (address: string) => mapped(walk, address, 'content', path);
  if (text.includes('<')) return rewriteHtmlAddresses(text, one);
  if (TEXT_NAME.test(name)) return text;
  if (/url\(/i.test(text)) return rewriteCssAddresses(text, one);
  return isFileAddress(text, name, walk) ? (one(text) ?? text) : text;
}

/** The parts of a text that `concatenateStrings` puts together, read as one: an address or a tag can go across them */
function mapParts(walk: Walk, parts: readonly unknown[], path: string): unknown[] {
  const isKnown = (part: unknown) => typeof part === 'string' && !isPropertyChain(part);
  const text = parts.map(part => (isKnown(part) ? part : UNKNOWN)).join(BETWEEN);
  const known = mapText(walk, text, 'strings', path).split(BETWEEN);
  return parts.map((part, index) => (isKnown(part) ? known[index] : part));
}

function mapData(walk: Walk, value: unknown, name: string, path: string): unknown {
  if (typeof value === 'string') return mapText(walk, value, name, path);
  if (Array.isArray(value)) {
    return name === 'strings'
      ? mapParts(walk, value, path)
      : value.map(item => mapData(walk, item, name, path));
  }
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, mapData(walk, item, key, path)])
  );
}

function mapOperation<T extends { systemName: string; operationData?: object }>(
  walk: Walk,
  operation: T,
  path: string
): T {
  if (!operation.operationData) return operation;
  // Their texts are expressions, in which `<` compares
  if (operation.systemName === 'when' || operation.systemName === 'evaluate') return operation;
  const url = (operation.operationData as Json).url;
  // The `http*` operations address endpoints, not files, and a page serves what starts with `/`
  const file =
    operation.systemName === 'loadJson' && isLocalAddress(url) && !url.startsWith('/')
      ? mapped(walk, url, 'data', path)
      : undefined;
  return {
    ...operation,
    operationData: {
      ...(mapData(walk, operation.operationData, '', path) as Json),
      ...(file === undefined ? {} : { url: file }),
    },
  };
}

type Operations = { systemName: string; operationData?: object }[];

function mapActions<T extends { startOperations: Operations; endOperations?: Operations }>(
  walk: Walk,
  actions: readonly T[],
  path: string
): T[] {
  return actions.map((action, index) => {
    const list = (name: 'startOperations' | 'endOperations') =>
      action[name]?.map((operation, at) =>
        mapOperation(walk, operation, `${path}[${index}].${name}[${at}]`)
      );
    return {
      ...action,
      startOperations: list('startOperations'),
      ...(action.endOperations ? { endOperations: list('endOperations') } : {}),
    } as T;
  });
}

/** `positionSource`: the media files of a `VideoPositionSource` and their captions */
function mapPositionSource(walk: Walk, holder: Json, path: string): Json {
  const { positionSource } = holder;
  if (!isObject(positionSource)) return holder;
  const list = (name: 'sources' | 'tracks') => {
    const items = positionSource[name];
    if (!Array.isArray(items)) return {};
    return {
      [name]: items.map(item =>
        isObject(item) && typeof item.src === 'string'
          ? { ...item, src: mapped(walk, item.src, 'settings', path) ?? item.src }
          : item
      ),
    };
  };
  return {
    ...holder,
    positionSource: { ...positionSource, ...list('sources'), ...list('tracks') },
  };
}

function mapProvider(walk: Walk, settings: unknown, path: string): unknown {
  if (!isObject(settings)) return settings;
  const own = Object.fromEntries(
    ['src', 'path'].flatMap(key => {
      const value = settings[key];
      return typeof value === 'string'
        ? [[key, mapped(walk, value, 'settings', path) ?? value]]
        : [];
    })
  );
  return mapPositionSource(walk, { ...settings, ...own }, path);
}

/** The HTML in the translations; a text that is only an address is a text */
function mapTranslations(walk: Walk, value: unknown): unknown {
  if (typeof value === 'string') return mapText(walk, value, 'text', 'locales');
  if (Array.isArray(value)) return value.map(item => mapTranslations(walk, item));
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, mapTranslations(walk, item)])
  );
}

/**
 * The configuration with every address of a local file replaced by what `map` gives for it. The
 * input is not changed. `timeline.uri` and what refers to it (routes, navigation) stay as they are:
 * the engine uses it as a name and plays the `positionSource`.
 *
 * `computed` is called for every address that is put together while the presentation plays, which
 * nothing can replace beforehand.
 */
export function mapConfigFiles(
  config: IEngineConfiguration,
  map: MapConfigFile,
  computed: (address: ComputedAddress) => void = () => {}
): IEngineConfiguration {
  const timelineUris = new Set((config.timelines ?? []).map(({ uri }) => uri));
  const walk: Walk = { map, computed, timelineUris };
  const result = {
    ...config,
    ...(config.timelineProviderSettings
      ? {
          timelineProviderSettings: Object.fromEntries(
            Object.entries(config.timelineProviderSettings).map(([type, settings]) => [
              type,
              mapProvider(walk, settings, `timelineProviderSettings.${type}`),
            ])
          ),
        }
      : {}),
    ...(config.layoutTemplate
      ? {
          layoutTemplate: rewriteHtmlAddresses(config.layoutTemplate, (address, at) =>
            mapped(walk, address, 'layout', 'layoutTemplate', at)
          ),
        }
      : {}),
    ...(config.locales ? { locales: mapTranslations(walk, config.locales) } : {}),
    ...(config.initActions
      ? { initActions: mapActions(walk, config.initActions, 'initActions') }
      : {}),
    ...(config.actions ? { actions: mapActions(walk, config.actions, 'actions') } : {}),
    ...(config.eventActions
      ? { eventActions: mapActions(walk, config.eventActions, 'eventActions') }
      : {}),
    ...(config.timelines
      ? {
          timelines: config.timelines.map((timeline, index) => {
            const path = `timelines[${index}]`;
            return {
              ...mapPositionSource(walk, timeline as unknown as Json, path),
              ...(timeline.timelineActions
                ? {
                    timelineActions: mapActions(
                      walk,
                      timeline.timelineActions,
                      `${path}.timelineActions`
                    ),
                  }
                : {}),
            };
          }),
        }
      : {}),
  };
  return result as unknown as IEngineConfiguration;
}

/** The local files that a configuration refers to, in its order, and the addresses that cannot be known. */
export function configFiles(config: IEngineConfiguration): {
  readonly files: readonly ConfigFile[];
  readonly computed: readonly ComputedAddress[];
} {
  const files: ConfigFile[] = [];
  const computed: ComputedAddress[] = [];
  mapConfigFiles(
    config,
    (_address, file) => {
      files.push(file);
      return undefined;
    },
    address => computed.push(address)
  );
  return { files, computed };
}
