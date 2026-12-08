import { useSyncExternalStore } from 'react';
type Theme = 'auto' | 'light' | 'dark';

function readTheme(value: string | null | undefined): Theme {
  return value === 'light' || value === 'dark' ? value : 'auto';
}

const media = matchMedia('(prefers-color-scheme: dark)');
let theme = readTheme(document.documentElement.dataset.themePreference);
try {
  theme = readTheme(localStorage.getItem('theme'));
} catch {
  // Keep the initial preference when storage is unavailable.
}

const listeners = new Set<() => void>();
function apply() {
  const { dataset } = document.documentElement;
  dataset.themePreference = theme;
  dataset.theme = getResolvedTheme();
  const override = document.querySelector<HTMLMetaElement>('[data-theme-color-override]');
  if (override) {
    override.content = theme === 'dark' ? '#14532D' : '#218653';
    override.media = theme === 'auto' ? 'not all' : 'all';
  }
}

function notify() {
  apply();
  listeners.forEach((listener) => listener());
}

function update(value: Theme) {
  const commit = () => {
    theme = value;
    try {
      localStorage.setItem('theme', value);
    } catch {
      // The chosen theme still applies to the current page.
    }
    notify();
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    commit();
    return;
  }
  document.documentElement.classList.add('theme-transitioning');
  if (document.startViewTransition) {
    const transition = document.startViewTransition(commit);
    void transition.ready.catch(() => {});
    transition.finished
      .catch(() => {})
      .finally(() => document.documentElement.classList.remove('theme-transitioning'));
  } else {
    commit();
    setTimeout(() => document.documentElement.classList.remove('theme-transitioning'), 300);
  }
}
apply();
media.addEventListener('change', () => {
  if (theme === 'auto') notify();
});
window.addEventListener('storage', (e) => {
  if (e.key === 'theme' || e.key === null) {
    theme = readTheme(e.newValue);
    notify();
  }
});

function getResolvedTheme(): 'light' | 'dark' {
  return theme === 'auto' ? (media.matches ? 'dark' : 'light') : theme;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTheme() {
  const preference = useSyncExternalStore(subscribe, () => theme);
  return [preference, update] as const;
}

export function useResolvedTheme(): 'light' | 'dark' {
  return useSyncExternalStore(subscribe, getResolvedTheme);
}
