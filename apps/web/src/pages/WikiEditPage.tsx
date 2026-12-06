import MDEditor from '@uiw/react-md-editor/nohighlight';
import * as commands from '@uiw/react-md-editor/commands-cn';
import { atLeast } from '@sytime/shared';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useBlocker, useNavigate } from '@tanstack/react-router';
import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type SVGProps,
} from 'react';
import { SiteLink } from '../components/SiteLink';
import { MAINTENANCE_PRESETS, WikiMarkdown } from '../components/WikiMarkdown';
import { Empty, ErrorState, Loading, Submit } from '../components/ui';
import { api, ApiError, endpoint, queryClient, loginUrl } from '../lib/api';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useUrlSearch } from '../lib/useUrlSearch';
import type { WikiDirectory, WikiEntry, WikiFolder } from './WikiPage';
import './WikiPage.css';

type DraftOriginal = {
  title: string;
  folder_id: string;
  aliases: string;
  markdown: string;
};

type DraftRecord = {
  key: string;
  kind: 'wiki_edit' | 'wiki_create';
  entry_id?: number;
  title: string;
  folder_id: string;
  aliases: string;
  markdown: string;
  images: string[];
  base_revision_id?: number;
  original?: DraftOriginal;
  source_submission_id?: number;
  source_submission_status?: 'rejected' | 'withdrawn';
  source_submission_reason?: string;
  source_submission_reviewed_at?: number | null;
  source_folder_missing?: boolean;
  source_converted_from_deleted?: boolean;
  source_foreign_images_dropped?: boolean;
  source_banner_dismissed?: boolean;
};

type RecoverableSubmissionPayload = {
  title: string;
  aliases: string[];
  markdown: string;
  sources: string[];
  images: string[];
  summary: string;
  folder_id: number | null;
  folder_path: string;
  entry_id: number | null;
  base_revision_id: number | null;
};

type RecoverableSubmission = {
  id: number;
  kind: 'wiki_create' | 'wiki_edit';
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  recoverable: boolean;
  reason: string;
  created_at: number;
  reviewed_at: number | null;
  published_id: number | null;
  entry_id: number | null;
  entry_exists: boolean;
  entry_title: string | null;
  entry_revision_id: number | null;
  entry_auto_locked: boolean;
  entry_manual_locked: boolean;
  entry_lock_reason: string;
  folder_exists: boolean;
  resubmitted: boolean;
  resubmitted_id: number | null;
  owned_images: string[];
  payload: RecoverableSubmissionPayload;
};

type SubmissionNotice = {
  tone: 'info' | 'error';
  text: string;
  linkHref?: string;
  linkLabel?: string;
};

type StoredWorkspace = {
  drafts: Record<string, DraftRecord>;
  commitNote: string;
};

type BatchResponse = {
  id: number;
  entry_id?: number | null;
  published?: boolean;
  count: number;
  message: string;
  submissions: {
    id: number;
    kind: string;
    title: string;
    entry_id: number | null;
    published?: boolean;
  }[];
};

const NEW_ENTRY_TEMPLATE = `## 正文

在这里介绍词条的背景、内容或使用指南。

## 参考资料

<!-- 在这里添加参考资料，例如：- [资料名称](https://example.com)。此模板可自由修改或删除。 -->
`;

function includeSources(markdown: string, sources: string[]) {
  return sources.length
    ? `${markdown}\n\n## 参考资料\n\n${sources.map((url) => `- <${url}>`).join('\n')}`
    : markdown;
}

function entryKey(id: number) {
  return `entry:${id}`;
}

function parseEntryId(key: string): number | null {
  const m = key.match(/^entry:(\d+)$/);
  return m ? Number(m[1]) : null;
}

function entryToOriginal(entry: WikiEntry): DraftOriginal {
  return {
    title: entry.title,
    folder_id: String(entry.folder_id ?? ''),
    aliases: entry.aliases.join('\n'),
    markdown: includeSources(entry.markdown, entry.sources),
  };
}

function entryToDraft(entry: WikiEntry): DraftRecord {
  const original = entryToOriginal(entry);
  return {
    key: entryKey(entry.id),
    kind: 'wiki_edit',
    entry_id: entry.id,
    ...original,
    images: entry.images || [],
    base_revision_id: entry.current_revision_id,
    original,
  };
}

function createNewDraft(folderId = ''): DraftRecord {
  return {
    key: `new:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'wiki_create',
    title: '',
    folder_id: folderId,
    aliases: '',
    markdown: NEW_ENTRY_TEMPLATE,
    images: [],
  };
}

function extractMarkdownImages(markdown: string): string[] {
  const ids: string[] = [];
  for (const match of markdown.matchAll(/!\[[^\]]*\]\(\/api\/wiki\/images\/([a-f0-9-]+)(?:\s+[^)]*)?\)/g)) {
    ids.push(match[1]);
  }
  return ids;
}

function submissionToDraft(sub: RecoverableSubmission, liveEntry?: WikiEntry): DraftRecord {
  const asCreate = sub.kind === 'wiki_create' || !sub.entry_exists || !sub.entry_id;
  const markdownWithSources = includeSources(sub.payload.markdown, sub.payload.sources || []);
  const referencedImages = [
    ...new Set([...(sub.payload.images || []), ...extractMarkdownImages(markdownWithSources)]),
  ];
  const ownedSet = new Set(sub.owned_images || []);
  let images = referencedImages;
  let foreignImagesDropped = false;
  if (sub.kind === 'wiki_edit' && asCreate) {
    images = referencedImages.filter((id) => ownedSet.has(id));
    foreignImagesDropped = referencedImages.some((id) => !ownedSet.has(id));
  }
  const folderMissing = sub.payload.folder_id != null && !sub.folder_exists;
  const folderId = !folderMissing && sub.payload.folder_id != null ? String(sub.payload.folder_id) : '';
  const status: 'rejected' | 'withdrawn' = sub.status === 'withdrawn' ? 'withdrawn' : 'rejected';

  if (asCreate) {
    return {
      key: `sub:${sub.id}`,
      kind: 'wiki_create',
      title: sub.payload.title,
      folder_id: folderId,
      aliases: (sub.payload.aliases || []).join('\n'),
      markdown: markdownWithSources,
      images,
      source_submission_id: sub.id,
      source_submission_status: status,
      source_submission_reason: sub.reason,
      source_submission_reviewed_at: sub.reviewed_at,
      source_folder_missing: folderMissing,
      source_converted_from_deleted: sub.kind === 'wiki_edit',
      source_foreign_images_dropped: foreignImagesDropped,
    };
  }

  return {
    key: entryKey(sub.entry_id!),
    kind: 'wiki_edit',
    entry_id: sub.entry_id!,
    title: sub.payload.title,
    folder_id: folderId,
    aliases: (sub.payload.aliases || []).join('\n'),
    markdown: markdownWithSources,
    images,
    base_revision_id: sub.payload.base_revision_id ?? undefined,
    original: liveEntry ? entryToOriginal(liveEntry) : undefined,
    source_submission_id: sub.id,
    source_submission_status: status,
    source_submission_reason: sub.reason,
    source_submission_reviewed_at: sub.reviewed_at,
    source_folder_missing: folderMissing,
  };
}

function loadDismissedSubmissions(userId: number): Set<number> {
  try {
    const raw = localStorage.getItem(`wiki-dismissed-subs:${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is number => typeof v === 'number' && Number.isInteger(v)));
  } catch {
    return new Set();
  }
}

function saveDismissedSubmissions(userId: number, ids: Set<number>) {
  try {
    const key = `wiki-dismissed-subs:${userId}`;
    if (ids.size === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify([...ids]));
  } catch {
    /* Best effort persistence. */
  }
}

function isDraftDirty(draft: DraftRecord): boolean {
  if (draft.kind === 'wiki_create') {
    return (
      draft.title.trim() !== '' ||
      draft.aliases.trim() !== '' ||
      draft.markdown !== NEW_ENTRY_TEMPLATE ||
      draft.images.length > 0
    );
  }
  if (!draft.original) return true;
  return (
    draft.title !== draft.original.title ||
    draft.folder_id !== draft.original.folder_id ||
    draft.aliases !== draft.original.aliases ||
    draft.markdown !== draft.original.markdown
  );
}

function folderLabel(folders: WikiFolder[], folderId: string): string {
  if (!folderId) return '根目录';
  const target = folders.find((f) => String(f.id) === folderId);
  if (!target) return '根目录';
  const parent = target.parent_id ? folders.find((f) => f.id === target.parent_id) : null;
  return parent ? `${parent.name} / ${target.name}` : target.name;
}

function readLegacyDrafts(userId: number): {
  drafts: Record<string, DraftRecord>;
  commitNote: string;
} {
  const drafts: Record<string, DraftRecord> = {};
  let commitNote = '';
  try {
    const prefix = `wiki-draft:${userId}:`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const suffix = k.slice(prefix.length);
      const saved = JSON.parse(localStorage.getItem(k) || 'null');
      if (!saved || typeof saved !== 'object') continue;
      const { sources, summary, ...fields } = saved;
      const markdown = includeSources(
        typeof fields.markdown === 'string' ? fields.markdown : NEW_ENTRY_TEMPLATE,
        typeof sources === 'string' ? sources.split('\n').filter(Boolean) : [],
      );
      if (typeof summary === 'string' && summary.trim() && !commitNote) commitNote = summary;
      if (suffix === 'new') {
        const key = 'new:legacy';
        drafts[key] = {
          key,
          kind: 'wiki_create',
          title: String(fields.title || ''),
          folder_id: String(fields.folder_id || ''),
          aliases: String(fields.aliases || ''),
          markdown,
          images: Array.isArray(fields.images) ? fields.images : [],
        };
      } else if (/^\d+$/.test(suffix)) {
        const id = Number(suffix);
        const key = entryKey(id);
        drafts[key] = {
          key,
          kind: 'wiki_edit',
          entry_id: id,
          title: String(fields.title || ''),
          folder_id: String(fields.folder_id || ''),
          aliases: String(fields.aliases || ''),
          markdown,
          images: Array.isArray(fields.images) ? fields.images : [],
          base_revision_id:
            typeof fields.base_revision_id === 'number' ? fields.base_revision_id : undefined,
        };
      }
    }
  } catch {
    /* Ignore malformed legacy drafts. */
  }
  return { drafts, commitNote };
}

