import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkCjkFriendlyGfmStrikethrough from 'remark-cjk-friendly-gfm-strikethrough';
import remarkGfm from 'remark-gfm';
import remarkDirective from 'remark-directive';
import { visit } from 'unist-util-visit';
import type { FootnoteDefinition, PhrasingContent, Root, Text } from 'mdast';
import { diffLines } from 'diff';
import { Picture } from './Media';
import { SiteLink } from './SiteLink';
import { useToast } from './ui';
import '../pages/WikiPage.css';

export type MaintenancePreset = {
  type: 'stub' | 'citation' | 'outdated' | 'verify' | 'wip' | 'cleanup';
  label: string;
  title: string;
  defaultBody: string;
};

export const MAINTENANCE_PRESETS: MaintenancePreset[] = [
  {
    type: 'stub',
    label: '待完善（小作品）',
    title: '本词条内容有待完善',
    defaultBody: '本词条目前仍较为简略，欢迎熟悉相关情况的同学点击右上角「编辑此页」协助补充。',
  },
  {
    type: 'citation',
    label: '缺少参考来源',
    title: '本词条需要补充参考来源',
    defaultBody: '部分内容缺少可核查的公开参考资料，欢迎补充权威链接或说明出处。',
  },
  {
    type: 'outdated',
    label: '信息可能过时',
    title: '本词条部分信息可能已过时',
    defaultBody:
      '校园政策、时间安排或设施情况可能已发生变化，阅读时请留意最新通知，也欢迎协助更新。',
  },
  {
    type: 'verify',
    label: '事实待核实',
    title: '本词条部分内容的准确性有待核实',
    defaultBody: '文中存在尚未核实的表述或存疑细节，欢迎知情同学查证并修订。',
  },
  {
    type: 'wip',
    label: '正在施工',
    title: '本词条正在编写与整理中',
    defaultBody: '同学们正在持续完善本页内容，结构与正文近期可能会有较大调整。',
  },
  {
    type: 'cleanup',
    label: '待整理排版',
    title: '本词条的排版与结构有待整理',
    defaultBody: '欢迎协助梳理小节层级、修正错别字或补充站内词条链接，让阅读更清晰。',
  },
];

const MAINTENANCE_MAP = new Map<string, MaintenancePreset>(
  MAINTENANCE_PRESETS.map((preset) => [preset.type, preset]),
);

const HEIMU_DEFAULT_TITLE = '你知道的太多了';

type ParentWithPhrasing = {
  children: PhrasingContent[];
};

function findUnescapedPipes(value: string, fromIndex = 0): number {
  for (let i = fromIndex; i < value.length - 1; i++) {
    if (value[i] === '|' && value[i + 1] === '|') {
      let backslashes = 0;
      for (let j = i - 1; j >= 0 && value[j] === '\\'; j--) backslashes++;
      if (backslashes % 2 === 0) return i;
    }
  }
  return -1;
}

