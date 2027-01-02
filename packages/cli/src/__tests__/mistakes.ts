/**
 * Mistakes that can be known from the source, and what `eligian check` says about each (spec 072,
 * D14). `mistakes.spec.ts` checks them all. One without a `code` is not found yet: whoever makes a
 * check for it adds the code, and the same program without the mistake, which has to stay quiet.
 */

export interface Mistake {
  readonly name: string;
  /** The phase of the roadmap (specs/072-complete-check) */
  readonly phase: number;
  readonly wrong: string;
  /** What the check says about `wrong`; absent when it says nothing */
  readonly code?: string;
  /** Where it says so, when that is not in the program */
  readonly file?: string;
  readonly right?: string;
}

const withFiles = ({ layout = './l.html', styles = './s.css' } = {}): string =>
  `languages { * "en-US" "English" "de-DE" "Deutsch" }
layout "${layout}"
styles "${styles}"
locales "./loc.json"
${TIMELINE}`;

const TIMELINE = 'timeline "main" in "#stage" using raf { at 0s..4s [ log(1) ] [] }\n';

/** Operations in an event that has `#a` selected */
const block = (operations: string): string =>
  `timeline "main" in "#stage" using raf {
  at 0s..4s [ selectElement("#a") ${operations} ] [ selectElement("#a") ]
}
`;

const timeline = (body: string): string => `timeline "main" in "#stage" using raf {\n${body}\n}\n`;

/** Declarations next to a timeline that has nothing to do with them */
const beside = (declarations: string): string => `${declarations}\n${TIMELINE}`;

/** What the programs use; a program that does not name its own files gets these */
export const HEADER = withFiles().replace(TIMELINE, '');
export const FILES: Readonly<Record<string, string>> = {
  'l.html':
    '<div id="stage"><div id="a" class="box" title="x">Hi</div><div id="b" class="box"></div><p id="t">text</p><button type="button" id="btn">Go</button><div id="bar"></div>\n<form id="form" aria-label="f"><label>Name <input id="name" name="name" type="text"></label><label>Age <input id="age" name="age" type="number"></label><label><input id="ok" name="ok" type="checkbox"> ok</label><label>C <select id="sel" name="sel"><option value="x">X</option><option value="y">Y</option></select></label></form><canvas id="cv"></canvas><ul id="ul"><li class="li">1</li></ul></div>',
  'l2.html':
    '<div id="stage"><div id="a" class="box" title="x">Hi</div><div id="a" class="box"></div><p id="t">text</p><button type="button" id="btn">Go</button><div id="bar"></div>\n<form id="form" aria-label="f"><label>Name <input id="name" name="name" type="text"></label><label>Age <input id="age" name="age" type="number"></label><label><input id="ok" name="ok" type="checkbox"> ok</label><label>C <select id="sel" name="sel"><option value="x">X</option><option value="y">Y</option></select></label></form><canvas id="cv"></canvas><ul id="ul"><li class="li">1</li></ul><label for="nofield">x</label><a href="#nowhere">go</a><span aria-labelledby="noid">x</span></div>',
  's.css':
    '.box{color:#111}.on{opacity:1}.li{color:#222}#a{width:10px}:root{--c:red}@keyframes pop{from{opacity:0}to{opacity:1}}.pop{animation:pop 1s}.notanim{color:blue}',
  's2.css': '#b{animation: nokf 1s} .box{color: var(--undefinedv)} .zz{transition: opacty 1s}',
  'loc.json': JSON.stringify({
    'en-US': {
      title: 'Hello',
      both: '{{position}}',
      time: '{{position}} of {{duration}}',
      nested: { k: 'x' },
      only: 'en',
    },
    'de-DE': { title: 'Hallo', both: '{{position}}', time: '{{position}}', nested: { k: 'y' } },
  }),
  'd.json': '{"items":[{"name":"a","n":1}],"title":"T"}',
  'bad.json': '{nope',
};

