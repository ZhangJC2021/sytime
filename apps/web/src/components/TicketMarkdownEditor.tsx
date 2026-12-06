import { useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { TicketMarkdown } from './TicketMarkdown';

export type MarkdownEditorTab = 'write' | 'preview';

type FormatAction =
  | 'heading'
  | 'bold'
  | 'italic'
  | 'strike'
  | 'quote'
  | 'code'
  | 'codeblock'
  | 'link'
  | 'ul'
  | 'ol'
  | 'task';

interface ToolbarItem {
  action: FormatAction;
  label: string;
  shortcut?: string;
  group: number;
  icon: ReactNode;
}

function SvgIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="tmd-toolbar__icon"
      viewBox="0 0 16 16"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const TOOLBAR_ITEMS: ToolbarItem[] = [
  {
    action: 'heading',
    label: '添加标题',
    group: 1,
    icon: (
      <SvgIcon>
        <path d="M3 3v10M10 3v10M3 8h7M12.5 8.5l1.5-1v5.5" />
      </SvgIcon>
    ),
  },
  {
    action: 'bold',
    label: '加粗',
    shortcut: 'Ctrl/⌘+B',
    group: 1,
    icon: (
      <SvgIcon>
        <path d="M4.5 3h4a2.5 2.5 0 0 1 0 5h-4zM4.5 8h4.5a2.5 2.5 0 0 1 0 5H4.5z" />
      </SvgIcon>
    ),
  },
  {
    action: 'italic',
    label: '斜体',
    shortcut: 'Ctrl/⌘+I',
    group: 1,
    icon: (
      <SvgIcon>
        <path d="M6.5 3h5M4.5 13h5M9.5 3l-3 10" />
      </SvgIcon>
    ),
  },
  {
    action: 'strike',
    label: '删除线',
    group: 1,
    icon: (
      <SvgIcon>
        <path d="M2.5 8h11M11 4.5C11 3.4 9.7 2.8 8 2.8s-3 .7-3 1.9c0 1.4 1.8 1.9 3.5 2.4M5 11.4c.4 1.1 1.6 1.8 3.2 1.8 1.8 0 3.1-.8 3.1-2.1 0-.4-.1-.8-.3-1.1" />
      </SvgIcon>
    ),
  },
  {
    action: 'quote',
    label: '引用',
    group: 2,
    icon: (
      <SvgIcon>
        <path d="M3 4v8M6.5 5h6.5M6.5 8h6.5M6.5 11h4.5" />
      </SvgIcon>
    ),
  },
  {
    action: 'code',
    label: '行内代码',
    shortcut: 'Ctrl/⌘+E',
    group: 2,
    icon: (
      <SvgIcon>
        <path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5" />
      </SvgIcon>
    ),
  },
  {
    action: 'codeblock',
    label: '代码块',
    group: 2,
    icon: (
      <SvgIcon>
        <rect x="2" y="2.5" width="12" height="11" rx="2" />
        <path d="M6 6.2 4.3 8 6 9.8M10 6.2 11.7 8 10 9.8" />
      </SvgIcon>
    ),
  },
  {
    action: 'link',
    label: '插入链接',
    shortcut: 'Ctrl/⌘+K',
    group: 2,
    icon: (
      <SvgIcon>
        <path d="M6.8 9.2a3 3 0 0 0 4.2 0l1.8-1.8a3 3 0 0 0-4.2-4.2l-1 1M9.2 6.8a3 3 0 0 0-4.2 0L3.2 8.6a3 3 0 0 0 4.2 4.2l1-1" />
      </SvgIcon>
    ),
  },
  {
    action: 'ul',
    label: '无序列表',
    group: 3,
    icon: (
      <SvgIcon>
        <path d="M6 4h7.5M6 8h7.5M6 12h7.5" />
        <circle cx="3" cy="4" r="0.8" fill="currentColor" stroke="none" />
        <circle cx="3" cy="8" r="0.8" fill="currentColor" stroke="none" />
        <circle cx="3" cy="12" r="0.8" fill="currentColor" stroke="none" />
      </SvgIcon>
    ),
  },
  {
    action: 'ol',
    label: '有序列表',
    group: 3,
    icon: (
      <SvgIcon>
        <path d="M6.5 4h7M6.5 8h7M6.5 12h7M2.5 3.2h1v2.6M2.3 7.4h1.7l-1.7 1.8h1.8M2.3 11.2h1.6l-.8 1 1 .8H2.2" />
      </SvgIcon>
    ),
  },
  {
    action: 'task',
    label: '任务清单',
    group: 3,
    icon: (
      <SvgIcon>
        <rect x="2" y="2.5" width="4" height="4" rx="0.8" />
        <path d="M8 4.5h6M2.5 11.3l1.2 1.2 2.3-2.5M8 11.5h6" />
      </SvgIcon>
    ),
  },
];

function applyMarkdownFormat(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  action: FormatAction,
  maxLength?: number,
): { next: string; start: number; end: number } {
  const before = value.slice(0, selectionStart);
  const selected = value.slice(selectionStart, selectionEnd);
  const after = value.slice(selectionEnd);

  const wrap = (prefix: string, suffix: string, placeholder: string) => {
    const inner = selected || placeholder;
    const next = `${before}${prefix}${inner}${suffix}${after}`;
    const start = selectionStart + prefix.length;
    const end = start + inner.length;
    return { next, start, end };
  };

  const prefixLines = (makePrefix: (index: number) => string, placeholder: string) => {
    const lineStart = value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
    const lineEndIdx = value.indexOf('\n', selectionEnd);
    const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
    const block = value.slice(lineStart, lineEnd);
    const head = value.slice(0, lineStart);
    const tail = value.slice(lineEnd);

    if (!block.trim() && !selected) {
      const prefix = makePrefix(0);
      const next = `${head}${prefix}${placeholder}${tail}`;
      const start = lineStart + prefix.length;
      return { next, start, end: start + placeholder.length };
    }
    const lines = block.split('\n');
    const transformed = lines.map((line, i) => `${makePrefix(i)}${line}`).join('\n');
    const next = `${head}${transformed}${tail}`;
    return {
      next,
      start: lineStart,
      end: lineStart + transformed.length,
    };
  };

  let result: { next: string; start: number; end: number };
  switch (action) {
    case 'heading':
      result = prefixLines(() => '### ', '小节标题');
      break;
    case 'bold':
      result = wrap('**', '**', '加粗文字');
      break;
    case 'italic':
      result = wrap('*', '*', '斜体文字');
      break;
    case 'strike':
      result = wrap('~~', '~~', '删除线文字');
      break;
    case 'quote':
      result = prefixLines(() => '> ', '引用内容');
      break;
    case 'code':
      result = selected.includes('\n')
        ? wrap('\n```\n', '\n```\n', '代码内容')
        : wrap('`', '`', '代码');
      break;
    case 'codeblock': {
      const lead = before && !before.endsWith('\n') ? '\n' : '';
      const trail = after && !after.startsWith('\n') ? '\n' : '';
      const inner = selected || '在此输入代码';
      const prefix = `${lead}\`\`\`\n`;
      const suffix = `\n\`\`\`${trail}`;
      const next = `${before}${prefix}${inner}${suffix}${after}`;
      const start = before.length + prefix.length;
      result = { next, start, end: start + inner.length };
      break;
    }
    case 'link': {
      const label = selected || '链接描述';
      const isUrl = /^https?:\/\/\S+$/.test(selected.trim());
      if (isUrl) {
        const prefix = '[链接描述](';
        const next = `${before}${prefix}${selected.trim()})${after}`;
        result = { next, start: selectionStart + 1, end: selectionStart + 5 };
      } else {
        const prefix = `[${label}](`;
        const urlPlaceholder = 'https://';
        const next = `${before}${prefix}${urlPlaceholder})${after}`;
        const start = selectionStart + prefix.length;
        result = { next, start, end: start + urlPlaceholder.length };
      }
      break;
    }
    case 'ul':
      result = prefixLines(() => '- ', '列表项');
      break;
    case 'ol':
      result = prefixLines((i) => `${i + 1}. `, '列表项');
      break;
    case 'task':
      result = prefixLines(() => '- [ ] ', '待办事项');
      break;
  }

  if (maxLength && result.next.length > maxLength) {
    return { next: value, start: selectionStart, end: selectionEnd };
  }
  return result;
}

export function TicketMarkdownEditor({
  id,
  name,
  value,
  onChange,
  placeholder,
  maxLength = 2000,
  required = false,
  disabled = false,
  tone = 'default',
  srLabel,
  textareaClassName = '',
  textareaRef: externalRef,
  activeTab: controlledTab,
  onTabChange,
  onSubmitShortcut,
  showCounter = true,
  className = '',
}: {
  id: string;
  name?: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
  tone?: 'default' | 'note';
  srLabel?: string;
  textareaClassName?: string;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  activeTab?: MarkdownEditorTab;
  onTabChange?: (tab: MarkdownEditorTab) => void;
  onSubmitShortcut?: () => void;
  showCounter?: boolean;
  className?: string;
}) {
  const [internalTab, setInternalTab] = useState<MarkdownEditorTab>('write');
  const tab = controlledTab ?? internalTab;
  const setTab = (next: MarkdownEditorTab) => {
    if (controlledTab === undefined) setInternalTab(next);
    onTabChange?.(next);
  };

  const localRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = externalRef ?? localRef;
  const writeTabRef = useRef<HTMLButtonElement>(null);
  const previewTabRef = useRef<HTMLButtonElement>(null);
  const uid = useId();
  const writeTabId = `${uid}-write`;
  const previewTabId = `${uid}-preview`;

  const handleFormat = (action: FormatAction) => {
    if (disabled) return;
    if (tab !== 'write') setTab('write');
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const {
      next,
      start: nextStart,
      end: nextEnd,
    } = applyMarkdownFormat(value, start, end, action, maxLength);
    onChange(next);
    requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(nextStart, nextEnd);
    });
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      let next: MarkdownEditorTab;
      if (e.key === 'Home') next = 'write';
      else if (e.key === 'End') next = 'preview';
      else next = tab === 'write' ? 'preview' : 'write';
      setTab(next);
      (next === 'write' ? writeTabRef : previewTabRef).current?.focus();
    }
  };

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.metaKey || e.ctrlKey;
    if (!mod) return;
    if (e.key === 'Enter' && onSubmitShortcut) {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      onSubmitShortcut();
      return;
    }
    const lower = e.key.toLowerCase();
    if (e.shiftKey && lower === 'p') {
      e.preventDefault();
      setTab(tab === 'write' ? 'preview' : 'write');
      return;
    }
    if (e.shiftKey || e.altKey) return;
    if (lower === 'b') {
      e.preventDefault();
      handleFormat('bold');
    } else if (lower === 'i') {
      e.preventDefault();
      handleFormat('italic');
    } else if (lower === 'k') {
      e.preventDefault();
      handleFormat('link');
    } else if (lower === 'e') {
      e.preventDefault();
      handleFormat('code');
    }
  };

  return (
    <div
      className={`tmd-editor${tone === 'note' ? ' tmd-editor--note' : ''}${className ? ` ${className}` : ''}`}
      data-editor-mode={tab}
    >
      <div className="tmd-editor__bar">
        <div className="tmd-editor__tabs" role="tablist" aria-label="编辑与预览">
          <button
            ref={writeTabRef}
            id={writeTabId}
            type="button"
            role="tab"
            className="tmd-editor__tab"
            aria-selected={tab === 'write'}
            tabIndex={tab === 'write' ? 0 : -1}
            onClick={() => {
              setTab('write');
              requestAnimationFrame(() => textareaRef.current?.focus());
            }}
            onKeyDown={handleTabKeyDown}
          >
            编写
          </button>
          <button
            ref={previewTabRef}
            id={previewTabId}
            type="button"
            role="tab"
            className="tmd-editor__tab"
            aria-selected={tab === 'preview'}
            tabIndex={tab === 'preview' ? 0 : -1}
            onClick={() => setTab('preview')}
            onKeyDown={handleTabKeyDown}
          >
            预览
          </button>
        </div>

        {tab === 'write' && (
          <div className="tmd-toolbar" role="toolbar" aria-label="Markdown 格式工具栏">
            {TOOLBAR_ITEMS.map((item, idx) => {
              const prevGroup = idx > 0 ? TOOLBAR_ITEMS[idx - 1].group : item.group;
              return (
                <span className="tmd-toolbar__slot" key={item.action}>
                  {idx > 0 && prevGroup !== item.group && (
                    <span className="tmd-toolbar__sep" aria-hidden="true" />
                  )}
                  <button
                    type="button"
                    className="tmd-toolbar__btn"
                    disabled={disabled}
                    aria-label={item.shortcut ? `${item.label}（${item.shortcut}）` : item.label}
                    title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
                    data-md-action={item.action}
                    onClick={() => handleFormat(item.action)}
                  >
                    {item.icon}
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </div>

      <div
        role="tabpanel"
        aria-labelledby={writeTabId}
        hidden={tab !== 'write'}
        className="tmd-editor__panel"
      >
        <div className="tmd-editor__write-wrap">
          {srLabel && (
            <label className="sr-only" htmlFor={id}>
              {srLabel}
            </label>
          )}
          <textarea
            ref={textareaRef}
            id={id}
            name={name}
            className={`textarea tmd-editor__textarea ${textareaClassName}`.trim()}
            maxLength={maxLength}
            required={required && tab === 'write'}
            disabled={disabled}
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleTextareaKeyDown}
          />
        </div>
      </div>

      <div
        role="tabpanel"
        aria-labelledby={previewTabId}
        hidden={tab !== 'preview'}
        tabIndex={tab === 'preview' ? 0 : undefined}
        className="tmd-editor__panel"
      >
        <div className="tmd-editor__preview-wrap" data-markdown-preview>
          {value.trim() ? (
            <TicketMarkdown source={value} />
          ) : (
            <p className="tmd-editor__empty">暂无可预览的内容</p>
          )}
        </div>
      </div>

      <div className="tmd-editor__foot">
        <span className="tmd-editor__md-badge">
          <svg
            viewBox="0 0 16 16"
            width="15"
            height="15"
            fill="currentColor"
            aria-hidden="true"
            className="tmd-editor__md-icon"
          >
            <path d="M14.85 3H1.15C.52 3 0 3.52 0 4.15v7.69C0 12.48.52 13 1.15 13h13.69c.64 0 1.15-.52 1.15-1.15V4.15C16 3.52 15.48 3 14.85 3zM9 11H7V8L5.5 9.92 4 8v3H2V5h2l1.5 2L7 5h2v6zm2.99.5L9.5 8H11V5h2v3h1.5l-2.51 3.5z" />
          </svg>
          <span>支持 Markdown 排版</span>
        </span>
        {showCounter && (
          <span className="tmd-editor__counter" aria-live="off">
            {value.length} / {maxLength}
          </span>
        )}
      </div>
    </div>
  );
}