/** Parse inline `||spoiler||` syntax on phrasing AST nodes, leaving code blocks & inlineCode untouched. */
function transformInlineHeimu(parent: ParentWithPhrasing) {
  const input = parent.children;
  if (!Array.isArray(input) || input.length === 0) return;

  type Token = { kind: 'marker' } | { kind: 'node'; node: PhrasingContent };

  const tokens: Token[] = [];
  let markerCount = 0;

  for (const child of input) {
    if (child.type === 'text' && child.value.includes('||')) {
      let cursor = 0;
      while (cursor < child.value.length) {
        const at = findUnescapedPipes(child.value, cursor);
        if (at === -1) {
          tokens.push({ kind: 'node', node: { type: 'text', value: child.value.slice(cursor) } });
          break;
        }
        if (at > cursor) {
          tokens.push({
            kind: 'node',
            node: { type: 'text', value: child.value.slice(cursor, at) },
          });
        }
        tokens.push({ kind: 'marker' });
        markerCount++;
        cursor = at + 2;
      }
    } else {
      tokens.push({ kind: 'node', node: child });
    }
  }

  if (markerCount < 2) return;

  const output: PhrasingContent[] = [];
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];
    if (token.kind === 'marker') {
      let close = -1;
      for (let j = i + 1; j < tokens.length; j++) {
        if (tokens[j].kind === 'marker') {
          close = j;
          break;
        }
      }
      if (close > i + 1) {
        const inner = tokens
          .slice(i + 1, close)
          .filter((t): t is { kind: 'node'; node: PhrasingContent } => t.kind === 'node')
          .map((t) => t.node);
        const hasVisibleContent = inner.some((n) => n.type !== 'text' || n.value.trim().length > 0);
        if (hasVisibleContent) {
          output.push({
            type: 'emphasis',
            data: {
              hName: 'span',
              hProperties: {
                className: ['wiki-heimu-host'],
                'data-wiki-heimu': 'true',
                'data-heimu-title': HEIMU_DEFAULT_TITLE,
              },
            },
            children: inner,
          });
          i = close + 1;
          continue;
        }
      }
      const prev = output.at(-1);
      if (prev && prev.type === 'text') {
        (prev as Text).value += '||';
      } else {
        output.push({ type: 'text', value: '||' });
      }
      i++;
      continue;
    }
    output.push(token.node);
    i++;
  }

  parent.children = output;
}

function findUnescaped(value: string, needle: string, fromIndex = 0): number {
  for (let i = fromIndex; i <= value.length - needle.length; i++) {
    if (value.startsWith(needle, i)) {
      let backslashes = 0;
      for (let j = i - 1; j >= 0 && value[j] === '\\'; j--) backslashes++;
      if (backslashes % 2 === 0) return i;
    }
  }
  return -1;
}

/** Parse Pandoc/MkDocs-style inline footnotes `^[note]` into standard GFM footnoteReference + footnoteDefinition nodes. */
function transformInlineFootnotes(
  parent: ParentWithPhrasing,
  nextId: () => string,
  definitions: FootnoteDefinition[],
) {
  const input = parent.children;
  if (!Array.isArray(input) || input.length === 0) return;

  type Token =
    | { kind: 'open' }
    | { kind: 'close' }
    | { kind: 'lbracket' }
    | { kind: 'node'; node: PhrasingContent };

  const tokens: Token[] = [];
  let hasOpen = false;

  for (const child of input) {
    if (child.type === 'text' && (child.value.includes('^[') || child.value.includes(']'))) {
      const val = child.value;
      let cursor = 0;
      while (cursor < val.length) {
        const nextOpen = findUnescaped(val, '^[', cursor);
        const nextClose = findUnescaped(val, ']', cursor);
        const nextLBracket = findUnescaped(val, '[', cursor);
        const candidates = [
          nextOpen !== -1 ? { at: nextOpen, kind: 'open' as const, len: 2 } : null,
          nextClose !== -1 ? { at: nextClose, kind: 'close' as const, len: 1 } : null,
          nextLBracket !== -1 && nextLBracket !== nextOpen + 1
            ? { at: nextLBracket, kind: 'lbracket' as const, len: 1 }
            : null,
        ].filter((c): c is NonNullable<typeof c> => c !== null);
        if (!candidates.length) {
          tokens.push({ kind: 'node', node: { type: 'text', value: val.slice(cursor) } });
          break;
        }
        candidates.sort((a, b) => a.at - b.at);
        const pick = candidates[0];
        if (pick.at > cursor) {
          tokens.push({ kind: 'node', node: { type: 'text', value: val.slice(cursor, pick.at) } });
        }
        if (pick.kind === 'open') hasOpen = true;
        tokens.push({ kind: pick.kind });
        cursor = pick.at + pick.len;
      }
    } else {
      tokens.push({ kind: 'node', node: child });
    }
  }

  if (!hasOpen) return;

  const pushText = (list: PhrasingContent[], value: string) => {
    const prev = list.at(-1);
    if (prev && prev.type === 'text') (prev as Text).value += value;
    else list.push({ type: 'text', value });
  };

  const output: PhrasingContent[] = [];
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];
    if (token.kind === 'open') {
      let depth = 1;
      let close = -1;
      for (let j = i + 1; j < tokens.length; j++) {
        if (tokens[j].kind === 'open' || tokens[j].kind === 'lbracket') depth++;
        else if (tokens[j].kind === 'close') {
          depth--;
          if (depth === 0) {
            close = j;
            break;
          }
        }
      }
      if (close > i + 1) {
        const inner: PhrasingContent[] = [];
        for (let k = i + 1; k < close; k++) {
          const t = tokens[k];
          if (t.kind === 'node') inner.push(t.node);
          else if (t.kind === 'open') pushText(inner, '^[');
          else if (t.kind === 'lbracket') pushText(inner, '[');
          else if (t.kind === 'close') pushText(inner, ']');
        }
        const hasVisible = inner.some((n) => n.type !== 'text' || n.value.trim().length > 0);
        if (hasVisible) {
          const identifier = nextId();
          output.push({ type: 'footnoteReference', identifier, label: identifier });
          definitions.push({
            type: 'footnoteDefinition',
            identifier,
            label: identifier,
            children: [{ type: 'paragraph', children: inner }],
          });
          i = close + 1;
          continue;
        }
      }
      pushText(output, '^[');
      i++;
      continue;
    }
    if (token.kind === 'lbracket') pushText(output, '[');
    else if (token.kind === 'close') pushText(output, ']');
    else output.push(token.node);
    i++;
  }

  parent.children = output;
}