function pruneMissingEntryDrafts(
  drafts: Record<string, DraftRecord>,
  validEntryIds: Set<number>,
): { drafts: Record<string, DraftRecord>; pruned: boolean } {
  const next: Record<string, DraftRecord> = {};
  let pruned = false;
  for (const [k, d] of Object.entries(drafts)) {
    if (d.kind === 'wiki_edit' && (d.entry_id === undefined || !validEntryIds.has(d.entry_id))) {
      pruned = true;
      continue;
    }
    next[k] = d;
  }
  return { drafts: next, pruned };
}

function loadStoredWorkspace(
  userId: number,
  validEntryIds: Set<number>,
): StoredWorkspace & { pruned: boolean } {
  const storageKey = `wiki-workspace:${userId}`;
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredWorkspace>;
      if (parsed && typeof parsed === 'object' && parsed.drafts) {
        const { drafts, pruned } = pruneMissingEntryDrafts(parsed.drafts, validEntryIds);
        const commitNote = typeof parsed.commitNote === 'string' ? parsed.commitNote : '';
        if (pruned) {
          if (Object.keys(drafts).length === 0 && !commitNote.trim()) {
            localStorage.removeItem(storageKey);
          } else {
            localStorage.setItem(storageKey, JSON.stringify({ drafts, commitNote }));
          }
          clearLegacyDrafts(userId);
        }
        return { drafts, commitNote, pruned };
      }
    }
  } catch {
    /* Fall back to legacy draft migration. */
  }
  const legacy = readLegacyDrafts(userId);
  const { drafts, pruned } = pruneMissingEntryDrafts(legacy.drafts, validEntryIds);
  if (pruned) clearLegacyDrafts(userId);
  return { drafts, commitNote: legacy.commitNote, pruned };
}

function clearLegacyDrafts(userId: number) {
  try {
    const prefix = `wiki-draft:${userId}:`;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* Best effort cleanup. */
  }
}

export function WikiEditPage() {
  const [search] = useUrlSearch();
  const { user } = useSession();
  const directory = useQuery(endpoint<WikiDirectory>('/api/wiki', false));

  if (directory.isPending)
    return (
      <main id="main" className="main container">
        <Loading />
      </main>
    );
  if (!atLeast(user?.role, 'student'))
    return (
      <main id="main" className="main container">
        <Empty
          title="创建与编辑词条需要学生身份"
          description="访客和普通用户可以阅读所有已公开词条。当前设备的编辑草稿会保留。"
          children={<SiteLink href={loginUrl()}>{'通过社盟账号登录'}</SiteLink>}
        />
      </main>
    );
  if (directory.error)
    return (
      <main id="main" className="main container">
        <ErrorState error={directory.error} retry={() => void directory.refetch()} />
        <SiteLink href="/wiki">返回 Wiki 首页</SiteLink>
      </main>
    );
  return (
    <WikiWorkspace
      key={user!.id}
      userId={user!.id}
      isOperator={user?.role === 'operator'}
      directory={directory.data!}
      initialEntryId={search.id && /^[1-9]\d*$/.test(search.id) ? Number(search.id) : null}
      initialSubmissionId={
        search.submission && /^[1-9]\d*$/.test(search.submission) ? Number(search.submission) : null
      }
    />
  );
}

