# Eligius DevTools: build from source

For the reviewers of addons.mozilla.org. The code of the extension is in `packages/devtools/src`; the build bundles and minifies it (WXT, with Vite). Everything that is needed is open source, from npm, at the versions of `pnpm-lock.yaml`.

You need Node.js 24 and pnpm 12.26.0. On Linux, macOS or Windows, in the folder of this file:

```sh
npm install --global pnpm@12.26.0
pnpm install --frozen-lockfile --ignore-scripts --filter @eligian/devtools
pnpm -C packages/devtools run build:firefox
```

The result is in `packages/devtools/dist/firefox-mv3`, with the same files as the package.

- The archive is a part of https://github.com/rolandzwaga/eligian, so the lock file names more packages than this extension uses.
- The build takes one assignment to `innerHTML` out of Preact (`withoutInnerHtml` in `packages/devtools/wxt.config.ts`), which has it for `dangerouslySetInnerHTML`. The extension does not use that: what comes from the page is shown as text only.