function makeMaintenanceNode(
  typeRaw: string | null | undefined,
  customTitle: string | null | undefined,
  children: unknown[],
) {
  const preset =
    MAINTENANCE_MAP.get((typeRaw || '').trim().toLowerCase()) || MAINTENANCE_PRESETS[0];
  const title = (customTitle || '').trim() || preset.title;
  const bodyChildren =
    children.length > 0
      ? children
      : [
          {
            type: 'paragraph',
            children: [{ type: 'text', value: preset.defaultBody }],
          },
        ];
  return {
    hName: 'aside',
    hProperties: {
      className: ['wiki-ambox', `wiki-ambox--${preset.type}`],
      'data-wiki-ambox': preset.type,
      'aria-label': title,
    },
    children: [
      {
        type: 'paragraph',
        data: {
          hName: 'p',
          hProperties: { className: ['wiki-ambox__title'] },
        },
        children: [{ type: 'text', value: title }],
      },
      {
        type: 'blockquote',
        data: {
          hName: 'div',
          hProperties: { className: ['wiki-ambox__body'] },
        },
        children: bodyChildren,
      },
    ],
  };
}

function documentExtensions() {
  return (tree: Root) => {
    const usedFootnoteIds = new Set<string>();
    visit(tree, 'footnoteDefinition', (node) => {
      usedFootnoteIds.add(node.identifier.toLowerCase());
    });
    let inlineCounter = 0;
    const nextInlineFootnoteId = () => {
      let candidate: string;
      do {
        inlineCounter++;
        candidate = `note-${inlineCounter}`;
      } while (usedFootnoteIds.has(candidate));
      usedFootnoteIds.add(candidate);
      return candidate;
    };
    const inlineDefinitions: FootnoteDefinition[] = [];
    visit(tree, (node) => {
      if (
        node.type === 'paragraph' ||
        node.type === 'heading' ||
        node.type === 'tableCell' ||
        node.type === 'strong' ||
        node.type === 'emphasis' ||
        node.type === 'delete'
      ) {
        transformInlineHeimu(node as ParentWithPhrasing);
        transformInlineFootnotes(
          node as ParentWithPhrasing,
          nextInlineFootnoteId,
          inlineDefinitions,
        );
      }
    });
    if (inlineDefinitions.length) {
      tree.children.push(...inlineDefinitions);
    }
    visit(tree, 'heading', (node) => {
      const id = `section-${node.position?.start.line}`;
      node.data = { ...node.data, hProperties: { id } };
      node.children.push({
        type: 'link',
        url: `#${id}`,
        title: '永久链接',
        data: { hProperties: { className: ['headerlink'], 'aria-label': '永久链接' } },
        children: [{ type: 'text', value: '¶' }],
      });
    });
    visit(tree, 'textDirective', (node) => {
      if (node.name !== 'heimu' && node.name !== 'spoiler') return;
      const title = node.attributes?.title || HEIMU_DEFAULT_TITLE;
      node.data = {
        hName: 'span',
        hProperties: {
          className: ['wiki-heimu-host'],
          'data-wiki-heimu': 'true',
          'data-heimu-title': title,
        },
      };
    });
    visit(tree, 'leafDirective', (node) => {
      if (node.name !== 'maintenance' && node.name !== 'ambox') return;
      const built = makeMaintenanceNode(
        node.attributes?.type,
        node.attributes?.title,
        node.children.length ? [{ type: 'paragraph', children: node.children }] : [],
      );
      node.data = { hName: built.hName, hProperties: built.hProperties };
      node.children = built.children as typeof node.children;
    });
    visit(tree, 'containerDirective', (node) => {
      if (node.name === 'maintenance' || node.name === 'ambox') {
        const built = makeMaintenanceNode(
          node.attributes?.type,
          node.attributes?.title,
          node.children,
        );
        node.data = { hName: built.hName, hProperties: built.hProperties };
        node.children = built.children as typeof node.children;
        return;
      }
      const name = node.name === 'details' ? 'details' : 'aside';
      node.data = {
        hName: name,
        hProperties: {
          className: [
            name === 'aside' ? 'admonition wiki-note' : 'wiki-fold',
            node.attributes?.type || (node.name === 'details' ? 'note' : node.name),
          ],
          'aria-label': node.attributes?.title || node.name,
          ...(node.attributes?.open === 'true' ? { open: true } : {}),
        },
      };
      node.children.unshift({
        type: 'paragraph',
        data: {
          hName: name === 'details' ? 'summary' : 'p',
          hProperties: { className: name === 'aside' ? ['admonition-title'] : [] },
        },
        children: [
          {
            type: 'text',
            value:
              node.attributes?.title ||
              { note: '提示', tip: '小贴士', warning: '注意', info: '信息', details: '展开阅读' }[
                node.name
              ] ||
              node.name,
          },
        ],
      });
    });
  };
}