function WikiWorkspace({
  userId,
  isOperator,
  directory,
  initialEntryId,
  initialSubmissionId,
}: {
  userId: number;
  isOperator: boolean;
  directory: WikiDirectory;
  initialEntryId: number | null;
  initialSubmissionId: number | null;
}) {
  const navigate = useNavigate();
  const storageKey = `wiki-workspace:${userId}`;
  const submitDialogTitleId = useId();
  const submitDialogRef = useRef<HTMLDialogElement>(null);

  const validEntryIds = useMemo(
    () => new Set(directory.entries.map((e) => e.id)),
    [directory.entries],
  );

  const initialWorkspace = useMemo(() => {
    const loaded = loadStoredWorkspace(userId, validEntryIds);
    let activeKey: string;
    const drafts = { ...loaded.drafts };
    if (initialEntryId && validEntryIds.has(initialEntryId)) {
      activeKey = entryKey(initialEntryId);
    } else {
      const existingNew = Object.values(drafts).find((d) => d.kind === 'wiki_create');
      if (existingNew) {
        activeKey = existingNew.key;
      } else {
        const fresh = createNewDraft('');
        drafts[fresh.key] = fresh;
        activeKey = fresh.key;
      }
    }
    return {
      drafts,
      commitNote: loaded.commitNote,
      activeKey,
      hadSaved: Object.keys(loaded.drafts).length > 0,
    };
  }, [userId, initialEntryId, validEntryIds]);

  const [drafts, setDrafts] = useState<Record<string, DraftRecord>>(initialWorkspace.drafts);
  const [activeKey, setActiveKey] = useState<string>(initialWorkspace.activeKey);
  const [commitNote, setCommitNote] = useState<string>(initialWorkspace.commitNote);
  const [loadedEntries, setLoadedEntries] = useState<Record<number, WikiEntry>>({});
  const [saved, setSaved] = useState(initialWorkspace.hadSaved);
  const [storageError, setStorageError] = useState(false);
  const [treeFilter, setTreeFilter] = useState('');
  const [treeMode, setTreeMode] = useState<'all' | 'changed'>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const ideRef = useRef<HTMLElement>(null);
  const drawerTriggerRef = useRef<HTMLButtonElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const [showAliases, setShowAliases] = useState(false);
  const [mobileMetaOpen, setMobileMetaOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(() => matchMedia('(max-width: 767px)').matches);
  const [previewMode, setPreviewMode] = useState<'edit' | 'live' | 'preview'>(() =>
    matchMedia('(max-width: 767px)').matches ? 'edit' : 'live',
  );
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const templateMenuRef = useRef<HTMLDivElement>(null);
  const templateMenuId = useId();
  const [selectedForSubmit, setSelectedForSubmit] = useState<Record<string, boolean>>({});
  const [submittedResult, setSubmittedResult] = useState<BatchResponse | null>(null);
  const [uploadsPending, setUploadsPending] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [dismissedSubs, setDismissedSubs] = useState<Set<number>>(() =>
    loadDismissedSubmissions(userId),
  );
  const [rejectedPanelOpen, setRejectedPanelOpen] = useState(true);
  const [pendingOverwrite, setPendingOverwrite] = useState<RecoverableSubmission | null>(null);
  const [submissionNotice, setSubmissionNotice] = useState<SubmissionNotice | null>(null);
  const handledSubmissionRef = useRef<number | null>(null);

  const recoverableQuery = useQuery(
    endpoint<{ submissions: RecoverableSubmission[] }>('/api/wiki/submissions'),
  );
  const requestedSubmissionQuery = useQuery({
    ...endpoint<{ submission: RecoverableSubmission }>(
      `/api/wiki/submissions/${initialSubmissionId}`,
    ),
    enabled: initialSubmissionId !== null,
  });

  useEffect(() => {
    let last = -1;
    const syncDrawerTop = () => {
      const header = document.getElementById('siteHeader');
      if (!header || !ideRef.current) return;
      const bottom = Math.max(0, Math.round(header.getBoundingClientRect().bottom));
      if (bottom !== last) {
        last = bottom;
        ideRef.current.style.setProperty('--wiki-drawer-top', `${bottom}px`);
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
  }, [drawerOpen]);

  useEffect(() => {
    const mq = matchMedia('(max-width: 767px)');
    const onChange = () => {
      setIsCompact(mq.matches);
      setPreviewMode((prev) => (mq.matches && prev === 'live' ? 'edit' : prev));
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    requestAnimationFrame(() => drawerCloseRef.current?.focus({ preventScroll: true }));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpen(false);
        requestAnimationFrame(() => drawerTriggerRef.current?.focus({ preventScroll: true }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const uploadBusy = uploadsPending > 0;
  const activeEntryId = parseEntryId(activeKey);

  const activeEntryQuery = useQuery({
    ...endpoint<{ entry: WikiEntry }>(`/api/wiki/entries/${activeEntryId}`, false),
    enabled: activeEntryId !== null,
    placeholderData: keepPreviousData,
  });

  const fetchedEntry =
    activeEntryId !== null && activeEntryQuery.data?.entry?.id === activeEntryId
      ? activeEntryQuery.data.entry
      : activeEntryId !== null
        ? loadedEntries[activeEntryId]
        : undefined;

  useEffect(() => {
    const entry = activeEntryQuery.data?.entry;
    if (!entry) return;
    setLoadedEntries((prev) =>
      prev[entry.id]?.current_revision_id === entry.current_revision_id &&
      prev[entry.id]?.auto_locked === entry.auto_locked &&
      prev[entry.id]?.manual_locked === entry.manual_locked
        ? prev
        : { ...prev, [entry.id]: entry },
    );
    // Backfill original snapshot for legacy restored drafts so dirty comparison is accurate.
    const k = entryKey(entry.id);
    setDrafts((prev) => {
      const existing = prev[k];
      if (!existing || existing.original) return prev;
      return {
        ...prev,
        [k]: {
          ...existing,
          base_revision_id: existing.base_revision_id ?? entry.current_revision_id,
          original: entryToOriginal(entry),
        },
      };
    });
  }, [activeEntryQuery.data?.entry]);

  // Expand folders containing the active entry (without collapsing user-opened folders).
  const [expanded, setExpanded] = useState<Set<number>>(() => {
    const initial = new Set<number>();
    const activeItem =
      activeEntryId !== null ? directory.entries.find((e) => e.id === activeEntryId) : undefined;
    activeItem?.path.forEach((f) => initial.add(f.id));
    if (!initial.size) {
      directory.folders.filter((f) => !f.parent_id).forEach((f) => initial.add(f.id));
    }
    return initial;
  });

  useEffect(() => {
    if (activeEntryId === null) return;
    const item = directory.entries.find((e) => e.id === activeEntryId);
    if (!item?.path.length) return;
    setExpanded((prev) => {
      if (item.path.every((f) => prev.has(f.id))) return prev;
      const next = new Set(prev);
      item.path.forEach((f) => next.add(f.id));
      return next;
    });
  }, [activeEntryId, directory.entries]);

  const currentDraft: DraftRecord | null = useMemo(() => {
    if (drafts[activeKey]) return drafts[activeKey];
    if (fetchedEntry) return entryToDraft(fetchedEntry);
    return null;
  }, [drafts, activeKey, fetchedEntry]);

  useEffect(() => {
    setDrafts((prev) => {
      const { drafts: cleaned, pruned } = pruneMissingEntryDrafts(prev, validEntryIds);
      return pruned ? cleaned : prev;
    });
  }, [validEntryIds]);

  const dirtyDrafts = useMemo(
    () =>
      Object.values(drafts).filter(
        (d) =>
          isDraftDirty(d) &&
          (d.kind === 'wiki_create' || (d.entry_id !== undefined && validEntryIds.has(d.entry_id))),
      ),
    [drafts, validEntryIds],
  );
  const dirtyKeys = useMemo(() => new Set(dirtyDrafts.map((d) => d.key)), [dirtyDrafts]);

  const dirtyRef = useRef(false);
  dirtyRef.current = dirtyDrafts.length > 0;

  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const loadedRef = useRef(loadedEntries);
  loadedRef.current = loadedEntries;

  // Persist workspace to localStorage whenever dirty drafts or commit note change.
  const persistSkip = useRef(true);
  useEffect(() => {
    if (persistSkip.current) {
      persistSkip.current = false;
      return;
    }
    const persistable: Record<string, DraftRecord> = {};
    for (const d of Object.values(drafts)) {
      if (isDraftDirty(d)) persistable[d.key] = d;
    }
    try {
      if (Object.keys(persistable).length === 0 && !commitNote.trim()) {
        localStorage.removeItem(storageKey);
        clearLegacyDrafts(userId);
        setSaved(false);
      } else {
        localStorage.setItem(storageKey, JSON.stringify({ drafts: persistable, commitNote }));
        clearLegacyDrafts(userId);
        setSaved(true);
      }
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [drafts, commitNote, storageKey, userId]);

  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => dirtyRef.current && next.pathname !== current.pathname,
    enableBeforeUnload: () => dirtyRef.current,
    withResolver: true,
  });
  useEffect(() => {
    if (blocker.status !== 'blocked') return;
    if (window.confirm('还有未提交的编辑内容（草稿已保留在当前设备），确认离开编辑页面？')) {
      blocker.proceed();
    } else {
      blocker.reset();
    }
  }, [blocker]);
  useEffect(() => {
    if (initialEntryId !== null) {
      const target = entryKey(initialEntryId);
      setActiveKey((prev) => (prev === target ? prev : target));
    }
  }, [initialEntryId]);

  const [theme] = useTheme();
  const [systemDark, setSystemDark] = useState(
    () => matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const colorMode = theme === 'dark' || (theme === 'auto' && systemDark) ? 'dark' : 'light';

  useEffect(() => {
    if (!templateMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!templateMenuRef.current?.contains(event.target as Node)) setTemplateMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTemplateMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [templateMenuOpen]);

  // Fallback for Safari light-dismiss when native `closedby` is absent (modern-web-guidance).
  useEffect(() => {
    const dialog = submitDialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      dialog.returnValue = '';
    };
    dialog.addEventListener('close', onClose);
    if ('closedBy' in HTMLDialogElement.prototype) {
      return () => dialog.removeEventListener('close', onClose);
    }
    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('close', onClose);
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  function updateDraftFor(key: string, patch: Partial<DraftRecord>) {
    setDrafts((prev) => {
      let base = prev[key];
      if (!base) {
        const id = parseEntryId(key);
        const loaded = id !== null ? loadedRef.current[id] : undefined;
        if (!loaded) return prev;
        base = entryToDraft(loaded);
      }
      const next = { ...base, ...patch };
      return { ...prev, [key]: next };
    });
  }

  function changeActive(patch: Partial<DraftRecord>) {
    updateDraftFor(activeKey, patch);
  }

  function dismissRecoverable(id: number) {
    setDismissedSubs((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      saveDismissedSubmissions(userId, next);
      return next;
    });
  }

  function restoreSubmission(sub: RecoverableSubmission, { force = false } = {}) {
    setSubmissionNotice(null);
    setPendingOverwrite(null);
    setUploadError('');
    setDrawerOpen(false);
    setDismissedSubs((prev) => {
      if (!prev.has(sub.id)) return prev;
      const next = new Set(prev);
      next.delete(sub.id);
      saveDismissedSubmissions(userId, next);
      return next;
    });

    const isExistingEdit = sub.kind === 'wiki_edit' && sub.entry_exists && sub.entry_id != null;
    if (isExistingEdit) {
      const targetKey = entryKey(sub.entry_id!);
      const existing = draftsRef.current[targetKey];
      if (existing && existing.source_submission_id === sub.id) {
        setActiveKey(targetKey);
        if (existing.source_banner_dismissed) {
          updateDraftFor(targetKey, { source_banner_dismissed: false });
        }
        void navigate({ to: '/wiki-edit', search: { id: String(sub.entry_id) }, replace: true });
        return;
      }
      if (!force && existing && isDraftDirty(existing)) {
        setPendingOverwrite(sub);
        setActiveKey(targetKey);
        void navigate({ to: '/wiki-edit', search: { id: String(sub.entry_id) }, replace: true });
        return;
      }
      const restored = submissionToDraft(sub, loadedRef.current[sub.entry_id!]);
      setDrafts((prev) => {
        const next: Record<string, DraftRecord> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (v.kind === 'wiki_create' && !v.source_submission_id && !isDraftDirty(v)) continue;
          next[k] = v;
        }
        next[restored.key] = restored;
        return next;
      });
      if (sub.payload.summary.trim()) {
        setCommitNote((prev) => (prev.trim() ? prev : sub.payload.summary.trim()));
      }
      setActiveKey(targetKey);
      void navigate({ to: '/wiki-edit', search: { id: String(sub.entry_id) }, replace: true });
      return;
    }

    const targetKey = `sub:${sub.id}`;
    const existing = draftsRef.current[targetKey];
    if (existing) {
      setActiveKey(targetKey);
      if (existing.source_banner_dismissed) {
        updateDraftFor(targetKey, { source_banner_dismissed: false });
      }
      void navigate({ to: '/wiki-edit', search: {}, replace: true });
      return;
    }
    const restored = submissionToDraft(sub);
    setDrafts((prev) => {
      const next: Record<string, DraftRecord> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (v.kind === 'wiki_create' && !v.source_submission_id && !isDraftDirty(v)) continue;
        next[k] = v;
      }
      next[restored.key] = restored;
      return next;
    });
    if (sub.payload.summary.trim() && sub.payload.summary.trim() !== '创建词条') {
      setCommitNote((prev) => (prev.trim() ? prev : sub.payload.summary.trim()));
    }
    if (restored.folder_id) {
      const targetFolder = directory.folders.find((f) => String(f.id) === restored.folder_id);
      if (targetFolder) {
        setExpanded((prev) => {
          const next = new Set(prev);
          next.add(targetFolder.id);
          if (targetFolder.parent_id) next.add(targetFolder.parent_id);
          return next;
        });
      }
    }
    setActiveKey(targetKey);
    void navigate({ to: '/wiki-edit', search: {}, replace: true });
  }

  useEffect(() => {
    if (initialSubmissionId === null) {
      handledSubmissionRef.current = null;
      return;
    }
    if (handledSubmissionRef.current === initialSubmissionId) return;
    if (requestedSubmissionQuery.error) {
      handledSubmissionRef.current = initialSubmissionId;
      setSubmissionNotice({
        tone: 'error',
        text: requestedSubmissionQuery.error.message || '无法加载该申请的内容。',
      });
      void navigate({
        to: '/wiki-edit',
        search: initialEntryId ? { id: String(initialEntryId) } : {},
        replace: true,
      });
      return;
    }
    const sub = requestedSubmissionQuery.data?.submission;
    if (!sub || sub.id !== initialSubmissionId) return;
    handledSubmissionRef.current = initialSubmissionId;
    if (!sub.recoverable) {
      if (sub.status === 'approved') {
        setSubmissionNotice({
          tone: 'info',
          text: `申请 #${sub.id} 已通过审核，无需重新编辑。`,
          linkHref: sub.published_id ? `/wiki?id=${sub.published_id}` : '/wiki',
          linkLabel: '查看已公开词条',
        });
      } else {
        setSubmissionNotice({
          tone: 'info',
          text: `申请 #${sub.id} 仍在待审核状态，如需修改请先撤回申请。`,
          linkHref: `/profile?submission=${sub.id}#submissions`,
          linkLabel: '前往我的申请',
        });
      }
      void navigate({
        to: '/wiki-edit',
        search: initialEntryId ? { id: String(initialEntryId) } : {},
        replace: true,
      });
      return;
    }
    restoreSubmission(sub);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    initialSubmissionId,
    initialEntryId,
    requestedSubmissionQuery.data?.submission,
    requestedSubmissionQuery.error,
  ]);

  function selectFile(key: string) {
    setActiveKey(key);
    setDrawerOpen(false);
    setUploadError('');
    setPendingOverwrite(null);
    const id = parseEntryId(key);
    void navigate({
      to: '/wiki-edit',
      search: id !== null ? { id: String(id) } : {},
      replace: true,
    });
  }

  function handleCreateNew() {
    const folderId = currentDraft?.folder_id ?? '';
    const fresh = createNewDraft(folderId);
    setDrafts((prev) => ({ ...prev, [fresh.key]: fresh }));
    setActiveKey(fresh.key);
    setDrawerOpen(false);
    setUploadError('');
    setTreeMode('all');
    void navigate({ to: '/wiki-edit', search: {}, replace: true });
  }

  function discardFile(key: string) {
    const record = drafts[key];
    if (!record) return;
    const label = record.title.trim() || (record.kind === 'wiki_create' ? '新建词条' : '此词条');
    if (!window.confirm(`放弃对「${label}」的本地更改？`)) return;
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (key === activeKey && record.kind === 'wiki_create') {
      const fallbackEntry = directory.entries[0];
      if (fallbackEntry) {
        selectFile(entryKey(fallbackEntry.id));
      } else {
        const fresh = createNewDraft('');
        setDrafts({ [fresh.key]: fresh });
        setActiveKey(fresh.key);
      }
    }
  }

  function toggleFolder(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const editorRoot = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadSelection = useRef<{ start: number; end: number } | undefined>(undefined);

  const upload = useMutation({
    mutationFn: async ({
      targetKey,
      files,
      start,
      end,
    }: {
      targetKey: string;
      files: File[];
      start: number;
      end: number;
    }) => {
      setUploadError('');
      const errors: string[] = [];
      const validFiles = files.filter((file) => {
        if (
          ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) &&
          file.size > 0 &&
          file.size <= 2 * 1024 * 1024
        )
          return true;
        errors.push(`${file.name}：请选择单张不超过 2 MB 的 JPG、PNG 或 WebP 图片`);
        return false;
      });
      if (!validFiles.length) {
        setUploadError(errors.join('；'));
        return;
      }
      const getRecord = () => {
        const existing = draftsRef.current[targetKey];
        if (existing) return existing;
        const id = parseEntryId(targetKey);
        return id !== null && loadedRef.current[id] ? entryToDraft(loadedRef.current[id]) : null;
      };
      const initialRecord = getRecord();
      if (!initialRecord) return;
      const markers = validFiles.map(() => `<!-- wiki-upload:${crypto.randomUUID()} -->`);
      const before = initialRecord.markdown;
      updateDraftFor(targetKey, {
        markdown: before.slice(0, start) + markers.join('\n') + before.slice(end),
      });
      for (const [index, file] of validFiles.entries()) {
        const marker = markers[index];
        try {
          const form = new FormData();
          form.set('image', file);
          const { id, url } = await api<{ id: string; url: string }>('/api/wiki/images', {
            method: 'POST',
            body: form,
          });
          const alt = file.name.replace(/[[\]\\\r\n]/g, '') || '配图';
          const current = getRecord();
          if (current) {
            updateDraftFor(targetKey, {
              images: [...current.images, id],
              markdown: current.markdown.replace(marker, `![${alt}](${url})`),
            });
          }
        } catch (error) {
          const current = getRecord();
          if (current) {
            updateDraftFor(targetKey, {
              markdown: current.markdown.replace(
                marker,
                index === 0 ? before.slice(start, end) : '',
              ),
            });
          }
          errors.push(`${file.name}：${error instanceof Error ? error.message : '上传失败'}`);
        }
      }
      if (errors.length) setUploadError(errors.join('；'));
    },
    onSettled: () => setUploadsPending((count) => count - 1),
  });

  function insertImages(files: File[], selection?: { start: number; end: number }) {
    if (!files.length || !currentDraft) return;
    setUploadsPending((count) => count + 1);
    const textarea = editorRoot.current?.querySelector('textarea');
    upload.mutate({
      targetKey: activeKey,
      files,
      ...(selection || {
        start: textarea?.selectionStart ?? currentDraft.markdown.length,
        end: textarea?.selectionEnd ?? currentDraft.markdown.length,
      }),
    });
  }

  function insertTemplate(snippet: string, placement: 'top' | 'cursor') {
    if (!currentDraft) return;
    setTemplateMenuOpen(false);
    const md = currentDraft.markdown;
    if (placement === 'top') {
      const next = md.trim() ? `${snippet}\n\n${md.replace(/^\n+/, '')}` : `${snippet}\n`;
      changeActive({ markdown: next });
      return;
    }
    const textarea = editorRoot.current?.querySelector('textarea');
    const start = textarea?.selectionStart ?? md.length;
    const end = textarea?.selectionEnd ?? md.length;
    const before = md.slice(0, start);
    const after = md.slice(end);
    const prefix = before && !before.endsWith('\n') && snippet.includes('\n') ? '\n\n' : '';
    const suffix = after && !after.startsWith('\n') && snippet.includes('\n') ? '\n\n' : '';
    changeActive({ markdown: `${before}${prefix}${snippet}${suffix}${after}` });
    requestAnimationFrame(() => {
      textarea?.focus();
    });
  }

  // Modal submission flow
  const submittableDrafts = useMemo(() => {
    if (dirtyDrafts.length > 0) return dirtyDrafts;
    if (currentDraft && currentDraft.kind === 'wiki_create') return [currentDraft];
    return [];
  }, [dirtyDrafts, currentDraft]);

  const checkedDrafts = useMemo(
    () => submittableDrafts.filter((d) => selectedForSubmit[d.key] !== false),
    [submittableDrafts, selectedForSubmit],
  );

  const needsSummary = checkedDrafts.some((d) => d.kind === 'wiki_edit');

  const draftIssues = useMemo(() => {
    const map: Record<string, string> = {};
    for (const d of submittableDrafts) {
      if (!d.title.trim()) map[d.key] = '请填写词条标题';
      else if (!d.markdown.trim()) map[d.key] = '请填写 Markdown 正文';
      else if (d.kind === 'wiki_edit' && d.entry_id !== undefined) {
        const live = loadedEntries[d.entry_id];
        if (live?.auto_locked) map[d.key] = '词条正在审核，暂时不能编辑';
        else if (live?.manual_locked && !isOperator)
          map[d.key] = `词条已手动锁定：${live.lock_reason}`;
        else if (live && d.base_revision_id && d.base_revision_id !== live.current_revision_id)
          map[d.key] = '公开版本已变化，请先合并最新版本';
      }
    }
    return map;
  }, [submittableDrafts, loadedEntries, isOperator]);

  const hasCheckedIssues = checkedDrafts.some((d) => !!draftIssues[d.key]);

  const submitMutation = useMutation({
    mutationFn: (items: DraftRecord[]) =>
      api<BatchResponse>('/api/wiki/submissions/batch', {
        method: 'POST',
        body: {
          summary: commitNote.trim(),
          changes: items.map((d) => ({
            kind: d.kind,
            ...(d.kind === 'wiki_edit'
              ? { entry_id: d.entry_id, base_revision_id: d.base_revision_id }
              : {}),
            ...(d.source_submission_id ? { source_submission_id: d.source_submission_id } : {}),
            title: d.title,
            folder_id: d.folder_id ? Number(d.folder_id) : null,
            aliases: d.aliases
              .split(/[\n,，]/)
              .map((v) => v.trim())
              .filter(Boolean),
            markdown: d.markdown,
            sources: [],
            images: d.images.filter((id) => d.markdown.includes(`/api/wiki/images/${id}`)),
          })),
        },
      }),
    onSuccess: (data, submittedItems) => {
      const submittedKeys = new Set(submittedItems.map((d) => d.key));
      const remaining: Record<string, DraftRecord> = {};
      for (const [k, v] of Object.entries(draftsRef.current)) {
        if (!submittedKeys.has(k) && isDraftDirty(v)) remaining[k] = v;
      }
      setDrafts(remaining);
      if (Object.keys(remaining).length === 0) {
        dirtyRef.current = false;
        setCommitNote('');
        try {
          localStorage.removeItem(storageKey);
          clearLegacyDrafts(userId);
        } catch {
          /* Best effort cleanup. */
        }
        setSaved(false);
      }
      submitDialogRef.current?.close();
      setSubmittedResult(data);
      void queryClient.invalidateQueries();
    },
  });

  function openSubmitDialog() {
    submitMutation.reset();
    const selection: Record<string, boolean> = {};
    for (const d of submittableDrafts) selection[d.key] = true;
    setSelectedForSubmit(selection);
    submitDialogRef.current?.showModal();
  }

  const activeLocked =
    !!fetchedEntry?.auto_locked || (!!fetchedEntry?.manual_locked && !isOperator);
  const activeStale =
    !!fetchedEntry &&
    !!currentDraft?.base_revision_id &&
    currentDraft.base_revision_id !== fetchedEntry.current_revision_id;

  const conflictId =
    submitMutation.error instanceof ApiError ? submitMutation.error.data.entry_id : null;

  // Build filtered tree data
  const normalizedFilter = treeFilter.trim().toLowerCase();
  const newDraftsList = useMemo(
    () => Object.values(drafts).filter((d) => d.kind === 'wiki_create'),
    [drafts],
  );

  const restoredSubmissionIds = useMemo(
    () =>
      new Set(
        Object.values(drafts)
          .map((d) => d.source_submission_id)
          .filter((id): id is number => typeof id === 'number'),
      ),
    [drafts],
  );

  const actionableSubmissions = useMemo(
    () =>
      (recoverableQuery.data?.submissions || []).filter(
        (s) =>
          s.recoverable &&
          !s.resubmitted &&
          !dismissedSubs.has(s.id) &&
          !restoredSubmissionIds.has(s.id),
      ),
    [recoverableQuery.data?.submissions, dismissedSubs, restoredSubmissionIds],
  );

  const matchingEntrySubmission = useMemo(
    () =>
      activeEntryId !== null
        ? actionableSubmissions.find(
            (s) => s.kind === 'wiki_edit' && s.entry_exists && s.entry_id === activeEntryId,
          ) || null
        : null,
    [actionableSubmissions, activeEntryId],
  );

  const actionableCreateSubmissions = useMemo(
    () =>
      actionableSubmissions.filter(
        (s) => s.kind === 'wiki_create' || (s.kind === 'wiki_edit' && !s.entry_exists),
      ),
    [actionableSubmissions],
  );

  const awaitingRequestedSubmission =
    initialSubmissionId !== null &&
    handledSubmissionRef.current !== initialSubmissionId &&
    requestedSubmissionQuery.isPending;

  const matchesFilter = (title: string, aliases: string[] = []) =>
    !normalizedFilter ||
    title.toLowerCase().includes(normalizedFilter) ||
    aliases.some((a) => a.toLowerCase().includes(normalizedFilter));

  const renderEntryRow = (
    key: string,
    title: string,
    badge: 'new' | 'modified' | null,
    canDiscard: boolean,
  ) => {
    const active = activeKey === key;
    return (
      <li className="wiki-ide-tree__item" key={key}>
        <div className={`wiki-ide-tree__row ${active ? 'is-active' : ''}`}>
          <button
            type="button"
            className="wiki-ide-tree__file"
            aria-current={active ? 'page' : undefined}
            onClick={() => selectFile(key)}
          >
            <span className="wiki-ide-tree__name">{title || '未命名词条'}</span>
            {badge === 'new' && (
              <span className="wiki-ide-badge wiki-ide-badge--new" title="待提交新建">
                新
              </span>
            )}
            {badge === 'modified' && (
              <span className="wiki-ide-badge wiki-ide-badge--mod" title="已修改">
                改
              </span>
            )}
          </button>
          {canDiscard && (
            <button
              type="button"
              className="wiki-ide-tree__discard"
              aria-label={`放弃「${title || '未命名词条'}」的更改`}
              title="放弃更改"
              onClick={() => discardFile(key)}
            >
              ×
            </button>
          )}
        </div>
      </li>
    );
  };

  const renderFolderBranch = (folder: WikiFolder) => {
    const subFolders = directory.folders.filter((f) => f.parent_id === folder.id);
    const folderEntries = directory.entries.filter((e) => e.folder_id === folder.id);
    const folderNewDrafts = newDraftsList.filter((d) => d.folder_id === String(folder.id));

    const visibleEntries = folderEntries.filter((e) => {
      const k = entryKey(e.id);
      if (treeMode === 'changed' && !dirtyKeys.has(k)) return false;
      const title = drafts[k]?.title ?? e.title;
      return matchesFilter(title, e.aliases);
    });
    const visibleNew = folderNewDrafts.filter((d) => {
      if (treeMode === 'changed' && !dirtyKeys.has(d.key)) return false;
      return matchesFilter(d.title || '未命名词条');
    });
    const renderedSubs = subFolders.map((sub) => renderFolderBranch(sub)).filter(Boolean);

    if (
      (normalizedFilter || treeMode === 'changed') &&
      !visibleEntries.length &&
      !visibleNew.length &&
      !renderedSubs.length
    ) {
      return null;
    }

    const isOpen = !!normalizedFilter || treeMode === 'changed' || expanded.has(folder.id);
    const hasChangedInside =
      folderEntries.some((e) => dirtyKeys.has(entryKey(e.id))) ||
      folderNewDrafts.some((d) => dirtyKeys.has(d.key)) ||
      subFolders.some(
        (sub) =>
          directory.entries.some((e) => e.folder_id === sub.id && dirtyKeys.has(entryKey(e.id))) ||
          newDraftsList.some((d) => d.folder_id === String(sub.id) && dirtyKeys.has(d.key)),
      );

    return (
      <li className="wiki-ide-tree__folder" key={`folder-${folder.id}`}>
        <button
          type="button"
          className="wiki-ide-tree__folder-btn"
          aria-expanded={isOpen}
          onClick={() => toggleFolder(folder.id)}
        >
          <span className={`wiki-ide-tree__caret ${isOpen ? 'is-open' : ''}`} aria-hidden="true">
            ▸
          </span>
          <span className="wiki-ide-tree__name">{folder.name}</span>
          {hasChangedInside && <span className="wiki-ide-tree__dot" aria-label="包含未提交更改" />}
        </button>
        {isOpen && (
          <ul className="wiki-ide-tree__list wiki-ide-tree__list--nested">
            {visibleNew.map((d) => renderEntryRow(d.key, d.title, 'new', true))}
            {visibleEntries.map((e) => {
              const k = entryKey(e.id);
              const isDirty = dirtyKeys.has(k);
              return renderEntryRow(
                k,
                drafts[k]?.title || e.title,
                isDirty ? 'modified' : null,
                isDirty,
              );
            })}
            {renderedSubs}
          </ul>
        )}
      </li>
    );
  };

  if (submittedResult) {
    const publishedTarget =
      submittedResult.published && submittedResult.submissions.length === 1
        ? submittedResult.submissions[0].entry_id
        : activeEntryId;
    return (
      <main id="main" className="main container">
        <Empty
          title={submittedResult.message}
          description={
            submittedResult.published
              ? '更改已立即对外公开，并已记录在词条修订历史中。'
              : '审核通过后才会对外公开。你可以在个人中心查看进度或撤回待审核申请。'
          }
          children={
            <div className="row">
              {submittedResult.published ? (
                publishedTarget ? (
                  <SiteLink href={`/wiki?id=${publishedTarget}`}>查看词条</SiteLink>
                ) : null
              ) : (
                <SiteLink href={`/profile?submission=${submittedResult.id}#submissions`}>
                  查看我的申请
                </SiteLink>
              )}
              <SiteLink href={publishedTarget ? `/wiki?id=${publishedTarget}` : '/wiki'}>
                返回 Wiki
              </SiteLink>
              <button type="button" className="btn" onClick={() => setSubmittedResult(null)}>
                继续编辑其他词条
              </button>
            </div>
          }
        />
      </main>
    );
  }

  const rootNewDrafts = newDraftsList.filter(
    (d) =>
      !d.folder_id &&
      (treeMode !== 'changed' || dirtyKeys.has(d.key)) &&
      matchesFilter(d.title || '未命名词条'),
  );
  const rootEntries = directory.entries.filter((e) => {
    if (e.folder_id != null) return false;
    const k = entryKey(e.id);
    if (treeMode === 'changed' && !dirtyKeys.has(k)) return false;
    return matchesFilter(drafts[k]?.title ?? e.title, e.aliases);
  });
  const topFolders = directory.folders
    .filter((f) => !f.parent_id)
    .map((f) => renderFolderBranch(f))
    .filter(Boolean);

  const activeBreadcrumb = currentDraft
    ? `${folderLabel(directory.folders, currentDraft.folder_id)} / ${currentDraft.title.trim() || '未命名词条'}`
    : 'Wiki 编辑器';

  return (
    <main id="main" ref={ideRef} className="wiki-ide">
      <header className="wiki-ide__topbar">
        <div className="wiki-ide__topbar-left">
          <button
            ref={drawerTriggerRef}
            type="button"
            className="btn btn--sm wiki-ide__drawer-btn"
            aria-expanded={drawerOpen}
            aria-controls="wiki-ide-sidebar"
            onClick={() => setDrawerOpen((v) => !v)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                fill="currentColor"
                d="M3 6h18v2H3V6m0 5h18v2H3v-2m0 5h18v2H3v-2z"
              />
            </svg>
            <span>文件目录</span>
            {dirtyDrafts.length + actionableSubmissions.length > 0 && (
              <span className="wiki-ide__drawer-count" aria-hidden="true">
                {dirtyDrafts.length + actionableSubmissions.length}
              </span>
            )}
          </button>
          <SiteLink
            className="wiki-ide__back"
            href={activeEntryId ? `/wiki?id=${activeEntryId}` : '/wiki'}
          >
            ← 返回阅读
          </SiteLink>
          <h1 className="wiki-ide__heading">{activeBreadcrumb}</h1>
          {currentDraft && currentDraft.kind === 'wiki_create' && (
            <span className="wiki-ide-badge wiki-ide-badge--new">新建</span>
          )}
          {currentDraft && currentDraft.kind === 'wiki_edit' && dirtyKeys.has(activeKey) && (
            <span className="wiki-ide-badge wiki-ide-badge--mod">已修改</span>
          )}
        </div>
        <div className="wiki-ide__topbar-right">
          {!isCompact && (
            <span
              role="status"
              className={`wiki-ide__save-status ${storageError ? 'field__error' : ''}`}
            >
              {storageError
                ? '当前设备无法保存草稿，请保留页面后再离开。'
                : saved
                  ? '草稿已自动保存在当前设备'
                  : '编辑内容会自动暂存至当前设备'}
            </span>
          )}
          {dirtyKeys.has(activeKey) && (
            <button
              type="button"
              className="btn btn--sm wiki-ide__discard-btn"
              onClick={() => discardFile(activeKey)}
            >
              放弃当前更改
            </button>
          )}
          <button
            type="button"
            className="btn btn--primary btn--sm wiki-ide__submit-btn"
            disabled={uploadBusy || submittableDrafts.length === 0}
            onClick={openSubmitDialog}
          >
            {isOperator
              ? dirtyDrafts.length > 0
                ? `直接发布 (${dirtyDrafts.length})`
                : '直接发布'
              : dirtyDrafts.length > 0
                ? `提交审核 (${dirtyDrafts.length})`
                : '提交审核'}
          </button>
        </div>
      </header>

      <div className="wiki-ide__body">
        <button
          type="button"
          className={`wiki-ide__backdrop ${drawerOpen ? 'is-open' : ''}`}
          tabIndex={drawerOpen ? 0 : -1}
          aria-hidden={!drawerOpen}
          aria-label="关闭文件目录"
          onClick={() => setDrawerOpen(false)}
        />
        <aside
          id="wiki-ide-sidebar"
          className={`wiki-ide__sidebar ${drawerOpen ? 'is-open' : ''}`}
          aria-label="Wiki 文件目录"
        >
          <div className="wiki-ide__sidebar-head">
            <span className="wiki-ide__sidebar-title">词条目录</span>
            <div className="wiki-ide__sidebar-head-actions">
              <button type="button" className="btn btn--sm" onClick={handleCreateNew}>
                + 新建词条
              </button>
              <button
                ref={drawerCloseRef}
                type="button"
                className="wiki-ide__sidebar-close"
                aria-label="关闭词条目录"
                onClick={() => {
                  setDrawerOpen(false);
                  requestAnimationFrame(() =>
                    drawerTriggerRef.current?.focus({ preventScroll: true }),
                  );
                }}
              >
                ×
              </button>
            </div>
          </div>
          <div className="wiki-ide__sidebar-tools">
            <input
              type="search"
              className="input wiki-ide__filter"
              aria-label="筛选词条"
              placeholder="筛选词条…"
              value={treeFilter}
              onChange={(e) => setTreeFilter(e.target.value)}
            />
            <div className="wiki-ide__tabs" role="tablist" aria-label="目录筛选模式">
              <button
                type="button"
                role="tab"
                aria-selected={treeMode === 'all'}
                className={`wiki-ide__tab ${treeMode === 'all' ? 'is-active' : ''}`}
                onClick={() => setTreeMode('all')}
              >
                全部 ({directory.entries.length + newDraftsList.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={treeMode === 'changed'}
                className={`wiki-ide__tab ${treeMode === 'changed' ? 'is-active' : ''}`}
                onClick={() => setTreeMode('changed')}
              >
                待提交 ({dirtyDrafts.length})
              </button>
            </div>
          </div>
          <nav className="wiki-ide-tree" aria-label="词条列表">
            {treeMode === 'all' &&
              (() => {
                const visibleActionable = actionableSubmissions.filter((s) =>
                  matchesFilter(s.payload.title || '未命名词条', s.payload.aliases),
                );
                if (!visibleActionable.length) return null;
                return (
                  <div className="wiki-ide-rejected">
                    <button
                      type="button"
                      className="wiki-ide-rejected__toggle"
                      aria-expanded={rejectedPanelOpen}
                      onClick={() => setRejectedPanelOpen((v) => !v)}
                    >
                      <span
                        className={`wiki-ide-tree__caret ${rejectedPanelOpen ? 'is-open' : ''}`}
                        aria-hidden="true"
                      >
                        ▸
                      </span>
                      <span className="wiki-ide-rejected__title">已退回草稿</span>
                      <span className="wiki-ide-badge wiki-ide-badge--rejected">
                        {visibleActionable.length}
                      </span>
                    </button>
                    {rejectedPanelOpen && (
                      <ul className="wiki-ide-rejected__list">
                        {visibleActionable.map((sub) => (
                          <li className="wiki-ide-rejected__item" key={sub.id}>
                            <button
                              type="button"
                              className="wiki-ide-rejected__btn"
                              aria-label={`恢复${sub.status === 'rejected' ? '未通过' : '已撤回'}的申请 #${sub.id}「${sub.payload.title || '未命名词条'}」`}
                              onClick={() => restoreSubmission(sub)}
                            >
                              <span className="wiki-ide-rejected__head">
                                <span
                                  className={`wiki-ide-badge ${
                                    sub.status === 'rejected'
                                      ? 'wiki-ide-badge--rejected'
                                      : 'wiki-ide-badge--withdrawn'
                                  }`}
                                >
                                  {sub.status === 'rejected' ? '退回' : '撤回'}
                                </span>
                                <span className="wiki-ide-rejected__name">
                                  {sub.payload.title || '未命名词条'}
                                </span>
                              </span>
                              {sub.reason ? (
                                <span className="wiki-ide-rejected__reason">{sub.reason}</span>
                              ) : sub.kind === 'wiki_edit' && !sub.entry_exists ? (
                                <span className="wiki-ide-rejected__reason">
                                  原词条已删除，将恢复为新词条
                                </span>
                              ) : (
                                <span className="wiki-ide-rejected__reason">
                                  点击恢复草稿继续编辑
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              className="wiki-ide-tree__discard"
                              aria-label={`忽略已退回的申请 #${sub.id}`}
                              title="不再提示（仍可在我的申请中恢复）"
                              onClick={() => dismissRecoverable(sub.id)}
                            >
                              ×
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })()}
            {rootNewDrafts.length === 0 && rootEntries.length === 0 && topFolders.length === 0 ? (
              <p className="wiki-ide-tree__empty">
                {treeMode === 'changed' ? '还没有未提交的更改' : '未找到匹配的词条'}
              </p>
            ) : (
              <ul className="wiki-ide-tree__list">
                {rootNewDrafts.map((d) => renderEntryRow(d.key, d.title, 'new', true))}
                {rootEntries.map((e) => {
                  const k = entryKey(e.id);
                  const isDirty = dirtyKeys.has(k);
                  return renderEntryRow(
                    k,
                    drafts[k]?.title || e.title,
                    isDirty ? 'modified' : null,
                    isDirty,
                  );
                })}
                {topFolders}
              </ul>
            )}
          </nav>
        </aside>

        <section className="wiki-ide__main" aria-label="词条编辑区">
          {awaitingRequestedSubmission ||
          (activeEntryId !== null && activeEntryQuery.isPending && !currentDraft) ? (
            <div className="wiki-ide__state">
              <Loading />
            </div>
          ) : activeEntryId !== null && activeEntryQuery.error && !currentDraft ? (
            <div className="wiki-ide__state">
              <ErrorState
                error={activeEntryQuery.error}
                retry={() => void activeEntryQuery.refetch()}
              />
            </div>
          ) : (
            currentDraft && (
              <>
                {submissionNotice && (
                  <div
                    className={`callout wiki-ide__banner ${
                      submissionNotice.tone === 'error' ? 'wiki-ide__banner--rejected' : ''
                    }`}
                    role={submissionNotice.tone === 'error' ? 'alert' : 'status'}
                  >
                    <div className="wiki-ide__banner-copy">
                      <span>{submissionNotice.text}</span>
                    </div>
                    <div className="wiki-ide__banner-actions">
                      {submissionNotice.linkHref && submissionNotice.linkLabel && (
                        <SiteLink className="btn btn--sm" href={submissionNotice.linkHref}>
                          {submissionNotice.linkLabel}
                        </SiteLink>
                      )}
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => setSubmissionNotice(null)}
                      >
                        关闭
                      </button>
                    </div>
                  </div>
                )}
                {pendingOverwrite && (
                  <div className="callout wiki-ide__banner wiki-ide__banner--warn" role="alert">
                    <div className="wiki-ide__banner-copy">
                      <strong>
                        当前词条已有本地未提交的修改，是否用申请 #{pendingOverwrite.id}{' '}
                        的内容覆盖？
                      </strong>
                      {pendingOverwrite.reason && (
                        <span className="wiki-ide__banner-reason">
                          审核说明：{pendingOverwrite.reason}
                        </span>
                      )}
                    </div>
                    <div className="wiki-ide__banner-actions">
                      <button
                        type="button"
                        className="btn btn--sm btn--primary"
                        onClick={() => restoreSubmission(pendingOverwrite, { force: true })}
                      >
                        用申请 #{pendingOverwrite.id} 覆盖
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => setPendingOverwrite(null)}
                      >
                        保留本地草稿
                      </button>
                    </div>
                  </div>
                )}
                {currentDraft.source_submission_id && !currentDraft.source_banner_dismissed && (
                  <div
                    className={`callout wiki-ide__banner ${
                      currentDraft.source_submission_status === 'rejected'
                        ? 'wiki-ide__banner--rejected'
                        : 'wiki-ide__banner--withdrawn'
                    }`}
                    role="status"
                  >
                    <div className="wiki-ide__banner-copy">
                      <strong>
                        正在重新编辑
                        {currentDraft.source_submission_status === 'rejected'
                          ? '未通过'
                          : '已撤回'}
                        的申请 #{currentDraft.source_submission_id}
                      </strong>
                      {currentDraft.source_submission_reason && (
                        <span className="wiki-ide__banner-reason">
                          审核说明：{currentDraft.source_submission_reason}
                        </span>
                      )}
                      {currentDraft.source_folder_missing && (
                        <span className="wiki-ide__banner-hint">
                          原归属文件夹已被删除，已默认切回根目录，可重新选择。
                        </span>
                      )}
                      {currentDraft.source_converted_from_deleted && (
                        <span className="wiki-ide__banner-hint">
                          原词条已被删除，已将提交内容恢复为新建词条草稿。
                        </span>
                      )}
                      {currentDraft.source_foreign_images_dropped && (
                        <span className="wiki-ide__banner-hint">
                          原词条中由他人上传的配图无法直接复用，如需保留请重新上传。
                        </span>
                      )}
                    </div>
                    <div className="wiki-ide__banner-actions">
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => changeActive({ source_banner_dismissed: true })}
                      >
                        收起说明
                      </button>
                    </div>
                  </div>
                )}
                {activeEntryId !== null &&
                  !dirtyKeys.has(activeKey) &&
                  matchingEntrySubmission &&
                  !pendingOverwrite && (
                    <div
                      className="callout wiki-ide__banner wiki-ide__banner--recover"
                      role="status"
                    >
                      <div className="wiki-ide__banner-copy">
                        <strong>
                          你对此词条的
                          {matchingEntrySubmission.status === 'rejected'
                            ? '修改申请未通过审核'
                            : '修改申请已撤回'}
                          （申请 #{matchingEntrySubmission.id}）
                        </strong>
                        {matchingEntrySubmission.reason && (
                          <span className="wiki-ide__banner-reason">
                            审核说明：{matchingEntrySubmission.reason}
                          </span>
                        )}
                      </div>
                      <div className="wiki-ide__banner-actions">
                        <button
                          type="button"
                          className="btn btn--sm btn--primary"
                          onClick={() => restoreSubmission(matchingEntrySubmission)}
                        >
                          恢复上次草稿
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() => dismissRecoverable(matchingEntrySubmission.id)}
                        >
                          忽略
                        </button>
                      </div>
                    </div>
                  )}
                {activeEntryId === null &&
                  currentDraft.kind === 'wiki_create' &&
                  !currentDraft.source_submission_id &&
                  !isDraftDirty(currentDraft) &&
                  actionableCreateSubmissions.length > 0 &&
                  !pendingOverwrite && (
                    <div
                      className="callout wiki-ide__banner wiki-ide__banner--recover"
                      role="status"
                    >
                      {actionableCreateSubmissions.length === 1 ? (
                        <>
                          <div className="wiki-ide__banner-copy">
                            <strong>
                              你有 1 份
                              {actionableCreateSubmissions[0].status === 'rejected'
                                ? '未通过'
                                : '已撤回'}
                              的新建词条草稿「
                              {actionableCreateSubmissions[0].payload.title || '未命名词条'}」
                            </strong>
                            {actionableCreateSubmissions[0].reason && (
                              <span className="wiki-ide__banner-reason">
                                审核说明：{actionableCreateSubmissions[0].reason}
                              </span>
                            )}
                          </div>
                          <div className="wiki-ide__banner-actions">
                            <button
                              type="button"
                              className="btn btn--sm btn--primary"
                              onClick={() => restoreSubmission(actionableCreateSubmissions[0])}
                            >
                              恢复草稿
                            </button>
                            <button
                              type="button"
                              className="btn btn--sm"
                              onClick={() => dismissRecoverable(actionableCreateSubmissions[0].id)}
                            >
                              忽略
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="wiki-ide__banner-copy">
                            <strong>
                              你有 {actionableCreateSubmissions.length} 份已退回的新建词条草稿可恢复
                            </strong>
                            <span className="wiki-ide__banner-hint">
                              可在左侧「已退回草稿」中选择并恢复原提交内容。
                            </span>
                          </div>
                          <div className="wiki-ide__banner-actions">
                            <button
                              type="button"
                              className="btn btn--sm btn--primary"
                              onClick={() => {
                                setTreeMode('all');
                                setRejectedPanelOpen(true);
                                if (isCompact) setDrawerOpen(true);
                              }}
                            >
                              查看已退回草稿
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                {activeLocked && (
                  <p className="callout wiki-ide__banner" role="status">
                    {fetchedEntry?.manual_locked
                      ? `词条已手动锁定：${fetchedEntry.lock_reason}`
                      : '词条正在审核，暂时不能提交新的修改。'}
                    草稿仍会保留在当前设备。
                  </p>
                )}
                {activeStale && fetchedEntry && (
                  <div className="callout wiki-ide__banner wiki-ide__banner--warn" role="alert">
                    <div className="wiki-ide__banner-copy">
                      <span>公开版本已变化。请先对照最新内容合并草稿，再确认使用最新版本。</span>
                    </div>
                    <div className="wiki-ide__banner-actions">
                      <a
                        className="btn btn--sm"
                        href={`/wiki?id=${fetchedEntry.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        查看最新公开版本 ↗
                      </a>
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() =>
                          changeActive({
                            base_revision_id: fetchedEntry.current_revision_id,
                            original: entryToOriginal(fetchedEntry),
                          })
                        }
                      >
                        已合并，使用最新版本
                      </button>
                    </div>
                  </div>
                )}

                <div className={`wiki-ide__meta ${mobileMetaOpen ? 'is-expanded' : ''}`}>
                  <div className="wiki-ide__meta-field wiki-ide__meta-field--title">
                    <label htmlFor="wiki-entry-title">词条标题</label>
                    <input
                      id="wiki-entry-title"
                      className="input"
                      value={currentDraft.title}
                      required
                      maxLength={100}
                      placeholder="输入词条标题…"
                      onChange={(e) => changeActive({ title: e.target.value })}
                    />
                  </div>
                  <div className="wiki-ide__meta-field wiki-ide__meta-field--folder">
                    <label htmlFor="wiki-entry-folder">归属文件夹</label>
                    <select
                      id="wiki-entry-folder"
                      className="select"
                      value={currentDraft.folder_id}
                      onChange={(e) => changeActive({ folder_id: e.target.value })}
                    >
                      <option value="">根目录（顶层词条）</option>
                      {directory.folders
                        .filter((f) => !f.parent_id)
                        .flatMap((f) => [
                          <option value={f.id} key={f.id}>
                            {f.name}
                          </option>,
                          ...directory.folders
                            .filter((s) => s.parent_id === f.id)
                            .map((s) => (
                              <option value={s.id} key={s.id}>
                                {f.name} / {s.name}
                              </option>
                            )),
                        ])}
                    </select>
                  </div>
                  <div className="wiki-ide__meta-actions" ref={templateMenuRef}>
                    <button
                      type="button"
                      className="btn btn--sm wiki-ide__meta-toggle"
                      aria-expanded={mobileMetaOpen}
                      onClick={() => setMobileMetaOpen((v) => !v)}
                    >
                      <span>
                        归属：{folderLabel(directory.folders, currentDraft.folder_id)}
                      </span>
                      <span aria-hidden="true">{mobileMetaOpen ? '▴' : '▾'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--sm"
                      aria-expanded={templateMenuOpen}
                      aria-controls={templateMenuId}
                      onClick={() => setTemplateMenuOpen((v) => !v)}
                    >
                      插入模板 ▾
                    </button>
                    {templateMenuOpen && (
                      <div
                        id={templateMenuId}
                        className="wiki-template-menu"
                        role="region"
                        aria-label="Wiki 模板列表"
                      >
                        <div className="wiki-template-menu__group">
                          页面质量维护标记（插入页首）
                        </div>
                        <ul className="wiki-template-menu__list">
                          {MAINTENANCE_PRESETS.map((preset) => (
                            <li key={preset.type}>
                              <button
                                type="button"
                                className="wiki-template-menu__item"
                                onClick={() =>
                                  insertTemplate(`::maintenance{type="${preset.type}"}`, 'top')
                                }
                              >
                                <strong>{preset.label}</strong>
                                <small>{preset.title}</small>
                              </button>
                            </li>
                          ))}
                        </ul>
                        <div className="wiki-template-menu__group">
                          常用排版与吐槽（插入光标处）
                        </div>
                        <ul className="wiki-template-menu__list">
                          <li>
                            <button
                              type="button"
                              className="wiki-template-menu__item"
                              onClick={() => insertTemplate('||这里填写吐槽内容||', 'cursor')}
                            >
                              <strong>黑幕吐槽</strong>
                              <small>默认遮盖，悬停或点击后显示（||内容||）</small>
                            </button>
                          </li>
                          <li>
                            <button
                              type="button"
                              className="wiki-template-menu__item"
                              onClick={() => insertTemplate('^[这里填写角标注释内容]', 'cursor')}
                            >
                              <strong>角标注释（行内）</strong>
                              <small>就地编写，自动编号并在文末生成注释（^[内容]）</small>
                            </button>
                          </li>
                          <li>
                            <button
                              type="button"
                              className="wiki-template-menu__item"
                              onClick={() =>
                                insertTemplate('[^1]\n\n[^1]: 这里填写角标注释内容。', 'cursor')
                              }
                            >
                              <strong>角标注释（文末引用）</strong>
                              <small>标准 Markdown 脚注，适合多处引用同一注释</small>
                            </button>
                          </li>
                          <li>
                            <button
                              type="button"
                              className="wiki-template-menu__item"
                              onClick={() =>
                                insertTemplate(
                                  ':::maintenance{type="stub" title="自定义维护说明"}\n这里填写需要协助补充的具体内容。\n:::',
                                  'top',
                                )
                              }
                            >
                              <strong>自定义维护标记块</strong>
                              <small>在页首插入带自定义说明的维护横幅</small>
                            </button>
                          </li>
                          <li>
                            <button
                              type="button"
                              className="wiki-template-menu__item"
                              onClick={() =>
                                insertTemplate(
                                  ':::note{title="提示"}\n这里填写提示内容。\n:::',
                                  'cursor',
                                )
                              }
                            >
                              <strong>信息提示块</strong>
                              <small>用于强调注意事项或小贴士</small>
                            </button>
                          </li>
                          <li>
                            <button
                              type="button"
                              className="wiki-template-menu__item"
                              onClick={() =>
                                insertTemplate(
                                  ':::details{title="展开阅读"}\n这里填写折叠内容。\n:::',
                                  'cursor',
                                )
                              }
                            >
                              <strong>折叠展开块</strong>
                              <small>默认折叠，点击标题后展开</small>
                            </button>
                          </li>
                        </ul>
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn btn--sm wiki-ide__alias-toggle"
                      aria-expanded={showAliases}
                      onClick={() => setShowAliases((v) => !v)}
                    >
                      {showAliases ? '收起别名' : '设置别名'}
                    </button>
                    {currentDraft.source_submission_id && currentDraft.source_banner_dismissed && (
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => changeActive({ source_banner_dismissed: false })}
                      >
                        查看审核说明
                      </button>
                    )}
                  </div>
                </div>

                {(showAliases || (isCompact && mobileMetaOpen)) && (
                  <div className="wiki-ide__aliases">
                    <label htmlFor="wiki-entry-aliases">
                      别名（选填，每行一个或逗号分隔，最多 20 个）
                    </label>
                    <textarea
                      id="wiki-entry-aliases"
                      className="textarea"
                      rows={2}
                      value={currentDraft.aliases}
                      onChange={(e) => changeActive({ aliases: e.target.value })}
                    />
                  </div>
                )}

                {isCompact && (
                  <div className="wiki-ide__mode-switch" role="group" aria-label="编辑与预览切换">
                    <button
                      type="button"
                      data-name="edit"
                      className={`wiki-ide__mode-btn ${previewMode !== 'preview' ? 'is-active' : ''}`}
                      aria-pressed={previewMode !== 'preview'}
                      onClick={() => setPreviewMode('edit')}
                    >
                      编辑正文
                    </button>
                    <button
                      type="button"
                      data-name="preview"
                      className={`wiki-ide__mode-btn ${previewMode === 'preview' ? 'is-active' : ''}`}
                      aria-pressed={previewMode === 'preview'}
                      onClick={() => setPreviewMode('preview')}
                    >
                      实时预览
                    </button>
                  </div>
                )}

                <div
                  className="wiki-ide__editor-wrap"
                  ref={editorRoot}
                  onClickCapture={(event) => {
                    const target = (event.target as Element | null)?.closest('button[data-name]');
                    const name = target?.getAttribute('data-name');
                    if (name === 'edit' || name === 'live' || name === 'preview') {
                      setPreviewMode(name);
                    }
                  }}
                  onDragOver={(event) => {
                    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
                  }}
                  onDrop={(event) => {
                    if (!event.dataTransfer.files.length) return;
                    event.preventDefault();
                    insertImages(Array.from(event.dataTransfer.files));
                  }}
                >
                  <label htmlFor="wiki-markdown-input" className="sr-only">
                    Markdown 正文
                  </label>
                  <input
                    ref={fileInput}
                    type="file"
                    hidden
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="上传正文图片"
                    onChange={(event) => {
                      insertImages(Array.from(event.target.files || []), uploadSelection.current);
                      event.target.value = '';
                    }}
                  />
                  <MDEditor
                    className="wiki-markdown-editor wiki-ide__md"
                    data-color-mode={colorMode}
                    value={currentDraft.markdown}
                    onChange={(markdown) => changeActive({ markdown: markdown || '' })}
                    height="100%"
                    minHeight={360}
                    visibleDragbar={false}
                    preview={previewMode}
                    commands={[
                      commands.bold,
                      commands.italic,
                      commands.strikethrough,
                      {
                        name: 'heimu',
                        keyCommand: 'heimu',
                        buttonProps: {
                          'aria-label': '插入黑幕',
                          title: '插入黑幕吐槽（||内容||）',
                        },
                        icon: (
                          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                            <rect
                              x="1.5"
                              y="3.5"
                              width="13"
                              height="9"
                              rx="1.8"
                              fill="currentColor"
                            />
                            <path
                              d="M4.2 8h7.6"
                              stroke="var(--surface, #ffffff)"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                          </svg>
                        ),
                        execute: (state, api) => {
                          const selected = state.selectedText || '你知道的太多了';
                          api.replaceSelection(`||${selected}||`);
                        },
                      },
                      commands.divider,
                      commands.title,
                      commands.link,
                      {
                        ...commands.image,
                        name: 'upload-image',
                        keyCommand: 'upload-image',
                        shortcuts: undefined,
                        buttonProps: {
                          'aria-label': '上传图片',
                          title: '上传图片（也可拖入或粘贴）',
                          disabled: uploadBusy,
                        },
                        execute: (state) => {
                          uploadSelection.current = {
                            start: state.selection.start,
                            end: state.selection.end,
                          };
                          fileInput.current?.click();
                        },
                      },
                      commands.quote,
                      commands.code,
                      commands.codeBlock,
                      commands.divider,
                      commands.unorderedListCommand,
                      commands.orderedListCommand,
                      commands.checkedListCommand,
                      commands.table,
                      commands.hr,
                    ]}
                    commandsFilter={(command) => ({
                      ...command,
                      icon: isValidElement<SVGProps<SVGSVGElement>>(command.icon)
                        ? cloneElement(command.icon, { 'aria-hidden': true, focusable: false })
                        : command.icon,
                    })}
                    extraCommands={
                      isCompact
                        ? []
                        : [
                            commands.codeEdit,
                            commands.codeLive,
                            commands.codePreview,
                            commands.divider,
                            commands.fullscreen,
                          ]
                    }
                    textareaProps={{
                      id: 'wiki-markdown-input',
                      required: true,
                      maxLength: 100000,
                      spellCheck: false,
                      placeholder: '## 小节标题\n\n从这里开始书写…',
                      onPaste: (event) => {
                        const files = Array.from(event.clipboardData.files);
                        if (!files.length) return;
                        event.preventDefault();
                        insertImages(files);
                      },
                    }}
                    components={{ preview: (source) => <WikiMarkdown source={source} /> }}
                  />
                </div>

                <footer className="wiki-ide__statusbar">
                  <span className="wiki-ide__statusbar-hint">
                    支持中文标点粗斜体/删除线、||黑幕||、^[角标注释] / [^1]、::maintenance
                    维护标记、图片拖入/粘贴上传（最大 2 MB）、表格、代码块、:::note 与 :::details。
                  </span>
                  {isCompact && (
                    <span
                      role="status"
                      className={`wiki-ide__statusbar-mobile-save ${storageError ? 'field__error' : ''}`}
                    >
                      {storageError
                        ? '无法保存草稿，请保留页面'
                        : saved
                          ? '草稿已自动保存在当前设备'
                          : '编辑内容会自动暂存至当前设备'}
                    </span>
                  )}
                  {uploadBusy && <span role="status">正在上传图片…</span>}
                  {uploadError && (
                    <span className="field__error" role="alert">
                      {uploadError}
                    </span>
                  )}
                </footer>
              </>
            )
          )}
        </section>
      </div>

      {/* Native modal <dialog> following modern-web-guidance: no role="dialog"/aria-modal, closedby="any" + fallback */}
      <dialog
        ref={submitDialogRef}
        className="wiki-submit-dialog"
        aria-labelledby={submitDialogTitleId}
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <form
          className="wiki-submit-dialog__form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!checkedDrafts.length || hasCheckedIssues) return;
            submitMutation.mutate(checkedDrafts);
          }}
        >
          <header className="wiki-submit-dialog__head">
            <h1 id={submitDialogTitleId}>{isOperator ? '直接发布更改' : '提交审核'}</h1>
            <button
              type="button"
              className="wiki-submit-dialog__close"
              aria-label="关闭提交弹窗"
              onClick={() => submitDialogRef.current?.close()}
            >
              ×
            </button>
          </header>

          <div className="wiki-submit-dialog__body">
            <p className="wiki-submit-dialog__desc">
              {isOperator
                ? '你是运营者，以下更改将直接发布并立即公开，无需审核：'
                : '以下更改将一并提交至审核队列，审核通过后对外公开（每天最多提交 10 次）：'}
            </p>

            <ul className="wiki-submit-dialog__list" aria-label="待提交更改清单">
              {submittableDrafts.map((item) => {
                const checked = selectedForSubmit[item.key] !== false;
                const issue = draftIssues[item.key];
                return (
                  <li key={item.key} className="wiki-submit-dialog__item">
                    <label className="wiki-submit-dialog__check">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedForSubmit((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
                        }
                      />
                      <span
                        className={`wiki-ide-badge ${item.kind === 'wiki_create' ? 'wiki-ide-badge--new' : 'wiki-ide-badge--mod'}`}
                      >
                        {item.kind === 'wiki_create' ? '新建' : '修改'}
                      </span>
                      <span className="wiki-submit-dialog__item-text">
                        <strong>{item.title.trim() || '未命名词条'}</strong>
                        <small>{folderLabel(directory.folders, item.folder_id)}</small>
                        {issue && <span className="field__error">{issue}</span>}
                      </span>
                    </label>
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => {
                        submitDialogRef.current?.close();
                        selectFile(item.key);
                      }}
                    >
                      定位
                    </button>
                  </li>
                );
              })}
            </ul>

            <div className="wiki-submit-dialog__note">
              <label htmlFor="wiki-commit-note">
                {needsSummary ? '附言 / 编辑摘要（必填）' : '附言 / 编辑摘要（选填）'}
              </label>
              <textarea
                id="wiki-commit-note"
                className="textarea"
                rows={3}
                autoFocus
                required={needsSummary}
                maxLength={500}
                placeholder="说明本次修改或新增的内容，便于审核与记录修订历史…"
                value={commitNote}
                onChange={(e) => setCommitNote(e.target.value)}
              />
            </div>

            {submitMutation.error && (
              <p role="alert" className="field__error">
                {submitMutation.error.message}
                {typeof conflictId === 'number' && (
                  <SiteLink href={`/wiki?id=${conflictId}`}> 查看已有词条</SiteLink>
                )}
              </p>
            )}
          </div>

          <footer className="wiki-submit-dialog__foot">
            <button type="button" className="btn" onClick={() => submitDialogRef.current?.close()}>
              取消
            </button>
            <Submit
              pending={submitMutation.isPending || uploadBusy}
              disabled={
                checkedDrafts.length === 0 ||
                hasCheckedIssues ||
                (needsSummary && !commitNote.trim())
              }
            >
              {isOperator
                ? checkedDrafts.length > 1
                  ? `确认一并发布 (${checkedDrafts.length})`
                  : '确认直接发布'
                : checkedDrafts.length > 1
                  ? `确认一并提交 (${checkedDrafts.length})`
                  : '确认提交'}
            </Submit>
          </footer>
        </form>
      </dialog>
    </main>
  );
}
