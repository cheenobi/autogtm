# @autogtm/app

The workspace in one page: the overview and each product's pages, as the engine renders them, remembering which
was open. Its requirements are [`spec/app/index.md`](../../spec/app/index.md).

| Piece | Does | Checked by |
|---|---|---|
| `spec/app/index.md` | the view: the overview or one of a product's pages, opened and returned from | `model`, `always`, `sometimes`, `replay`, `proof` |
| `workspace.ts` | bundles the demo workspace pages `gtm demo` writes, the same overview and product pages as `prototype/`, as `virtual:workspace` | `test:browser`, `test:deploy` |
| `src/browse.vibe` | the view kept in localStorage, moved by each workspace link followed | `types`, `traces`, `tests` |
| `src/page.ts` | the page a view shows, and the event a link is | `test:browser` |
| `src/App.tsx` | the page shown and its links; a product the workspace no longer has returns to the overview | `types`, lint, `test:browser` |
| `test/drivers/app.ts` | the shell against the spec by journeys, malformed inputs and random walks | `traces` |
| `test/app.test.vibe` | the view read back from its store, and a store that holds no view | `tests` |
| `test/app.browser.test.tsx` | opening a product, a reload, returning home and a missing product, in Chromium | `pnpm test:browser` |
| `deploy/worker.test.ts` | the built app and its pages in local workerd | `pnpm test:deploy` |

| Command | Does |
|---|---|
| `pnpm dev` | the app, with Vite |
| `pnpm typecheck`, `pnpm build` | `vibelang --noEmit`; `vite build` to `dist/` |
| `pnpm test`, `pnpm test:browser`, `pnpm test:deploy` | the tests in Node; the browser tests in Chromium; the deploy in workerd |