function extensions(source: string) {
  // Material for MkDocs-style admonitions and collapsible blocks, plus [[internal]] links.
  return source
    .replace(
      /^(!!!|\?\?\?\+?)\s+(\w+)(?:\s+"([^"]*)")?\s*\n((?:(?: {4}|\t)[^\n]*(?:\n|$)|\n(?= {4}|\t))+)/gm,
      (_all, marker: string, name: string, title: string, body: string) =>
        `:::${marker.startsWith('???') ? 'details' : name}{type="${name}"${marker === '???+' ? ' open="true"' : ''} title="${(title || name).replace(/"/g, '')}"}\n${body.replace(/^( {4}|\t)/gm, '')}\n:::\n`,
    )
    .replace(
      /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
      (_all, id: string, label?: string) =>
        `[${label || id}](/wiki.html?${/^\d+$/.test(id) ? 'id' : 'q'}=${encodeURIComponent(id)})`,
    );
}

function WikiAmboxIcon({ type }: { type: string }) {
  const paths: Record<string, string> = {
    stub: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
    citation:
      'M4 5a2 2 0 0 1 2-2h11a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5zm2 0v13h10V5H6zm2 3h6v1.8H8V8zm0 3.5h6v1.8H8v-1.8z',
    outdated:
      'M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8zm.75-13h-1.5v5.5l4.75 2.85.75-1.23-4-2.37z',
    verify: 'M12 3 2 20h20L12 3zm0 4.2L18.4 18H5.6L12 7.2zm-1 3.8v4h2v-4h-2zm0 5v2h2v-2h-2z',
    wip: 'M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z',
    cleanup:
      'M4 6h16v2H4V6zm0 5h12v2H4v-2zm0 5h8v2H4v-2zm13.5-1.5 1.5-3 1.5 3 3 1.5-3 1.5-1.5 3-1.5-3-3-1.5 3-1.5z',
  };
  return (
    <span className="wiki-ambox__icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" focusable="false">
        <path fill="currentColor" d={paths[type] || paths.stub} />
      </svg>
    </span>
  );
}

