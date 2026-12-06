import { useRouterState, type AnyRouter, type ParsedLocation } from '@tanstack/react-router';
import { normalizeShopSorting, type User } from '@sytime/shared';
import { endpoint, queryClient } from './api';

/** Keep the displayed page tied to its committed URL while another route loads. */
export function useDisplayedLocation() {
  return useRouterState({
    select: (state) => {
      const match = state.matches.at(-1);
      const pending =
        match &&
        (match.pathname !== state.location.pathname ||
          JSON.stringify(match.search) !== JSON.stringify(state.location.search));
      return pending ? state.resolvedLocation || state.location : state.location;
    },
  });
}

export type Direction = 'forward' | 'back';
export type Scope = 'section' | 'internal';
export type Navigation = {
  direction: Direction;
  section: number;
  returnTo?: string;
  returnIndex?: number;
};
declare module '@tanstack/react-router' {
  interface HistoryState {
    siteNavigation?: Navigation;
    sitePanelTransition?: boolean;
  }
}
const sections = ['index', 'map', 'recipe', 'shops', 'wiki', 'announcements'];
const parents: Record<string, string> = {
  dish: 'recipe',
  shop: 'shops',
  'shop-new': 'shops',
  'wiki-edit': 'wiki',
};
export function pageName(path: string) {
  const clean = path.slice(1).replace(/\.html$/, '');
  if (!clean) return 'index';
  if (clean.startsWith('user/')) return 'user';
  return clean;
}
export function sectionOf(path: string, fallback = 0) {
  const name = pageName(path);
  const index = sections.indexOf(parents[name] || name);
  return index < 0 ? fallback : index;
}
export function navigationFor(
  from: ParsedLocation,
  target: URL,
  scope: Scope,
  back: boolean,
): Navigation {
  const section = sectionOf(
    target.pathname,
    sectionOf(from.pathname, from.state.siteNavigation?.section),
  );
  const fromSection = sectionOf(from.pathname, from.state.siteNavigation?.section);
  const fromName = pageName(from.pathname),
    toName = pageName(target.pathname);
  let direction: Direction = section < fromSection ? 'back' : 'forward';
  if (scope === 'internal') {
    if (back || parents[fromName] === toName) direction = 'back';
    else if (parents[toName] === fromName) direction = 'forward';
  }
  return {
    direction,
    section,
    ...(scope === 'internal' && direction === 'forward' && parents[toName] === fromName
      ? { returnTo: from.href, returnIndex: from.state.__TSR_index }
      : {}),
  };
}