export const MISTAKES: readonly Mistake[] = [
  // Phase 2
  {
    name: 'math-args-count',
    phase: 2,
    wrong: block('math([1], "pow")'),
    code: 'refused-value',
    right: block('math([2, 3], "pow")'),
  },
  {
    name: 'math-args-text',
    phase: 2,
    wrong: block('math(["a"], "abs")'),
    code: 'refused-value',
    right: block('math(["PI"], "abs")'),
  },
  {
    name: 'math-constant',
    phase: 2,
    wrong: block('math([], "PI")'),
    code: 'refused-value',
    right: block('math(["PI"], "round")'),
  },
  {
    name: 'math-unknown',
    phase: 2,
    wrong: block('math([1], "rond")'),
    code: 'refused-value',
    right: block('math([1], "round")'),
  },
  {
    name: 'animate-color',
    phase: 2,
    wrong: block('animate({ color: "red" }, 500)'),
    code: 'refused-value',
    right: block('animate({ left: "+=10px", opacity: "toggle" }, 500)'),
  },
  {
    name: 'animate-display',
    phase: 2,
    wrong: block('animate({ display: "none" }, 500)'),
    code: 'refused-value',
    right: block('animate({ opacity: 0 }, 500)'),
  },
  {
    name: 'animate-easing-gsap',
    phase: 2,
    wrong: block('animate({ opacity: 0 }, 500, "power2.out")'),
    code: 'refused-value',
    right: block('animate({ opacity: 0 }, 500, "linear")'),
  },
  {
    name: 'animate-easing-typo',
    phase: 2,
    wrong: block('animate({ opacity: 0 }, 500, "easInQuad")'),
    code: 'refused-value',
    right: block('animate({ opacity: 0 }, 500, "swing")'),
  },
  {
    name: 'announce-empty',
    phase: 2,
    wrong: block('announceToScreenReader("")'),
    code: 'refused-value',
    right: block('announceToScreenReader("Ready")'),
  },
  {
    name: 'attr-js-url',
    phase: 2,
    wrong: block('selectElement("#btn") setElementAttributes({ href: "javascript:alert(1)" })'),
    code: 'refused-value',
    right: block('selectElement("#btn") setElementAttributes({ href: "https://example.com" })'),
  },
  {
    name: 'attr-onclick',
    phase: 2,
    wrong: block('setElementAttributes({ onclick: "alert(1)" })'),
    code: 'refused-value',
    right: block('setElementAttributes({ title: "on" })'),
  },
  {
    name: 'compareDate-bad',
    phase: 2,
    wrong: block('compareDate("2024-13-45", "2024-01-01")'),
    code: 'refused-value',
    right: block('compareDate("2024-12-31", "2024-01-01")'),
  },
  {
    name: 'ctl-cssparam-dup',
    phase: 2,
    wrong: timeline(
      'on enter [ selectElement("#a") addController("CssParameterController","x") selectElement("#b") addController("CssParameterController","x") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
    code: 'refused-value',
    right: timeline(
      'on enter [ selectElement("#a") addController("CssParameterController","x") selectElement("#b") addController("CssParameterController","y") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
  },
  {
    name: 'ctl-mutation-contradict',
    phase: 2,
    wrong: timeline(
      'on enter [ selectElement("#a") addController("MutationObserverController",false,true,false,false,true) ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
    code: 'refused-value',
    right: timeline(
      'on enter [ selectElement("#a") addController("MutationObserverController",true,true,false,false,true) ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
  },
  {
    name: 'ctl-mutation-nothing',
    phase: 2,
    wrong: timeline(
      'on enter [ selectElement("#a") addController("MutationObserverController",false,false,false) ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
    code: 'refused-value',
    right: timeline(
      'on enter [ selectElement("#a") addController("MutationObserverController",false,true,false) ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
  },
  {
    name: 'ctl-position-key-no-placeholder',
    phase: 9,
    wrong: timeline(
      'on enter [ selectElement("#a") addController("PositionTextController",null,"title") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
    code: 'translation-placeholders',
    right: timeline(
      'on enter [ selectElement("#a") addController("PositionTextController",null,"both") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
  },
  {
    name: 'filterArray-nothing',
    phase: 2,
    wrong: block('setOperationData({ arrayData: [1, 2] }) filterArray()'),
    code: 'missing-dependency',
    right: block('setOperationData({ arrayData: [{ id: 1 }] }) filterArray("id", 1)'),
  },
  {
    name: 'findInArray-nothing',
    phase: 2,
    wrong: block('setOperationData({ arrayData: [1, 2] }) findInArray()'),
    code: 'missing-dependency',
    right: block('setOperationData({ arrayData: [{ id: 1 }] }) findInArray("id", 1)'),
  },
  {
    name: 'formatDate-bad-date',
    phase: 2,
    wrong: block('setOperationData({ date: "not a date" }) formatDate("YYYY")'),
    code: 'refused-value',
    right: block('setOperationData({ date: "2024-01-05" }) formatDate("YYYY")'),
  },
  {
    name: 'getImport-unknown',
    phase: 2,
    wrong: block('getImport("nope")'),
    code: 'refused-value',
    right: block('getImport("addClass")'),
  },
  {
    name: 'invoke-unknown-method',
    phase: 2,
    wrong: block('setOperationData({ instance: "abc" }) invokeObjectMethod("toUperCase")'),
    code: 'operation-data-type',
    right: block(
      'getControllerInstance("LabelController") setOperationData({ instance: $operationdata.controllerInstance }) invokeObjectMethod("detach")'
    ),
  },
  {
    name: 'loadJson-invalid',
    phase: 2,
    wrong: block('loadJson("./bad.json")'),
    code: 'refused-value',
    right: block('loadJson("./d.json")'),
  },
  {
    name: 'reparent-child',
    phase: 2,
    wrong: block('selectElement("#form") reparentElement("#name")'),
    code: 'refused-value',
    right: block('selectElement("#form") reparentElement("#a")'),
  },
  {
    name: 'reparent-self',
    phase: 2,
    wrong: block('reparentElement("#a")'),
    code: 'refused-value',
    right: block('reparentElement("#form")'),
  },
  {
    name: 'replaceString-empty',
    phase: 2,
    wrong: block('setOperationData({ textContent: "a" }) replaceString("", "b")'),
    code: 'refused-value',
    right: block('setOperationData({ textContent: "a" }) replaceString("a", "b")'),
  },
  {
    name: 'selectElement-empty',
    phase: 2,
    wrong: block('selectElement("")'),
    code: 'refused-value',
    right: block('selectElement("#b")'),
  },
  {
    name: 'sortArray-of-text',
    phase: 2,
    wrong: block('setOperationData({ arrayData: "abc" }) sortArray()'),
    code: 'operation-data-type',
    right: block('setOperationData({ arrayData: ["b", "a"] }) sortArray()'),
  },
  {
    name: 'regex-param',
    phase: 2,
    wrong:
      'action act(x: string) [ setOperationData({ textContent: "a" }) math([x], "abs") ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") act("abc") ] [ ]\n}\n',
    code: 'refused-value',
    right:
      'action act(x: string) [ setOperationData({ textContent: "a" }) math([x], "abs") ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") act("2") ] [ ]\n}\n',
  },
  // Phase 3
  {
    name: 'globaldata-field',
    phase: 3,
    wrong: block(
      'setData({ "$globaldata.user": { name: "x" } }) setElementText($globaldata.user.nme)'
    ),
    code: 'unknown-field',
    right: block(
      'setData({ "$globaldata.user": { name: "x" } }) setElementText($globaldata.user.name)'
    ),
  },
  {
    name: 'globaldata-in-two-timelines',
    phase: 3,
    wrong: timeline(
      'at 0s..1s [ setData({ "$globaldata.a": 1 }) ] []\nat 1s..2s [ if ($globaldata.b == 1) { log(1) } ] []'
    ),
    code: 'global-data-not-set',
    right: timeline(
      'at 0s..1s [ setData({ "$globaldata.a": 1 }) ] []\nat 1s..2s [ if ($globaldata.a == 1) { log(1) } ] []'
    ),
  },
  {
    name: 'globaldata-never-set',
    phase: 3,
    wrong: block('setElementText($globaldata.scoer)'),
    code: 'global-data-not-set',
    right: block('setData({ "$globaldata.scoer": 1 }) setElementText($globaldata.scoer)'),
  },
  {
    name: 'globaldata-read-before-set',
    phase: 3,
    wrong: block('setElementText($globaldata.late) setData({ "$globaldata.late": 1 })'),
    code: 'global-data-not-set',
    right: block('setData({ "$globaldata.late": 1 }) setElementText($globaldata.late)'),
  },
  {
    name: 'globaldata-type',
    phase: 3,
    wrong: block('setData({ "$globaldata.score": "a" }) setElementText($globaldata.score * 2)'),
    code: 'runtime_operator_operand',
    right: block('setData({ "$globaldata.score": 2 }) setElementText($globaldata.score * 2)'),
  },
  {
    name: 'globaldata-typo',
    phase: 3,
    wrong: block('setData({ "$globaldata.score": 1 }) setElementText($globaldata.scoer)'),
    code: 'global-data-not-set',
    right: block('setData({ "$globaldata.score": 1 }) setElementText($globaldata.score)'),
  },
  {
    name: 'scope-variable-unknown',
    phase: 3,
    wrong: block('log($scope.variables.nope)'),
    code: 'variable-not-set',
    right: block('setVariable("nope", 1) log($scope.variables.nope)'),
  },
  {
    name: 'setVariable-then-typo',
    phase: 3,
    wrong: block('setVariable("total", 1) log($scope.variables.totl)'),
    code: 'variable-not-set',
    right: block('setVariable("total", 1) log($scope.variables.total)'),
  },
  {
    name: 'const-runtime-array',
    phase: 3,
    wrong: beside('action act() [ const l = [1, 2] log($scope.variables.l.foo) ]'),
    code: 'variable-not-set',
    right: beside('action act() [ const l = [1, 2] log(@l) ]'),
  },
  {
    name: 'storage-typo-key',
    phase: 3,
    wrong: block(
      'saveToStorage("scoer", 1, "local") loadFromStorage("score", "local") log($operationdata.loadedValue)'
    ),
    code: 'storage-key-not-saved',
    right: block(
      'saveToStorage("score", 1, "local") loadFromStorage("score", "local") log($operationdata.loadedValue)'
    ),
  },
  {
    name: 'queryParams-field',
    phase: 3,
    wrong: block('getQueryParams({ name: "x" }) log($operationdata.queryParams.nme)'),
    code: 'unknown-field',
    right: block('getQueryParams({ name: "x" }) log($operationdata.queryParams.name)'),
  },
  {
    name: 'clearOpData-unknown',
    phase: 3,
    wrong: block('clearOperationData(["nope"])'),
    code: 'operation-data-not-set',
    right: block('setOperationData({ nope: 1 }) clearOperationData(["nope"])'),
  },
  {
    name: 'removeProps-unknown',
    phase: 3,
    wrong: block('removePropertiesFromOperationData(["nope"])'),
    code: 'operation-data-not-set',
    right: block('setOperationData({ nope: 1 }) removePropertiesFromOperationData(["nope"])'),
  },
  {
    name: 'setGlobalData-unknown',
    phase: 3,
    wrong: block('setGlobalData(["nope"])'),
    code: 'operation-data-not-set',
    right: block('setOperationData({ nope: 1 }) setGlobalData(["nope"])'),
  },
  {
    name: 'startAction-args',
    phase: 3,
    wrong:
      'action act(n: number) [ log(n) ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") requestAction("act") startAction({ m: 1 }) ] [ ]\n}\n',
    code: 'unknown-field',
    right:
      'action act(n: number) [ log(n) ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") requestAction("act") startAction({ n: 1 }) ] [ ]\n}\n',
  },
  {
    name: 'startAction-args-type',
    phase: 3,
    wrong:
      'action act(n: number) [ log(n * 2) ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") requestAction("act") startAction({ n: "x" }) ] [ ]\n}\n',
    code: 'parameter_type',
    right:
      'action act(n: number) [ log(n * 2) ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") requestAction("act") startAction({ n: 2 }) ] [ ]\n}\n',
  },
  // Phase 4
  {
    name: 'args-few',
    phase: 4,
    wrong:
      'on event "my-evt" action onIt(x, y) [ log(x) ]\naction act() [ broadcastEvent([1], "my-evt") ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act()\n}\n',
    code: 'event_argument_count_mismatch',
    right:
      'on event "my-evt" action onIt(x, y) [ log(x) ]\naction act() [ broadcastEvent([1, 2], "my-evt") ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act()\n}\n',
  },
  {
    name: 'args-type',
    phase: 4,
    wrong:
      'on event "my-evt" action onIt(x: number) [ log(x * 2) ]\naction act() [ broadcastEvent(["a"], "my-evt") ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act()\n}\n',
    code: 'parameter_type',
    right:
      'on event "my-evt" action onIt(x: number) [ log(x * 2) ]\naction act() [ broadcastEvent([1], "my-evt") ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act()\n}\n',
  },
  {
    name: 'builtin-args-type',
    phase: 4,
    wrong: block('broadcastEvent(["x"], "timeline-seek-request")'),
    code: 'parameter_type',
    right: block('broadcastEvent([1], "timeline-seek-request")'),
  },
  {
    name: 'builtin-typo',
    phase: 4,
    wrong: block('broadcastEvent([1], "timeline-sek-request")'),
    code: 'event-not-heard',
    right: block('broadcastEvent([1], "timeline-seek-request")'),
  },
  {
    name: 'nobody-listens',
    phase: 4,
    wrong: block('broadcastEvent([1], "my-evnt")'),
    code: 'event-not-heard',
    right: block('broadcastEvent([], "timeline-play-request")'),
  },
  {
    name: 'on-event-topic-unknown',
    phase: 4,
    wrong: beside('on event "timeline-play-request" topic "zzz" action hh() [ log(1) ]'),
    code: 'event-not-sent',
    right: beside('on event "timeline-play-request" action hh() [ log(1) ]'),
  },
  {
    name: 'topic-missing',
    phase: 4,
    wrong:
      'on event "my-evt" topic "zz" action onIt(x) [ log(x) ]\naction act() [ broadcastEvent([1], "my-evt") ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act()\n}\n',
    code: 'event-not-sent',
    right:
      'on event "my-evt" topic "zz" action onIt(x) [ log(x) ]\naction act() [ broadcastEvent([1], "my-evt", "zz") ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act()\n}\n',
  },
  {
    name: 'lang-unknown',
    phase: 4,
    wrong: block('broadcastEvent(["fr-FR"], "language-change")'),
    code: 'unknown-language',
    right: block('broadcastEvent(["en-US"], "language-change")'),
  },
  // Phase 5
  {
    name: 'class-concat-none',
    phase: 5,
    wrong:
      'action act(n: number) [ selectElement("#a") addClass("step-" + n) ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act(7) \n}\n',
    code: 'unknown_css_class',
    right: block('addClass("o" + "n")'),
  },
  {
    name: 'select-attr-none',
    phase: 5,
    wrong: timeline('at 0s..1s [ selectElement("[data-x]") addClass("on") ] []'),
    code: 'selector_not_in_layout',
    right: timeline('at 0s..1s [ selectElement("[title]") addClass("on") ] []'),
  },
  {
    name: 'select-concat-loop',
    phase: 5,
    wrong:
      'action act() [ for (n in [1,2]) { selectElement("#card-" + @@n) addClass("on") } ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act() \n}\n',
    code: 'unknown_css_id_in_selector',
    right:
      'action act() [ for (n in ["a", "b"]) { selectElement("#" + @@n) addClass("on") } ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act() \n}\n',
  },
  {
    name: 'select-concat-none',
    phase: 5,
    wrong:
      'action act(n: number) [ selectElement("#card-" + n) addClass("on") ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act(7) \n}\n',
    code: 'unknown_css_id_in_selector',
    right:
      'action act(n: string) [ selectElement("#" + n) addClass("on") ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s act("a") \n}\n',
  },
  {
    name: 'select-nth-none',
    phase: 5,
    wrong: timeline('at 0s..1s [ selectElement("#ul li:nth-child(5)") addClass("on") ] []'),
    code: 'selector_not_in_layout',
    right: timeline('at 0s..1s [ selectElement("#ul li:nth-child(1)") addClass("on") ] []'),
  },
  {
    name: 'select-tag-none',
    phase: 5,
    wrong: timeline('at 0s..1s [ selectElement("table") addClass("on") ] []'),
    code: 'selector_not_in_layout',
    right: timeline('at 0s..1s [ selectElement("canvas") addClass("on") ] []'),
  },
  {
    name: 'select-wrong-nesting',
    phase: 5,
    wrong: timeline('at 0s..1s [ selectElement("#a > #b") addClass("on") ] []'),
    code: 'selector_not_in_layout',
    right: timeline('at 0s..1s [ selectElement("#stage > #b") addClass("on") ] []'),
  },
  {
    name: 'select-wrong-tag',
    phase: 5,
    wrong: timeline('at 0s..1s [ selectElement("span.box") addClass("on") ] []'),
    code: 'selector_not_in_layout',
    right: timeline('at 0s..1s [ selectElement("div.box") addClass("on") ] []'),
  },
  {
    name: 'selectElement-root-false',
    phase: 5,
    wrong: block('selectElement(".li", true)'),
    code: 'selector_not_in_layout',
    right: block('selectElement("#ul") selectElement(".li", true)'),
  },
  {
    name: 'target-nothing-in-parent',
    phase: 5,
    wrong: timeline('at 0s..1s [ selectElement("#ul .box") addClass("on") ] []'),
    code: 'selector_not_in_layout',
    right: timeline('at 0s..1s [ selectElement("#stage .box") addClass("on") ] []'),
  },
  {
    name: 'stagger-item-type',
    phase: 5,
    wrong: timeline('stagger 200ms ["#a", "#nope"] at 0s for 1s [ selectElement(@@item) ] []'),
    code: 'unknown_css_id_in_selector',
    right: timeline('stagger 200ms ["#a", "#b"] at 0s for 1s [ selectElement(@@item) ] []'),
  },
  {
    name: 'select-eq-none',
    phase: 5,
    wrong: timeline('at 0s..1s [ selectElement("#ul li:eq(3)") addClass("on") ] []'),
    code: 'selector_not_in_layout',
    right: timeline('at 0s..1s [ selectElement("#ul li:eq(0)") addClass("on") ] []'),
  },
  {
    name: 'select-body',
    phase: 5,
    wrong: timeline('at 0s..1s [ selectElement("body") addClass("on") ] []'),
    code: 'selector_not_in_layout',
    right: timeline('at 0s..1s [ selectElement("body .box") addClass("on") ] []'),
  },
  // Phase 6
  {
    name: 'addController-twice',
    phase: 6,
    wrong: block(
      'addController("LabelController","title") addController("LabelController","title")'
    ),
    code: 'controller-added-twice',
    right: block('addController("LabelController","title")'),
  },
  {
    name: 'clear-then-select-child',
    phase: 6,
    wrong: block('selectElement("#ul") clearElement() selectElement(".li") addClass("on")'),
    code: 'element-gone',
    right: block(
      'selectElement("#ul") selectElement(".li") addClass("on") selectElement("#ul") clearElement()'
    ),
  },
  {
    name: 'remove-then-use',
    phase: 6,
    wrong: block('removeElement() addClass("on")'),
    code: 'element-gone',
    right: block('addClass("on") removeElement()'),
  },
  {
    name: 'remove-then-select',
    phase: 6,
    wrong: block('removeElement() selectElement("#a") addClass("on")'),
    code: 'element-gone',
    right: block('removeElement() selectElement("#b") addClass("on")'),
  },
  {
    name: 'output-in-branch',
    phase: 6,
    wrong: beside(
      'action act(v: boolean) [ if (v) { getCurrentTime() } log($operationdata.timestamp) ]'
    ),
    code: 'operation-data-not-set',
    right: beside(
      'action act(v: boolean) [ if (v) { getCurrentTime() log($operationdata.timestamp) } ]'
    ),
  },
  {
    name: 'output-in-loop',
    phase: 6,
    wrong: beside(
      'action act(list: array) [ for (i in list) { getCurrentTime() } log($operationdata.timestamp) ]'
    ),
    code: 'operation-data-not-set',
    right: beside(
      'action act(list: array) [ for (i in list) { getCurrentTime() log($operationdata.timestamp) } ]'
    ),
  },
  {
    name: 'findInArray-item-field',
    phase: 6,
    wrong: block(
      'setOperationData({ arrayData: [{ n: 2 }] }) findInArray("n", 2) log($operationdata.foundItem.m)'
    ),
    code: 'unknown-field',
    right: block(
      'setOperationData({ arrayData: [{ n: 2 }] }) findInArray("n", 2) log($operationdata.foundItem.n)'
    ),
  },
  {
    name: 'getAttributes-chain',
    phase: 6,
    wrong: block('getAttributesFromElement(["title"]) log($operationdata.attributeValues.nope)'),
    code: 'unknown-field',
    right: block('getAttributesFromElement(["title"]) log($operationdata.attributeValues.title)'),
  },
  {
    name: 'getAttributes-none',
    phase: 6,
    wrong: block('getAttributesFromElement(["tilte"]) log($operationdata.attributeValues.tilte)'),
    code: 'unknown-field',
    right: block('getAttributesFromElement(["title"]) log($operationdata.attributeValues.title)'),
  },
  {
    name: 'filterArray-prop-unknown',
    phase: 6,
    wrong: block('setOperationData({ arrayData: [{ n: 2 }] }) filterArray("m", 2)'),
    code: 'unknown-field',
    right: block('setOperationData({ arrayData: [{ n: 2 }] }) filterArray("n", 2)'),
  },
  {
    name: 'sortArray-prop-unknown',
    phase: 6,
    wrong: block('setOperationData({ arrayData: [{ n: 2 }, { n: 1 }] }) sortArray("m")'),
    code: 'unknown-field',
    right: block('setOperationData({ arrayData: [{ n: 2 }, { n: 1 }] }) sortArray("n")'),
  },
  {
    name: 'removeController-never-added',
    phase: 6,
    wrong: block('removeControllerFromElement("LabelController")'),
    code: 'controller-not-added',
    right: block(
      'addController("LabelController", "title") removeControllerFromElement("LabelController")'
    ),
  },
  {
    name: 'getController-never-added',
    phase: 6,
    wrong: block('getControllerFromElement("LabelController")'),
    code: 'controller-not-added',
    right: block(
      'addController("LabelController", "title") getControllerFromElement("LabelController")'
    ),
  },
  {
    name: 'selected-element-string',
    phase: 6,
    wrong: block('const e = $operationdata.selectedElement.nope log(@e)'),
    code: 'unknown-field',
    right: block('const e = $operationdata.selectedElement.length log(@e)'),
  },
  // Phase 7
  {
    name: 'if-always-true',
    phase: 7,
    wrong: block('const n = 3 if (@n > 2) { log(1) } else { log(2) }'),
    code: 'condition-always-same',
    right: block(
      'setData({ "$globaldata.m": 1 }) const n = $globaldata.m if (@n > 2) { log(1) } else { log(2) }'
    ),
  },
  {
    name: 'if-assign-dup',
    phase: 7,
    wrong: block(
      'setData({ "$globaldata.n": 1 }) if ($globaldata.n == 1) { log(1) } else if ($globaldata.n == 1) { log(2) }'
    ),
    code: 'condition-always-same',
    right: block(
      'setData({ "$globaldata.n": 1 }) if ($globaldata.n == 1) { log(1) } else if ($globaldata.n > 1) { log(2) }'
    ),
  },
  {
    name: 'if-formvalue-select',
    phase: 7,
    wrong: block(
      'selectElement("#form") getFormData() if ($operationdata.formData.sel == "z") { log(1) }'
    ),
    code: 'comparison-never-equal',
    right: block(
      'selectElement("#form") getFormData() if ($operationdata.formData.sel == "y") { log(1) }'
    ),
  },
  {
    name: 'if-impossible-range',
    phase: 7,
    wrong: block(
      'setData({ "$globaldata.n": 1 }) if ($globaldata.n > 5 && $globaldata.n < 3) { log(1) }'
    ),
    code: 'condition-always-same',
    right: block(
      'setData({ "$globaldata.n": 1 }) if ($globaldata.n > 1 && $globaldata.n < 3) { log(1) }'
    ),
  },
  {
    name: 'if-string-number',
    phase: 7,
    wrong: block(
      'selectElement("#form") getFormData() if ($operationdata.formData.age == 5) { log(1) }'
    ),
    code: 'comparison-never-equal',
    right: block(
      'selectElement("#form") getFormData() if ($operationdata.formData.age == "5") { log(1) }'
    ),
  },
  {
    name: 'if-type-mismatch',
    phase: 7,
    wrong: block('if ("1" == 1) { log(1) }'),
    code: 'comparison-never-equal',
    right: block('setData({ "$globaldata.n": 1 }) if ($globaldata.n == 1) { log(1) }'),
  },
  {
    name: 'compare-bool-text',
    phase: 7,
    wrong: beside('action act(v: boolean) [ if (v == "true") { log(1) } ]'),
    code: 'comparison-never-equal',
    right: beside('action act(v: boolean) [ if (v == true) { log(1) } ]'),
  },
  {
    name: 'compare-types',
    phase: 7,
    wrong: beside('action act(v: string) [ if (v == 3) { log(1) } ]'),
    code: 'comparison-never-equal',
    right: beside('action act(v: string) [ if (v == "3") { log(1) } ]'),
  },
  {
    name: 'less-than-text',
    phase: 7,
    wrong: beside('action act(v: string) [ if (v < 3) { log(1) } ]'),
    code: 'comparison-never-equal',
    right: beside('action act(v: number) [ if (v < 3) { log(1) } ]'),
  },
  {
    name: 'not-eq-precedence',
    phase: 7,
    wrong: beside('action act(v: number) [ if (!v == 3) { log(1) } ]'),
    code: 'comparison-never-equal',
    right: beside('action act(v: number) [ if (v != 3) { log(1) } ]'),
  },
  {
    name: 'number-format',
    phase: 7,
    wrong: beside('action act(n: number) [ const s = "a" + n if (@s > 3) { log(1) } ]'),
    code: 'comparison-never-equal',
    right: beside('action act(n: number) [ const s = 1 + n if (@s > 3) { log(1) } ]'),
  },
  {
    name: 'param-never-type',
    phase: 7,
    wrong: beside('action act(items) [ for (i in items) { selectElement(@@i) } log(items * 2) ]'),
    code: 'parameter-two-types',
    right: beside('action act(items) [ for (i in items) { selectElement(@@i) } log(items) ]'),
  },
  {
    name: 'param-compared-literal',
    phase: 7,
    wrong:
      'action act(mode: string) [ if (mode == "big") { log(1) } else if (mode == "small") { log(2) } ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") act("bgi") ] [ ]\n}\n',
    code: 'comparison-never-equal',
    right:
      'action act(mode: string) [ if (mode == "big") { log(1) } else if (mode == "small") { log(2) } ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") act("big") ] [ ]\n}\n',
  },
  {
    name: 'form-value-check',
    phase: 7,
    wrong: block('selectElement("#ok") setFormValue("yes")'),
    code: 'refused-value',
    right: block('selectElement("#ok") setFormValue(true)'),
  },
  {
    name: 'form-value-number',
    phase: 7,
    wrong: block('selectElement("#age") setFormValue("abc")'),
    code: 'refused-value',
    right: block('selectElement("#age") setFormValue("5")'),
  },
  {
    name: 'form-value-select',
    phase: 7,
    wrong: block('selectElement("#sel") setFormValue("z")'),
    code: 'refused-value',
    right: block('selectElement("#sel") setFormValue("x")'),
  },
  {
    name: 'div-by-const-zero',
    phase: 7,
    wrong: beside('action act(n: number) [ log(n / 0) ]'),
    code: 'invalid_constant_expression',
    right: beside('action act(n: number) [ log(n / 2) ]'),
  },
  {
    name: 'div-param-zero',
    phase: 7,
    wrong:
      'action act(n: number) [ log(10 / n) ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") act(0) ] [ ]\n}\n',
    code: 'refused-value',
    right:
      'action act(n: number) [ log(10 / n) ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") act(2) ] [ ]\n}\n',
  },
  {
    name: 'mod-zero',
    phase: 7,
    wrong: beside('action act(n: number) [ log(n % 0) ]'),
    code: 'invalid_constant_expression',
    right: beside('action act(n: number) [ log(n % 2) ]'),
  },
  {
    name: 'unreachable-after-break',
    phase: 7,
    wrong:
      'action act() [ for (i in [1,2]) { break log(@@i) } ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") act() ] [ ]\n}\n',
    code: 'unreachable-operation',
    right:
      'action act() [ for (i in [1,2]) { log(@@i) break } ]\ntimeline "main" in "#stage" using raf {\n  at 0s..4s [ selectElement("#a") act() ] [ ]\n}\n',
  },
  {
    name: 'for-empty',
    phase: 7,
    wrong: block('for (i in []) { log(@@i) }'),
    code: 'empty-list',
    right: block('for (i in [1]) { log(@@i) }'),
  },
  {
    name: 'stagger-empty',
    phase: 7,
    wrong: timeline('stagger 200ms [] at 0s for 1s [ log(1) ] []'),
    code: 'empty-list',
    right: timeline('stagger 200ms [1, 2] at 0s for 1s [ log(1) ] []'),
  },
  // Phase 8
  {
    name: 'formatDate-bad-token',
    phase: 8,
    wrong: block('getCurrentTime() formatDate("yyyy-mm-dd")'),
    code: 'refused-value',
    right: block('getCurrentTime() formatDate("YYYY-MM-DD")'),
  },
  {
    name: 'replaceString-bad-regex',
    phase: 8,
    wrong: block('setOperationData({ textContent: "abc" }) replaceString("/(/", "b")'),
    code: 'refused-value',
    right: block('setOperationData({ textContent: "abc" }) replaceString("(", "b")'),
  },
  {
    name: 'validate-min-gt-max',
    phase: 8,
    wrong: block('selectElement("#form") validateForm({ name: { minLength: 5, maxLength: 2 } })'),
    code: 'refused-value',
    right: block('selectElement("#form") validateForm({ name: { minLength: 5, maxLength: 20 } })'),
  },
  {
    name: 'validate-pattern-bad',
    phase: 8,
    wrong: block('selectElement("#form") validateForm({ name: { pattern: "(" } })'),
    code: 'refused-value',
    right: block('selectElement("#form") validateForm({ name: { pattern: "[(]" } })'),
  },
  {
    name: 'content-html-invalid',
    phase: 8,
    wrong: block('setElementContent("<b>bold</i>")'),
    code: 'html-invalid',
    right: block('setElementContent("<b>bold</b>")'),
  },
  {
    name: 'content-script',
    phase: 8,
    wrong: block('setElementContent("<script>x()</script>")'),
    code: 'html-script',
    right: block('setElementContent("<i>x</i>")'),
  },
  {
    name: 'content-dup-id',
    phase: 8,
    wrong: block('setElementContent("<b id=\'b\'>x</b>")'),
    code: 'html-duplicate-id',
    right: block('setElementContent("<b class=\'b\'>x</b>")'),
  },
  {
    name: 'content-in-ul',
    phase: 8,
    wrong: block('selectElement("#ul") setElementContent("<div>x</div>")'),
    code: 'html-invalid',
    right: block('selectElement("#ul") setElementContent("<li>x</li>")'),
  },
  {
    name: 'ctl-position-format',
    phase: 8,
    wrong: timeline(
      'on enter [ selectElement("#a") addController("PositionTextController","{positon}") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
    code: 'refused-value',
    right: timeline(
      'on enter [ selectElement("#a") addController("PositionTextController","{{position}}") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
  },
  {
    name: 'dimension-modifier',
    phase: 8,
    wrong: block('getElementDimensions("+10q")'),
    code: 'refused-value',
    right: block('getElementDimensions("+10h")'),
  },
  // Phase 9
  {
    name: 'attr-aria-typo',
    phase: 9,
    wrong: block('setElementAttributes({ "aria-hiden": "true" })'),
    code: 'refused-value',
    right: block('setElementAttributes({ "aria-hidden": "true" })'),
  },
  {
    name: 'attr-aria-value',
    phase: 9,
    wrong: block('setElementAttributes({ "aria-hidden": "yes" })'),
    code: 'refused-value',
    right: block('setElementAttributes({ "aria-hidden": "true" })'),
  },
  {
    name: 'attr-disabled-false',
    phase: 9,
    wrong: block('selectElement("#btn") setElementAttributes({ disabled: "false" })'),
    code: 'refused-value',
    right: block('selectElement("#btn") setElementAttributes({ disabled: false })'),
  },
  {
    name: 'attr-role-typo',
    phase: 9,
    wrong: block('setElementAttributes({ role: "buton" })'),
    code: 'refused-value',
    right: block('setElementAttributes({ role: "button" })'),
  },
  {
    name: 'attr-unknown-name',
    phase: 9,
    wrong: block('setElementAttributes({ tilte: "x" })'),
    code: 'refused-value',
    right: block('setElementAttributes({ title: "x" })'),
  },
  {
    name: 'ctl-label-attr',
    phase: 9,
    wrong: timeline(
      'on enter [ selectElement("#a") addController("LabelController","title","tilte") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
    code: 'refused-value',
    right: timeline(
      'on enter [ selectElement("#a") addController("LabelController","title","title") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
  },
  {
    name: 'change-on-div',
    phase: 9,
    wrong:
      'init [ on change "#a" run go() ]\naction go() [ log(1) ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s [ log(1) ] []\n}\n',
    code: 'event-not-from-element',
    right:
      'init [ on change "#form" run go() ]\naction go() [ log(1) ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s [ log(1) ] []\n}\n',
  },
  {
    name: 'submit-on-button',
    phase: 9,
    wrong:
      'init [ on submit "#btn" run go() ]\naction go() [ log(1) ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s [ log(1) ] []\n}\n',
    code: 'event-not-from-element',
    right:
      'init [ on submit "#form" run go() ]\naction go() [ log(1) ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s [ log(1) ] []\n}\n',
  },
  {
    name: 'event-other-element',
    phase: 9,
    wrong: beside('init [ on input "#btn" run go() ]\naction go() [ log(1) ]'),
    code: 'event-not-from-element',
    right: beside('init [ on input "#name" run go() ]\naction go() [ log(1) ]'),
  },
  {
    name: 'event-play-on-div',
    phase: 9,
    wrong: beside('init [ on ended "#a" run go() ]\naction go() [ log(1) ]'),
    code: 'event-not-from-element',
    right: beside('init [ on animationend "#a" run go() ]\naction go() [ log(1) ]'),
  },
  {
    name: 'style-css-prop-typo',
    phase: 9,
    wrong: block('setStyle({ "--cc": "red" })'),
    code: 'css-unknown-variable',
    right: block('setStyle({ "--c": "red" })'),
  },
  {
    name: 'style-var-unknown',
    phase: 9,
    wrong: block('setStyle({ color: "var(--nope)" })'),
    code: 'css-unknown-variable',
    right: block('setStyle({ color: "var(--c)" })'),
  },
  {
    name: 'animation-name-missing',
    phase: 9,
    wrong: withFiles({ styles: './s2.css' }),
    code: 'css-unknown-animation',
    file: 's2.css',
    right: withFiles({ styles: './s.css' }),
  },
  {
    name: 'animateWithClass-no-animation',
    phase: 9,
    wrong: block('animateWithClass("notanim")'),
    code: 'css-class-without-animation',
    right: block('animateWithClass("pop")'),
  },
  {
    name: 'layout-mistakes',
    phase: 9,
    wrong: withFiles({ layout: './l2.html' }),
    code: 'html-duplicate-id',
    file: 'l2.html',
    right: withFiles({ layout: './l.html' }),
  },
  {
    name: 'ctl-label-missing-in-lang',
    phase: 9,
    wrong: timeline(
      'on enter [ selectElement("#a") addController("LabelController","only") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
    code: 'translation-missing',
    right: timeline(
      'on enter [ selectElement("#a") addController("LabelController","title") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
  },
  {
    name: 'locale-missing-key-in-de',
    phase: 9,
    wrong: beside('init [ selectElement("#a") addController("LabelController","only") ]'),
    code: 'translation-missing',
    right: beside('init [ selectElement("#a") addController("LabelController","title") ]'),
  },
  {
    name: 'ctl-captions-toggle-no-captions',
    phase: 9,
    wrong: timeline(
      'on enter [ selectElement("#btn") addController("CaptionsToggleController") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
    code: 'captions-missing',
    right: timeline(
      'on enter [ selectElement("#btn") addController("PlayToggleController") ]\non leave [ ]\nat 0s..1s [ log(1) ] []'
    ),
  },
  {
    name: 'click-play-and-pause',
    phase: 9,
    wrong: beside('init [ on click "#btn" play on click "#btn" pause ]\n'),
    code: 'interactions-conflict',
    right: beside('init [ on click "#btn" toggle ]\n'),
  },
  // Phase 11
  {
    name: 'wait-seconds',
    phase: 11,
    wrong: block('wait(2)'),
    code: 'milliseconds-expected',
    right: block('wait(2s)'),
  },
  {
    name: 'ms-vs-s',
    phase: 11,
    wrong: beside('action act() [ selectElement("#a") animate({ opacity: 1 }, 2) ]'),
    code: 'milliseconds-expected',
    right: beside('action act() [ selectElement("#a") animate({ opacity: 1 }, 2s) ]'),
  },
  {
    name: 'key-duplicate',
    phase: 9,
    wrong:
      'init [ on key "a" pause on key "a" play ]\ntimeline "main" in "#stage" using raf {\nat 0s..1s [ log(1) ] []\n}\n',
    code: 'interactions-conflict',
    right: beside('init [ on key "a" toggle ]\n'),
  },
  {
    name: 'click-duplicate',
    phase: 11,
    wrong: beside('init [ on click "#btn" pause on click "#btn" pause ]\n'),
    code: 'interaction-twice',
    right: beside('init [ on click "#btn" pause ]\n'),
  },
  {
    name: 'overlap-same-element',
    phase: 11,
    wrong: timeline(
      'at 0s..2s [ selectElement("#a") addClass("on") ] [ selectElement("#a") removeClass("on") ]\nat 1s..3s [ selectElement("#a") addClass("on") ] [ selectElement("#a") removeClass("on") ]'
    ),
    code: 'class-removed-early',
    right: timeline(
      'at 0s..2s [ selectElement("#a") addClass("on") ] [ selectElement("#a") removeClass("on") ]\nat 2s..3s [ selectElement("#a") addClass("on") ] [ selectElement("#a") removeClass("on") ]'
    ),
  },
  {
    name: 'unused-result',
    phase: 11,
    wrong: beside('action act() [ selectElement("#a") getTextContent() ]'),
    code: 'result-not-used',
    right: beside(
      'action act() [ selectElement("#a") getTextContent() log($operationdata.textContent) ]'
    ),
  },
  {
    name: 'useless-select',
    phase: 11,
    wrong: block('selectElement("#b") selectElement("#a") addClass("on")'),
    code: 'selected-twice',
    right: block('addClass("on")'),
  },
  {
    name: 'empty-event',
    phase: 11,
    wrong: timeline('at 0s..1s [] []'),
    code: 'does-nothing',
    right: timeline('at 0s..1s [ log(1) ] []'),
  },
  {
    name: 'seq-with-unused-endable',
    phase: 11,
    wrong:
      'action act() [ ]\ntimeline "main" in "#stage" using raf {\nsequence { act() for 1s }\n}\n',
    code: 'does-nothing',
    right:
      'action act() [ log(1) ]\ntimeline "main" in "#stage" using raf {\nsequence { act() for 1s }\n}\n',
  },
];