function WikiHeimu({ title, children }: { title: string; children?: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      className="wiki-heimu"
      data-revealed={revealed ? 'true' : undefined}
      title={title}
      role="button"
      tabIndex={0}
      aria-pressed={revealed}
      onClick={() => setRevealed((v) => !v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          setRevealed((v) => !v);
        } else if (e.key === ' ') {
          e.preventDefault();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ') {
          e.preventDefault();
          setRevealed((v) => !v);
        }
      }}
    >
      <span className="wiki-heimu__text">{children}</span>
    </span>
  );
}

function CodeBlock({ children, onCopied }: { children?: ReactNode; onCopied: () => void }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="wiki-code highlight">
      <pre>
        <nav className="md-code__nav">
          <button
            type="button"
            className="md-code__button md-icon"
            data-md-type="copy"
            aria-label={copied ? '已复制' : '复制代码'}
            title={copied ? '已复制' : '复制代码'}
            onClick={async (e) => {
              const content =
                e.currentTarget.closest('pre')?.querySelector('code')?.textContent || '';
              try {
                await navigator.clipboard.writeText(content);
                setCopied(true);
                onCopied();
                clearTimeout(timer.current);
                timer.current = setTimeout(() => setCopied(false), 2000);
              } catch {
                toast('复制失败，请选择代码手动复制', 'error');
              }
            }}
          ></button>
        </nav>
        {children}
      </pre>
    </div>
  );
}

