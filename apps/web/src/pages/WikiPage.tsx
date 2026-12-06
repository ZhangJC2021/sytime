import { atLeast, type User } from '@sytime/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { PersonLink } from '../components/PersonLink';
import { SiteLink } from '../components/SiteLink';
import { WikiMarkdown, WikiDiff } from '../components/WikiMarkdown';
import { ErrorState, Loading, UserLine, UserName, useToast } from '../components/ui';
import { endpoint, formatTime, ApiError } from '../lib/api';
import { useSession } from '../lib/session';
import { useUrlSearch } from '../lib/useUrlSearch';
import { useNavigate } from '@tanstack/react-router';
import './WikiPage.css';

export type WikiFolder = {
  id: number;
  parent_id: number | null;
  name: string;
  position: number;
  count: number;
};
export type WikiItem = {
  id: number;
  folder_id: number | null;
  position: number;
  title: string;
  aliases: string[];
  updated_at: number;
  path: WikiFolder[];
  snippet: string;
};
export type WikiDirectory = {
  home_entry_id?: number | null;
  folders: WikiFolder[];
  entries: WikiItem[];
  recent: WikiItem[];
  total: number;
};
export type WikiEntry = WikiItem & {
  markdown: string;
  sources: string[];
  images: string[];
  summary: string;
  current_revision_id: number;
  manual_locked: number;
  lock_reason: string;
  auto_locked: boolean;
  contributors: (User & { user_id: number })[];
};
export type WikiRevision = {
  id: number;
  title: string;
  markdown: string;
  sources: string[];
  aliases: string[];
  summary: string;
  created_at: number;
  user_id: number;
  auth_source?: 'local' | 'sso';
  real_name?: string;
  username?: string | null;
  nickname: string;
};
export const wikiHref = (id: number) => `/wiki?id=${id}`;
export function WikiPage() {
  const [search, updateSearch] = useUrlSearch();
  const navigate = useNavigate();
  const { user } = useSession();
  const toast = useToast();
  const directory = useQuery(endpoint<WikiDirectory>('/api/wiki', false));
  const isLanding = !search.id && !search.q && !search.folder;
  const homeEntryId = directory.data?.home_entry_id ?? null;
  const activeArticleId =
    search.id || (isLanding && homeEntryId != null ? String(homeEntryId) : undefined);
  const path = `/api/wiki?${new URLSearchParams({ ...(search.q ? { q: search.q } : {}), ...(search.folder ? { folder: search.folder } : {}) })}`;
  const results = useQuery({
    ...endpoint<WikiDirectory>(path, false),
    enabled: !search.id && !!(search.q || search.folder),
  });
  const article = useQuery({
    ...endpoint<{ entry: WikiEntry; previous: WikiItem | null; next: WikiItem | null }>(
      `/api/wiki/entries/${activeArticleId}`,
      false,
    ),
    enabled: !!activeArticleId,
    placeholderData: keepPreviousData,
  });
  const [panel, setPanel] = useState<'tree' | 'outline' | null>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const shellRef = useRef<HTMLElement>(null);
  const treeTriggerRef = useRef<HTMLButtonElement>(null);
  const outlineTriggerRef = useRef<HTMLButtonElement>(null);
  const treeCloseRef = useRef<HTMLButtonElement>(null);
  const outlineCloseRef = useRef<HTMLButtonElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let last = -1;
    const syncDrawerTop = () => {
      const header = document.getElementById('siteHeader');
      if (!header || !shellRef.current) return;
      const bottom = Math.max(0, Math.round(header.getBoundingClientRect().bottom));
      if (bottom !== last) {
        last = bottom;
        shellRef.current.style.setProperty('--wiki-drawer-top', `${bottom}px`);
      }
    };
    syncDrawerTop();
    window.addEventListener('scroll', syncDrawerTop, { passive: true });
    window.addEventListener('resize', syncDrawerTop);
    const header = document.getElementById('siteHeader');
    const ro = header ? new ResizeObserver(syncDrawerTop) : null;
    if (header && ro) ro.observe(header);
    return () => {
      window.removeEventListener('scroll', syncDrawerTop);
      window.removeEventListener('resize', syncDrawerTop);
      ro?.disconnect();
    };
  }, [panel]);

  const closePanel = (restoreFocus = false) => {
    const previous = panel;
    setPanel(null);
    if (restoreFocus) {
      requestAnimationFrame(() => {
        if (previous === 'tree') treeTriggerRef.current?.focus({ preventScroll: true });
        else if (previous === 'outline') outlineTriggerRef.current?.focus({ preventScroll: true });
      });
    }
  };

  useEffect(() => {
    if (!panel) return;
    const currentPanel = panel;
    requestAnimationFrame(() => {
      if (currentPanel === 'tree') treeCloseRef.current?.focus({ preventScroll: true });
      else if (currentPanel === 'outline') outlineCloseRef.current?.focus({ preventScroll: true });
    });
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPanel(null);
        requestAnimationFrame(() => {
          if (currentPanel === 'tree') treeTriggerRef.current?.focus({ preventScroll: true });
          else if (currentPanel === 'outline')
            outlineTriggerRef.current?.focus({ preventScroll: true });
        });
      }
    };
    window.addEventListener('keydown', dismiss);
    return () => {
      window.removeEventListener('keydown', dismiss);
    };
  }, [panel]);

  useEffect(() => {
    if (!mobileSearchOpen) return;
    requestAnimationFrame(() => mobileSearchInputRef.current?.focus());
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileSearchOpen(false);
    };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [mobileSearchOpen]);

  const submitWikiSearch = (rawQuery: string, keepFolder = false) => {
    const q = rawQuery.trim();
    setPanel(null);
    setMobileSearchOpen(false);
    void navigate({
      to: '/wiki',
      search: {
        ...(keepFolder && search.folder ? { folder: search.folder } : {}),
        ...(q ? { q } : {}),
      },
    });
  };

  const [outline, setOutline] = useState<{ id: string; title: string; level: number }[]>([]);
  const [active, setActive] = useState('');
  const content = useRef<HTMLElement>(null);
  const current = activeArticleId ? article.data?.entry : undefined;
  useEffect(() => {
    let elements: HTMLElement[] = [];
    const update = () => {
      const top =
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--landing-top')) ||
        100;
      const mobileBar = window.matchMedia('(max-width: 767px)').matches ? 52 : 0;
      const margin =
        parseFloat(
          getComputedStyle(content.current?.closest('.wiki-layout') || document.documentElement)
            .marginTop,
        ) || 0;
      const atEnd = window.scrollY + window.innerHeight >= Math.floor(document.body.scrollHeight);
      const selected = atEnd
        ? elements.at(-1)
        : elements
            .filter((el) => el.getBoundingClientRect().top < top + mobileBar + 0.8 * margin)
            .at(-1);
      setActive(selected?.id || '');
    };
    const refresh = () => {
      elements = Array.from(
        content.current?.querySelectorAll<HTMLElement>(
          '.wiki-markdown h1,.wiki-markdown h2,.wiki-markdown h3,.wiki-markdown h4,.wiki-markdown h5,.wiki-markdown h6',
        ) || [],
      );
      const headings = elements.map((el) => ({
        id: el.id,
        title: Array.from(el.childNodes)
          .filter((node) => !(node instanceof Element && node.classList.contains('headerlink')))
          .map((node) => node.textContent)
          .join(''),
        level: Number(el.tagName[1]),
      }));
      setOutline((previous) =>
        JSON.stringify(previous) === JSON.stringify(headings) ? previous : headings,
      );
      update();
    };
    refresh();
    const observer = new MutationObserver(refresh);
    if (content.current)
      observer.observe(content.current, { childList: true, subtree: true, characterData: true });
    const resize = new ResizeObserver(update);
    if (content.current) resize.observe(content.current);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update);
    };
  }, [current, search.revision, search.history]);
  const outlineLinks = outline.length ? (
    <WikiOutline
      headings={outline}
      active={active}
      close={() => closePanel(false)}
      closeRef={outlineCloseRef}
    />
  ) : null;
  return (
    <main
      id="main"
      ref={shellRef}
      className="wiki-shell wiki-material"
      data-md-color-primary="indigo"
      dir="ltr"
    >
      <button
        type="button"
        className={`wiki-overlay ${panel ? 'is-open' : ''}`}
        tabIndex={panel ? 0 : -1}
        aria-hidden={!panel}
        aria-label="关闭目录面板"
        onClick={() => closePanel(true)}
      />
      <div className="wiki-mobile-bar" role="region" aria-label="百科快捷导航">
        <div className="wiki-mobile-bar__row">
          <button
            ref={treeTriggerRef}
            type="button"
            className="wiki-mobile-btn"
            aria-expanded={panel === 'tree'}
            aria-controls="wiki-directory"
            onClick={() => {
              setMobileSearchOpen(false);
              setPanel(panel === 'tree' ? null : 'tree');
            }}
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 6.5C10.3 5 7.7 4.5 4.5 4.5v13c3.2 0 5.8.5 7.5 2 1.7-1.5 4.3-2 7.5-2v-13c-3.2 0-5.8.5-7.5 2zM12 6.5v13" />
            </svg>
            <span>百科目录</span>
          </button>
          <div className="wiki-mobile-bar__right">
            <button
              type="button"
              className={`wiki-mobile-btn wiki-mobile-btn--icon ${mobileSearchOpen ? 'is-active' : ''}`}
              aria-expanded={mobileSearchOpen}
              aria-controls="wiki-mobile-search-bar"
              aria-label="搜索百科"
              onClick={() => {
                setPanel(null);
                setMobileSearchOpen((v) => !v);
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="6.5" />
                <path d="M16 16l4.5 4.5" />
              </svg>
              <span>搜索</span>
            </button>
            <button
              ref={outlineTriggerRef}
              type="button"
              hidden={!outline.length}
              className="wiki-mobile-btn wiki-mobile-btn--outline"
              aria-expanded={panel === 'outline'}
              aria-controls="wiki-outline"
              onClick={() => {
                setMobileSearchOpen(false);
                setPanel(panel === 'outline' ? null : 'outline');
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 6h16" />
                <path d="M6 10v8h2" />
                <path d="M6 14h2" />
                <path d="M11 14h9" />
                <path d="M11 18h6" />
              </svg>
              <span>本页大纲</span>
            </button>
          </div>
        </div>
        {mobileSearchOpen && (
          <form
            id="wiki-mobile-search-bar"
            className="wiki-mobile-search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = String(new FormData(e.currentTarget).get('q') || '');
              submitWikiSearch(q, false);
            }}
          >
            <input
              ref={mobileSearchInputRef}
              key={`mobile-${search.q || ''}`}
              type="search"
              name="q"
              className="wiki-mobile-search__input"
              aria-label="搜索词条"
              defaultValue={search.q || ''}
              maxLength={100}
              placeholder="标题、别名、正文或拼音…"
            />
            <button type="submit" className="wiki-mobile-search__submit">
              搜索
            </button>
          </form>
        )}
      </div>
      <div className="md-container wiki-frame">
        <div className="md-main__inner md-grid wiki-layout">
          <aside
            id="wiki-directory"
            className={`md-sidebar md-sidebar--primary wiki-sidebar ${panel === 'tree' ? 'is-open' : ''}`}
          >
            <div className="md-sidebar__scrollwrap">
              <div className="md-sidebar__inner">
                <nav className="md-nav md-nav--primary wiki-tree" aria-label="百科目录">
                  <div className="wiki-drawer-head">
                    <SiteLink
                      className="wiki-drawer-head__brand"
                      href="/wiki"
                      aria-label="校园 Wiki 首页"
                      onClick={() => closePanel(false)}
                    >
                      <img src="/img/brand-lime.svg" width="26" height="26" alt="" />
                      <span>校园 Wiki</span>
                    </SiteLink>
                    <button
                      ref={treeCloseRef}
                      type="button"
                      className="wiki-drawer-close"
                      aria-label="关闭百科目录"
                      onClick={() => closePanel(true)}
                    >
                      ×
                    </button>
                  </div>
                  <form
                    className="wiki-sidebar-search"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const q = String(new FormData(e.currentTarget).get('q') || '');
                      submitWikiSearch(q, false);
                    }}
                  >
                    <input
                      key={`sidebar-${search.q || ''}`}
                      type="search"
                      name="q"
                      className="wiki-sidebar-search__input"
                      aria-label="搜索校园百科"
                      defaultValue={search.q || ''}
                      maxLength={100}
                      placeholder="搜索百科（支持拼音）…"
                    />
                  </form>
                  {atLeast(user?.role, 'student') && (
                    <ul className="md-nav__list wiki-create">
                      <li className="md-nav__item">
                        <SiteLink
                          className="md-nav__link wiki-create__link"
                          href="/wiki-edit"
                          onClick={() => closePanel(false)}
                        >
                          + 新建词条
                        </SiteLink>
                      </li>
                    </ul>
                  )}
                  {directory.isPending ? (
                    <Loading />
                  ) : directory.error ? (
                    <ErrorState error={directory.error} retry={directory.refetch} />
                  ) : (
                    <WikiTree
                      directory={directory.data!}
                      current={current}
                      selectedFolder={search.folder}
                      close={() => closePanel(false)}
                    />
                  )}
                </nav>
              </div>
            </div>
          </aside>
          <aside
            id="wiki-outline"
            hidden={!outline.length}
            className={`md-sidebar md-sidebar--secondary wiki-outline ${panel === 'outline' ? 'is-open' : ''}`}
          >
            <div className="md-sidebar__scrollwrap">
              <div className="md-sidebar__inner">{outlineLinks}</div>
            </div>
          </aside>
          <div className="md-content">
            {current && (
              <nav className="md-path" aria-label="文件夹路径">
                <ol className="md-path__list">
                  <li className="md-path__item">
                    <SiteLink className="md-path__link" href="/wiki">
                      Wiki
                    </SiteLink>
                  </li>
                  {current.path.map((folder) => (
                    <li className="md-path__item" key={folder.id}>
                      <SiteLink className="md-path__link" href={`/wiki?folder=${folder.id}`}>
                        {folder.name}
                      </SiteLink>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
            <article className="md-content__inner md-typeset wiki-content" ref={content}>
              {isLanding && directory.isPending ? (
                <Loading />
              ) : isLanding && directory.error ? (
                <ErrorState error={directory.error} retry={directory.refetch} />
              ) : activeArticleId ? (
                article.isPending ? (
                  <Loading />
                ) : article.error ? (
                  article.error instanceof ApiError && article.error.status === 404 ? (
                    <WikiEmpty
                      title="词条不存在或已被删除"
                      children={<SiteLink href="/wiki">返回 Wiki 首页</SiteLink>}
                    />
                  ) : (
                    <ErrorState error={article.error} retry={article.refetch} />
                  )
                ) : (
                  current && (
                    <>
                      <div className="wiki-title">
                        <div className="wiki-actions">
                          <SiteLink
                            className="md-content__button md-icon"
                            href={`${wikiHref(current.id)}&history=1`}
                            aria-label="修订历史"
                            title="修订历史"
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M13 3a9 9 0 0 0-9 9H1l4 4 4-4H6a7 7 0 1 1 7 7 7 7 0 0 1-5-2l-1.4 1.4A9 9 0 1 0 13 3m-1 4v6l5 3 1-1.7-4-2.3V7z" />
                            </svg>
                          </SiteLink>
                          {atLeast(user?.role, 'student') &&
                            (!current.auto_locked &&
                            (!current.manual_locked || user?.role === 'operator') ? (
                              <SiteLink
                                className="md-content__button md-icon"
                                href={`/wiki-edit?id=${current.id}`}
                                aria-label="编辑此页"
                                title="编辑此页"
                              >
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path d="m20.71 7.04-2.75 2.75-3-3 2.75-2.75a1 1 0 0 1 1.41 0l1.59 1.59a1 1 0 0 1 0 1.41M3 17.25l11.1-11.1 3 3L6 20.25H3z" />
                                </svg>
                              </SiteLink>
                            ) : (
                              <button
                                type="button"
                                className="md-content__button md-icon"
                                aria-label="编辑此页"
                                title="编辑此页"
                                onClick={() => {
                                  const reason =
                                    current.manual_locked && current.auto_locked
                                      ? `暂时无法编辑：词条已手动锁定（${current.lock_reason}），且同时有一条修改正在等待审核`
                                      : current.manual_locked
                                        ? `暂时无法编辑：词条已手动锁定（${current.lock_reason}）`
                                        : '暂时无法编辑：该词条的修改正在审核中，审核完成后即可重新编辑';
                                  toast(reason, 'error');
                                }}
                              >
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path d="m20.71 7.04-2.75 2.75-3-3 2.75-2.75a1 1 0 0 1 1.41 0l1.59 1.59a1 1 0 0 1 0 1.41M3 17.25l11.1-11.1 3 3L6 20.25H3z" />
                                </svg>
                              </button>
                            ))}
                        </div>
                        <h1>{current.title}</h1>
                      </div>
                      {!!current.aliases.length && (
                        <p className="wiki-aliases">别名：{current.aliases.join('、')}</p>
                      )}
                      <p className="wiki-meta">最近审核通过：{formatTime(current.updated_at)}</p>
                      {search.history || search.revision ? (
                        <WikiHistory entry={current} />
                      ) : (
                        <>
                          <WikiMarkdown source={current.markdown} />
                          {!!current.sources.length && (
                            <section className="wiki-sources">
                              <h2>参考来源</h2>
                              <ol>
                                {current.sources.map((url) => (
                                  <li key={url}>
                                    <a href={url} target="_blank" rel="noopener noreferrer">
                                      {url}
                                    </a>
                                  </li>
                                ))}
                              </ol>
                            </section>
                          )}
                          {!!current.contributors.length && (
                            <section className="wiki-contributors">
                              <h2>共同贡献</h2>
                              {current.contributors.map((u) => (
                                <UserLine key={u.user_id} user={{ ...u, id: u.user_id }} />
                              ))}
                            </section>
                          )}
                          {(article.data?.previous || article.data?.next) && (
                            <nav className="wiki-pagination" aria-label="词条翻页">
                              {article.data?.previous ? (
                                <SiteLink href={wikiHref(article.data.previous.id)}>
                                  ← 上一篇 <strong>{article.data.previous.title}</strong>
                                </SiteLink>
                              ) : (
                                <span />
                              )}
                              {article.data?.next && (
                                <SiteLink href={wikiHref(article.data.next.id)}>
                                  下一篇 → <strong>{article.data.next.title}</strong>
                                </SiteLink>
                              )}
                            </nav>
                          )}
                        </>
                      )}
                    </>
                  )
                )
              ) : (
                <>
                  <form
                    className="wiki-search"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const q = String(new FormData(e.currentTarget).get('q') || '');
                      submitWikiSearch(q, true);
                    }}
                  >
                    <label htmlFor="wiki-search">搜索校园百科</label>
                    <div className="row">
                      <input
                        key={search.q || ''}
                        id="wiki-search"
                        name="q"
                        className="input"
                        defaultValue={search.q || ''}
                        maxLength={100}
                        placeholder="标题、别名、正文或拼音…"
                      />
                      <button className="md-button md-button--primary">搜索</button>
                    </div>
                  </form>
                  {search.q || search.folder ? (
                    results.isPending ? (
                      <Loading />
                    ) : results.error ? (
                      <ErrorState error={results.error} retry={results.refetch} />
                    ) : (
                      <section>
                        <div className="row wiki-results-head">
                          <h2>{search.q ? `“${search.q}”的搜索结果` : '目录词条'}</h2>
                          {search.q && (
                            <button
                              className="md-button"
                              onClick={() => updateSearch({ q: undefined })}
                            >
                              清除关键词
                            </button>
                          )}
                        </div>
                        {results.data?.entries.length ? (
                          <WikiList entries={results.data.entries} />
                        ) : (
                          <WikiEmpty
                            title={search.q ? '未找到相关词条' : '空目录'}
                            description={
                              search.q
                                ? '试试其他关键词，或清除关键词浏览目录。'
                                : '这个文件夹还没有公开词条。'
                            }
                            children={<SiteLink href="/wiki">返回 Wiki 首页</SiteLink>}
                          />
                        )}
                      </section>
                    )
                  ) : (
                    <WikiEmpty
                      title="欢迎来到校园 Wiki"
                      description="左侧或顶部目录中可浏览全部词条，也可以直接搜索关键词。"
                    />
                  )}
                </>
              )}
            </article>
          </div>
        </div>
      </div>
    </main>
  );
}
type WikiHeading = { id: string; title: string; level: number };
type WikiOutlineNode = WikiHeading & { children: WikiOutlineNode[] };
function WikiOutline({
  headings,
  active,
  close,
  closeRef,
}: {
  headings: WikiHeading[];
  active: string;
  close: () => void;
  closeRef?: React.RefObject<HTMLButtonElement | null>;
}) {
  const roots: WikiOutlineNode[] = [];
  const stack: WikiOutlineNode[] = [];
  for (const heading of headings) {
    const node = { ...heading, children: [] };
    while (stack.length && stack.at(-1)!.level >= node.level) stack.pop();
    (stack.at(-1)?.children || roots).push(node);
    stack.push(node);
  }
  const activeIndex = headings.findIndex((heading) => heading.id === active);
  const render = (nodes: WikiOutlineNode[]) => (
    <ul className="md-nav__list">
      {nodes.map((node) => (
        <li className="md-nav__item" key={node.id}>
          <a
            className={`md-nav__link ${headings.findIndex((heading) => heading.id === node.id) <= activeIndex ? 'md-nav__link--passed' : ''} ${node.id === active ? 'md-nav__link--active' : ''}`}
            href={`#${node.id}`}
            aria-current={node.id === active ? 'location' : undefined}
            onClick={close}
          >
            <span className="md-ellipsis">{node.title}</span>
          </a>
          {!!node.children.length && (
            <nav className="md-nav" aria-label={node.title}>
              {render(node.children)}
            </nav>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <nav className="md-nav md-nav--secondary" aria-label="本页大纲">
      <div className="wiki-outline-head">
        <span className="md-nav__title">本页大纲</span>
        <button
          ref={closeRef}
          type="button"
          className="wiki-drawer-close"
          aria-label="关闭本页大纲"
          onClick={close}
        >
          ×
        </button>
      </div>
      {render(roots)}
    </nav>
  );
}
function WikiTree({
  directory,
  current,
  selectedFolder,
  close,
}: {
  directory: WikiDirectory;
  current?: WikiEntry;
  selectedFolder?: string;
  close: () => void;
}) {
  const selectedIds = current?.path.map((folder) => folder.id) || [];
  let selected = directory.folders.find((folder) => String(folder.id) === selectedFolder);
  while (selected) {
    selectedIds.unshift(selected.id);
    selected = directory.folders.find((folder) => folder.id === selected?.parent_id);
  }
  const selectedPath = [...new Set(selectedIds)].join(':');
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set(selectedIds));
  useEffect(() => {
    if (!selectedPath) return;
    setExpanded((previous) => {
      const ids = selectedPath.split(':').map(Number);
      if (ids.every((id) => previous.has(id))) return previous;
      return new Set([...previous, ...ids]);
    });
  }, [selectedPath, current?.id]);
  const toggleFolder = (id: number) =>
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const render = (f: WikiFolder, level = 1) => {
    const selected = selectedIds.includes(f.id);
    const children = directory.folders.filter((sub) => sub.parent_id === f.id);
    const entries = directory.entries.filter((entry) => entry.folder_id === f.id);
    const nested = !!(children.length || entries.length);
    const toggle = `wiki-folder-${f.id}`;
    return (
      <li
        className={`md-nav__item ${nested ? 'md-nav__item--nested' : ''} ${selected ? 'md-nav__item--active' : ''}`}
        key={f.id}
      >
        {nested && (
          <input
            type="checkbox"
            className="md-nav__toggle md-toggle"
            id={toggle}
            checked={expanded.has(f.id)}
            onChange={() => toggleFolder(f.id)}
          />
        )}
        <div className="md-nav__link md-nav__container">
          {nested ? (
            <button
              type="button"
              className="md-nav__link wiki-folder-toggle"
              aria-expanded={expanded.has(f.id)}
              aria-controls={`${toggle}-items`}
              onClick={() => toggleFolder(f.id)}
            >
              <span className="md-ellipsis">{f.name}</span>
              <span className="md-nav__icon md-icon" />
            </button>
          ) : (
            <SiteLink
              className="md-nav__link"
              href={`/wiki?folder=${f.id}`}
              aria-current={selectedFolder === String(f.id) ? 'page' : undefined}
              onClick={close}
            >
              <span className="md-ellipsis">{f.name}</span>
            </SiteLink>
          )}
        </div>
        {nested && (
          <nav className="md-nav" aria-label={f.name} id={`${toggle}-items`} data-md-level={level}>
            <label className="md-nav__title" htmlFor={toggle}>
              <span className="md-nav__icon md-icon" />
              {f.name}
            </label>
            <ul className="md-nav__list">
              {entries.map((entry) => (
                <li className="md-nav__item" key={entry.id}>
                  <SiteLink
                    className={`md-nav__link ${current?.id === entry.id ? 'md-nav__link--active' : ''}`}
                    href={wikiHref(entry.id)}
                    aria-current={current?.id === entry.id ? 'page' : undefined}
                    onClick={close}
                  >
                    <span className="md-ellipsis">{entry.title}</span>
                  </SiteLink>
                </li>
              ))}
              {children.map((child) => render(child, level + 1))}
            </ul>
          </nav>
        )}
      </li>
    );
  };
  const rootEntries = directory.entries.filter((entry) => entry.folder_id == null);
  return (
    <ul className="md-nav__list">
      {rootEntries.map((entry) => (
        <li className="md-nav__item" key={`entry-${entry.id}`}>
          <SiteLink
            className={`md-nav__link ${current?.id === entry.id ? 'md-nav__link--active' : ''}`}
            href={wikiHref(entry.id)}
            aria-current={current?.id === entry.id ? 'page' : undefined}
            onClick={close}
          >
            <span className="md-ellipsis">{entry.title}</span>
          </SiteLink>
        </li>
      ))}
      {directory.folders.filter((folder) => !folder.parent_id).map((folder) => render(folder))}
    </ul>
  );
}
function WikiEmpty({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="wiki-empty">
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {children && <p>{children}</p>}
    </section>
  );
}
function WikiList({ entries }: { entries: WikiItem[] }) {
  return (
    <div className="wiki-list">
      {entries.map((e) => (
        <article key={e.id}>
          <SiteLink href={wikiHref(e.id)}>
            <h3>{e.title}</h3>
          </SiteLink>
          <small>{e.path.length ? e.path.map((f) => f.name).join(' / ') : '根目录'}</small>
          <p>{e.snippet}</p>
        </article>
      ))}
    </div>
  );
}
export function WikiHistory({ entry }: { entry: WikiEntry }) {
  const [search] = useUrlSearch();
  const history = useQuery(
    endpoint<{ revisions: WikiRevision[] }>(`/api/wiki/entries/${entry.id}/history`, false),
  );
  const snapshot = useQuery({
    ...endpoint<{ revision: WikiRevision }>(
      `/api/wiki/entries/${entry.id}/revisions/${search.revision}`,
      false,
    ),
    enabled: !!search.revision,
  });
  const previousId =
    history.data?.revisions[
      history.data.revisions.findIndex((r) => String(r.id) === search.revision) + 1
    ]?.id;
  const previous = useQuery({
    ...endpoint<{ revision: WikiRevision }>(
      `/api/wiki/entries/${entry.id}/revisions/${previousId}`,
      false,
    ),
    enabled: !!search.revision && !!previousId,
  });
  return (
    <section className="wiki-history">
      <div className="row">
        <h2>修订历史</h2>
        <SiteLink href={wikiHref(entry.id)}>返回当前词条</SiteLink>
      </div>
      {history.isPending ? (
        <Loading />
      ) : history.error ? (
        <ErrorState error={history.error} retry={history.refetch} />
      ) : (
        <ol>
          {history.data?.revisions.map((r) => (
            <li key={r.id}>
              <SiteLink href={`${wikiHref(entry.id)}&revision=${r.id}`}>
                版本 #{r.id} · {formatTime(r.created_at)}
              </SiteLink>
              <p>
                <PersonLink id={r.user_id} username={r.username} className="user-link-plain">
                  <UserName user={r} />
                </PersonLink>{' '}
                · {r.summary}
              </p>
            </li>
          ))}
        </ol>
      )}
      {search.revision &&
        (snapshot.isPending ? (
          <Loading />
        ) : snapshot.error ? (
          <ErrorState error={snapshot.error} retry={snapshot.refetch} />
        ) : (
          <>
            <h2>历史公开快照 · #{snapshot.data!.revision.id}</h2>
            <p className="callout">
              你正在阅读历史版本。<SiteLink href={wikiHref(entry.id)}>查看最新公开版本</SiteLink>
            </p>
            <h3>{snapshot.data!.revision.title}</h3>
            {!!snapshot.data!.revision.aliases.length && (
              <p>别名：{snapshot.data!.revision.aliases.join('、')}</p>
            )}
            <WikiMarkdown source={snapshot.data!.revision.markdown} />
            {!!snapshot.data!.revision.sources.length && (
              <section className="wiki-sources">
                <h3>该版本的参考来源</h3>
                <ol>
                  {snapshot.data!.revision.sources.map((url) => (
                    <li key={url}>
                      <a href={url} target="_blank" rel="noopener noreferrer">
                        {url}
                      </a>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            <h3>与上一公开版本的文字差异</h3>
            {previous.isPending && previousId ? (
              <Loading />
            ) : previous.error ? (
              <ErrorState error={previous.error} retry={previous.refetch} />
            ) : (
              <WikiDiff
                before={previous.data?.revision.markdown || ''}
                after={snapshot.data!.revision.markdown}
              />
            )}
          </>
        ))}
    </section>
  );
}
