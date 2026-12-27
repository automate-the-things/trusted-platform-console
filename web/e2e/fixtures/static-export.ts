import fs from 'fs';
import path from 'path';
import type { BrowserContext, Locator, Page, Route } from '@playwright/test';

const PLACEHOLDER = '__placeholder__';

const APP_DIR = path.join(__dirname, '..', '..', 'src', 'app');

/** A dynamic route of the app: its parent path and the static pages beside it. */
export interface DynamicRoute {
  /** The URL path above the dynamic segment, e.g. `/devices`. */
  base: string;
  /** The static pages beside the dynamic segment, e.g. `idevid` under `/devices`. */
  siblings: readonly string[];
}

/** The segments directly under `dir` as URL segments, looking through route groups. */
function segments(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (/^\(.*\)$/.test(entry.name)) {
      out.push(...segments(path.join(dir, entry.name)));
    } else {
      out.push(entry.name);
    }
  }
  return out;
}

function walk(dir: string, urlPath: string, routes: DynamicRoute[]): void {
  const names = segments(dir);
  if (names.some((n) => /^\[[^.\]]+\]$/.test(n))) {
    routes.push({ base: urlPath, siblings: names.filter((n) => !n.startsWith('[')) });
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (/^\(.*\)$/.test(entry.name)) {
      // A route group's children are already counted among this path's segments.
      for (const inner of fs.readdirSync(path.join(dir, entry.name), { withFileTypes: true })) {
        if (inner.isDirectory() && !/^\(.*\)$/.test(inner.name)) {
          walk(path.join(dir, entry.name, inner.name), `${urlPath}/${inner.name}`, routes);
        }
      }
    } else {
      walk(path.join(dir, entry.name), `${urlPath}/${entry.name}`, routes);
    }
  }
}

/** Every route of the app whose last segment is dynamic, read from src/app. */
export const DYNAMIC_ROUTES: readonly DynamicRoute[] = (() => {
  const routes: DynamicRoute[] = [];
  walk(APP_DIR, '', routes);
  return routes;
})();

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Serves `base/{id}` from the page exported for `base/__placeholder__`, as
 * the production server does.
 *
 * A dynamic route of the static export is built once, for the id
 * `__placeholder__`, and the client reads the real id from the URL
 * (src/utils/dynamic-route.ts). The production server answers any
 * `base/{id}` with that page. The Next dev server refuses an id that
 * generateStaticParams does not list ("missing param ... required with
 * output: export") when the app's router fetches it. This route answers
 * those fetches with the placeholder's response, so a link or router.push
 * to `base/{id}` lands on the detail page as it does in production. A
 * first visit served this way does not hydrate under the dev server: open
 * a detail page directly with openDetailPage.
 */
export async function servePlaceholderPages(
  target: Page | BrowserContext,
  route: DynamicRoute
): Promise<void> {
  const pattern = new RegExp(`^[a-z]+://[^/]+${escape(route.base)}/([^/?#]+)(/?)([?#].*)?$`);
  await target.route(pattern, async (r: Route) => {
    const match = pattern.exec(r.request().url());
    const id = match ? decodeURIComponent(match[1]) : PLACEHOLDER;
    if (
      !match ||
      id === PLACEHOLDER ||
      route.siblings.includes(id) ||
      r.request().resourceType() === 'document'
    ) {
      await r.fallback();
      return;
    }
    const url = new URL(r.request().url());
    url.pathname = `${route.base}/${PLACEHOLDER}${match[2]}`;
    const response = await r.fetch({ url: url.toString() });
    await r.fulfill({ response });
  });
}

/** servePlaceholderPages for every dynamic route of the app. */
export async function serveAllPlaceholderPages(target: Page | BrowserContext): Promise<void> {
  for (const route of DYNAMIC_ROUTES) {
    await servePlaceholderPages(target, route);
  }
}

/**
 * Opens the detail page `route/{id}` of a dynamic route the way the
 * production server serves it: the page exported for `__placeholder__`,
 * under the real id's URL, and returns once the page has asked the API for
 * that id and had its answer.
 *
 * The Next dev server refuses to render an id that generateStaticParams does
 * not list, so this loads the placeholder page and, once the app has
 * hydrated, moves the URL to the real id with history.pushState, which the
 * app router follows. `hydrated` is a locator the placeholder page shows once
 * it renders, when the page has one; the network going idle is awaited in
 * any case.
 *
 * The placeholder page resolves an empty id and can already show its "not
 * found" or error state before the URL moves. Waiting for the API request
 * whose path holds `id` as a segment makes a caller's assertion describe the
 * page's answer for that id: if the page never asks for it, this times out.
 */
export async function openDetailPage(
  page: Page,
  route: string,
  id: string | number,
  hydrated?: Locator
): Promise<void> {
  const base = route.replace(/\/+$/, '');
  await page.goto(`${base}/${PLACEHOLDER}/`);
  // pushState is only router-integrated once the app has hydrated: React
  // marks the elements it has hydrated with its fiber key, and the app
  // router then replaces the browser's own history.pushState with its
  // wrapper in an effect.
  if (hydrated) await hydrated.waitFor();
  await page.waitForFunction(
    () =>
      Object.keys(document.body).some((key) => key.startsWith('__reactFiber')) &&
      !/\[native code\]/.test(Function.prototype.toString.call(window.history.pushState))
  );
  await page.waitForLoadState('networkidle');
  const answered = page.waitForResponse((response) => asksFor(response.url(), String(id)));
  await page.evaluate(
    (url) => window.history.pushState(null, '', url),
    `${base}/${encodeURIComponent(String(id))}/`
  );
  await answered;
}

/** Whether `url` is an API request whose path holds `id` as one segment. */
export function asksFor(url: string, id: string): boolean {
  const { pathname } = new URL(url);
  if (!pathname.startsWith('/api/')) return false;
  return pathname
    .split('/')
    .some((segment) => {
      try {
        return decodeURIComponent(segment) === id;
      } catch {
        return false;
      }
    });
}