export const WikiMarkdown = memo(function WikiMarkdown({ source }: { source: string }) {
  const notice = useRef<HTMLDivElement>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  const announceCopy = () => {
    if (!notice.current) return;
    notice.current.classList.add('md-dialog--active');
    notice.current.firstElementChild!.textContent = '已复制到剪贴板';
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(
      () => notice.current?.classList.remove('md-dialog--active'),
      2000,
    );
  };
  return (
    <div className="wiki-material" data-md-color-primary="indigo">
      <div className="wiki-markdown md-typeset">
        <ReactMarkdown
          remarkPlugins={[
            remarkGfm,
            remarkCjkFriendly,
            remarkCjkFriendlyGfmStrikethrough,
            remarkDirective,
            documentExtensions,
          ]}
          remarkRehypeOptions={{
            footnoteLabel: '注释',
            footnoteBackLabel: '返回正文',
            footnoteLabelTagName: 'h2',
            footnoteLabelProperties: { className: ['wiki-footnotes__title'] },
          }}
          components={{
            aside: ({ children, className, ...props }) => {
              const record = props as Record<string, unknown>;
              const amboxType = record['data-wiki-ambox'];
              if (typeof amboxType === 'string') {
                return (
                  <aside className={className} {...props}>
                    <WikiAmboxIcon type={amboxType} />
                    <div className="wiki-ambox__content">{children}</div>
                  </aside>
                );
              }
              return (
                <aside className={className} {...props}>
                  {children}
                </aside>
              );
            },
            span: ({ children, className, ...props }) => {
              const record = props as Record<string, unknown>;
              if (record['data-wiki-heimu']) {
                return (
                  <WikiHeimu title={String(record['data-heimu-title'] || HEIMU_DEFAULT_TITLE)}>
                    {children}
                  </WikiHeimu>
                );
              }
              return (
                <span className={className} {...props}>
                  {children}
                </span>
              );
            },
            li: ({ className, children, ...props }) => (
              <li className={className} {...props}>
                {className?.includes('task-list-item') ? (
                  <label className="task-list-control">{children}</label>
                ) : (
                  children
                )}
              </li>
            ),
            input: ({ checked }) => (
              <>
                <input type="checkbox" disabled checked={checked} />
                <span className="task-list-indicator" />
              </>
            ),
            a: ({ href, children, className, title, 'aria-label': ariaLabel, ...props }) =>
              href?.startsWith('#') ? (
                <a
                  {...props}
                  href={href}
                  className={className}
                  title={title}
                  aria-label={ariaLabel}
                  onClick={(event) => {
                    const targetId = decodeURIComponent(href.slice(1));
                    if (!targetId) return;
                    const scopeRoot = event.currentTarget.closest('.wiki-markdown');
                    const target =
                      scopeRoot?.querySelector<HTMLElement>(`#${CSS.escape(targetId)}`) ||
                      document.getElementById(targetId);
                    if (!target) return;
                    event.preventDefault();
                    if (window.location.hash !== href) {
                      window.history.pushState(null, '', href);
                    }
                    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    target.scrollIntoView({
                      behavior: reduced ? 'auto' : 'smooth',
                      block: 'center',
                    });
                    target.setAttribute('data-wiki-flash', 'true');
                    window.setTimeout(() => target.removeAttribute('data-wiki-flash'), 1600);
                  }}
                >
                  {children}
                </a>
              ) : href?.startsWith('/wiki.html') ? (
                <SiteLink
                  {...props}
                  href={href}
                  className={className}
                  title={title}
                  aria-label={ariaLabel}
                >
                  {children}
                </SiteLink>
              ) : (
                <a
                  {...props}
                  href={href}
                  className={className}
                  title={title}
                  aria-label={ariaLabel}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {children}
                </a>
              ),
            img: ({ src, alt }) =>
              typeof src === 'string' && /^\/api\/wiki\/images\/[a-f0-9-]+$/.test(src) ? (
                <WikiPicture src={src} caption={alt || 'Wiki 配图'} />
              ) : (
                <span className="u-muted">[图片不可用]</span>
              ),
            pre: ({ children }) => <CodeBlock onCopied={announceCopy}>{children}</CodeBlock>,
            table: ({ children }) => (
              <div
                className="wiki-table md-typeset__scrollwrap"
                tabIndex={0}
                role="region"
                aria-label="表格"
              >
                <div className="wiki-table-inner md-typeset__table">
                  <table>{children}</table>
                </div>
              </div>
            ),
          }}
        >
          {extensions(source)}
        </ReactMarkdown>
      </div>
      <div className="md-dialog" ref={notice} role="status" aria-live="polite">
        <div className="md-dialog__inner" />
      </div>
    </div>
  );
});

function WikiPicture({ src, caption }: { src: string; caption: string }) {
  return <Picture src={src} caption={caption} className="wiki-picture" />;
}

export function WikiDiff({ before, after }: { before: string; after: string }) {
  const changes = diffLines(before, after, { timeout: 150 });
  return (
    <div className="wiki-diff" role="region" aria-label="Markdown 文本差异" tabIndex={0}>
      <p className="u-muted">− 删除的行 + 新增的行</p>
      <pre>
        {(
          changes || [
            { removed: true, added: false, value: before },
            { removed: false, added: true, value: after },
          ]
        ).map((part, i) => (
          <span
            key={i}
            className={part.added ? 'wiki-diff-add' : part.removed ? 'wiki-diff-remove' : ''}
          >
            {part.value
              .split('\n')
              .filter((line, n, all) => line || n < all.length - 1)
              .map((line, n) => (
                <span className="wiki-diff-line" key={n}>
                  {part.added ? '+ ' : part.removed ? '− ' : '  '}
                  {line}
                  {'\n'}
                </span>
              ))}
          </span>
        ))}
      </pre>
    </div>
  );
}