/** Router lifecycle handles history navigation as well as links, after navigation guards. */
export function installNavigation(router: AnyRouter) {
  router.startViewTransition = (commit) => {
    const animate = router.shouldViewTransition;
    router.shouldViewTransition = undefined;
    if (!animate || !document.startViewTransition) return commit();
    const transition = document.startViewTransition(commit);
    // Rapid navigation can skip an animation while its DOM update still succeeds.
    void transition.ready.catch(() => {});
    return transition.updateCallbackDone;
  };
  router.subscribe('onBeforeLoad', ({ fromLocation: from, toLocation: to, pathChanged }) => {
    // Cold visits need a placeholder; subsequent navigation retains the committed page.
    router.options.defaultPendingMs = from ? Infinity : 0;
    const reverse = from && to.state.__TSR_index < from.state.__TSR_index;
    const edge = reverse ? from.state.siteNavigation : to.state.siteNavigation;
    const direction = edge
      ? reverse
        ? edge.direction === 'forward'
          ? 'back'
          : 'forward'
        : edge.direction
      : from && sectionOf(to.pathname) < sectionOf(from.pathname)
        ? 'back'
        : 'forward';
    document.documentElement.dataset.pageDirection = direction;
    const panelChanged =
      !pathChanged &&
      from?.hash !== to.hash &&
      innerWidth < 900 &&
      (to.state.sitePanelTransition || from?.state.sitePanelTransition);
    router.shouldViewTransition =
      !!from &&
      !!(pathChanged || panelChanged) &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  router.subscribe('onBeforeRouteMount', ({ toLocation }) => {
    const name = pageName(toLocation.pathname);
    document.body.dataset.page = name === 'index' ? 'home' : name;
    document.body.dataset.shell = name === 'map' ? 'app' : '';
  });
}

export function savedUser() {
  const cached = queryClient.getQueryData<{ user: User }>(endpoint('/api/user/profile').queryKey);
  if (cached) return cached.user;
  try {
    return JSON.parse(localStorage.getItem('user') || 'null') as User | null;
  } catch {
    return null;
  }
}
export function recipeView(search: Record<string, unknown>) {
  const view =
    search.view ||
    savedUser()?.recipe_default_view ||
    localStorage.getItem('recipeDefaultView') ||
    'daily';
  return ['all', 'reviews', 'weekly', 'daily'].includes(String(view)) ? String(view) : 'daily';
}
export function shopFilters(search: Record<string, string>, user: User | null) {
  const explicitSort = search.sort !== undefined;
  const sorting = normalizeShopSorting(
    explicitSort ? search.sort : user?.shop_default_sort,
    search.order !== undefined ? search.order : explicitSort ? undefined : user?.shop_default_order,
  );
  return {
    ...search,
    type: search.type ?? user?.shop_default_type ?? '',
    ...sorting,
  };
}
export const SHOPS_PAGE_SIZE = 20;
export function shopsPath(filters: Record<string, string>) {
  const page = Math.max(1, Number(filters.page) || 1);
  const params = new URLSearchParams(
    Object.entries(filters)
      .filter(([key, value]) => !!value && key !== 'page' && key !== 'limit')
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  params.set('limit', String(SHOPS_PAGE_SIZE));
  params.set('page', String(page));
  return `/api/shops?${params}`;
}
const SHOP_MAP_KEYS = new Set([
  'type',
  'q',
  'distance_min_m',
  'distance_max_m',
  'walk_min',
  'walk_max',
  'likes_min',
  'likes_max',
  'reviews_min',
  'reviews_max',
  'rating_min',
  'rating_max',
]);
export function shopMapPointsPath(filters: Record<string, string>) {
  const params = new URLSearchParams(
    Object.entries(filters)
      .filter(([key, value]) => !!value && SHOP_MAP_KEYS.has(key))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  const qs = params.toString();
  return qs ? `/api/shops/map-points?${qs}` : '/api/shops/map-points';
}
/** Intent preloading and actual navigation share the same query cache and request. */
export async function preloadPage(name: string, search: Record<string, unknown>) {
  const requests: [string, boolean][] = [];
  if (name === 'recipe') {
    const view = recipeView(search);
    requests.push([
      view === 'all'
        ? '/api/menu' +
          (search.source_id
            ? '?source_id=' + encodeURIComponent(String(search.source_id))
            : '?all=1')
        : view === 'reviews'
          ? '/api/recipes'
          : '/api/menu' +
            (search.source_id ? '?source_id=' + encodeURIComponent(String(search.source_id)) : ''),
      false,
    ]);
  } else if (name === 'dish' && /^[1-9]\d*$/.test(String(search.id))) {
    requests.push([`/api/dishes/${search.id}`, false]);
  } else if (name === 'shops') {
    if (localStorage.getItem('token') && search.sort === undefined)
      await queryClient
        .fetchQuery({ ...endpoint<{ user: User }>('/api/user/profile'), staleTime: 0 })
        .catch(() => undefined);
    requests.push(
      [shopsPath(shopFilters(search as Record<string, string>, savedUser())), true],
      ['/api/shops/meta', true],
    );
  } else if (name === 'shop' && search.id) {
    requests.push([`/api/shops/${search.id}`, true], ['/api/shops/meta', true]);
  } else if (name === 'ticket' && /^[1-9]\d*$/.test(String(search.id))) {
    requests.push([`/api/tickets/${search.id}`, true]);
  } else if (name === 'wiki') {
    requests.push(['/api/wiki', false]);
    if (/^[1-9]\d*$/.test(String(search.id)))
      requests.push([`/api/wiki/entries/${search.id}`, false]);
  } else if (name === 'wiki-edit') {
    requests.push(['/api/wiki', false]);
    if (/^[1-9]\d*$/.test(String(search.id)))
      requests.push([`/api/wiki/entries/${search.id}`, false]);
    if (/^[1-9]\d*$/.test(String(search.submission)) && localStorage.getItem('token'))
      requests.push([`/api/wiki/submissions/${search.submission}`, true]);
  } else if (name === 'announcements') requests.push(['/api/announcements', false]);
  // Query errors remain available to each page's existing retry and error UI.
  await Promise.all(
    requests.map(([path, auth]) => queryClient.prefetchQuery(endpoint(path, auth))),
  );
}
