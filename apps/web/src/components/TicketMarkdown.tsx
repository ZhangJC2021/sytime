import { isValidElement, memo, useEffect, useRef, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkCjkFriendlyGfmStrikethrough from 'remark-cjk-friendly-gfm-strikethrough';
import remarkGfm from 'remark-gfm';
import { visit } from 'unist-util-visit';
import type { PhrasingContent, Root, Text } from 'mdast';
import { SiteLink } from './SiteLink';
import { Icon, useToast } from './ui';

/**
 * Convert single line breaks inside phrasing text into <br> nodes,
 * matching GitHub Issue / Support Ticket comment rendering and keeping
 * line breaks in existing plain-text tickets intact.
 */
function remarkSoftBreaks() {
  return (tree: Root) => {
    visit(tree, 'text', (node: Text, index, parent) => {
      if (index === undefined || !parent || !('children' in parent) || !node.value.includes('\n')) {
        return;
      }
      const parts = node.value.split(/\r?\n/);
      if (parts.length <= 1) return;
      const replacements: PhrasingContent[] = [];
      parts.forEach((part, idx) => {
        if (part) replacements.push({ type: 'text', value: part });
        if (idx < parts.length - 1) replacements.push({ type: 'break' });
      });
      (parent.children as PhrasingContent[]).splice(index, 1, ...replacements);
      return index + replacements.length;
    });
  };
}

function sanitizeHref(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
    ) {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function isSameOriginAsset(raw: string | undefined): boolean {
  if (!raw) return false;
  return /^\/api\/wiki\/images\/[a-f0-9-]+$/.test(raw) || /^\/uploads\/[a-zA-Z0-9._/-]+$/.test(raw);
}

function extractCodeLanguage(children: ReactNode): string {
  if (!isValidElement<{ className?: string }>(children)) return '';
  const cls = children.props?.className || '';
  const match = cls.match(/(?:^|\s)language-([a-zA-Z0-9_+.-]+)/);
  return match ? match[1] : '';
}

function TicketCodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const preRef = useRef<HTMLPreElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toast = useToast();
  const lang = extractCodeLanguage(children);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleCopy = async () => {
    const content =
      preRef.current?.querySelector('code')?.textContent ?? preRef.current?.textContent ?? '';
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      toast('复制失败，请选择代码手动复制', 'error');
    }
  };

  return (
    <div className="ticket-md__codeblock">
      <div className="ticket-md__codehead">
        <span className="ticket-md__codelang">{lang || '代码'}</span>
        <button
          type="button"
          className="ticket-md__copy"
          aria-label={copied ? '已复制代码' : '复制代码'}
          onClick={handleCopy}
        >
          <Icon name={copied ? 'check' : 'copy'} />
          <span>{copied ? '已复制' : '复制'}</span>
        </button>
      </div>
      <pre ref={preRef} tabIndex={0}>
        {children}
      </pre>
    </div>
  );
}

export const TicketMarkdown = memo(function TicketMarkdown({
  source,
  className = '',
}: {
  source: string;
  className?: string;
}) {
  return (
    <div className={`ticket-md ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={[
          remarkGfm,
          remarkCjkFriendly,
          remarkCjkFriendlyGfmStrikethrough,
          remarkSoftBreaks,
        ]}
        urlTransform={(url) => sanitizeHref(url)}
        components={{
          // Demote headings by one level so comment headings never duplicate the page <h1>
          h1: ({ children }) => <h2 className="ticket-md__h1">{children}</h2>,
          h2: ({ children }) => <h3 className="ticket-md__h2">{children}</h3>,
          h3: ({ children }) => <h4 className="ticket-md__h3">{children}</h4>,
          h4: ({ children }) => <h5 className="ticket-md__h4">{children}</h5>,
          h5: ({ children }) => <h6 className="ticket-md__h5">{children}</h6>,
          h6: ({ children }) => <h6 className="ticket-md__h6">{children}</h6>,
          a: ({ href, children, title }) => {
            const safe = sanitizeHref(href);
            if (!safe) return <span>{children}</span>;
            if (safe.startsWith('/') && !safe.startsWith('//')) {
              return (
                <SiteLink href={safe} title={title}>
                  {children}
                </SiteLink>
              );
            }
            return (
              <a href={safe} title={title} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
          img: ({ src, alt }) => {
            if (isSameOriginAsset(src)) {
              return (
                <img src={src} alt={alt || '工单配图'} className="ticket-md__img" loading="lazy" />
              );
            }
            const safe = sanitizeHref(src);
            if (safe && (safe.startsWith('http://') || safe.startsWith('https://'))) {
              return (
                <a
                  className="ticket-md__img-link"
                  href={safe}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icon name="image" />
                  <span>{alt || '查看外部图片链接'}</span>
                </a>
              );
            }
            return <span className="u-muted">[图片不可用]</span>;
          },
          pre: ({ children }) => <TicketCodeBlock>{children}</TicketCodeBlock>,
          table: ({ children }) => (
            <div className="ticket-md__table-wrap" tabIndex={0} role="region" aria-label="表格">
              <table>{children}</table>
            </div>
          ),
          input: ({ type, checked }) => {
            if (type === 'checkbox') {
              return (
                <input
                  type="checkbox"
                  className="ticket-md__checkbox"
                  checked={Boolean(checked)}
                  disabled
                  readOnly
                  aria-label={checked ? '已完成任务项' : '未完成任务项'}
                />
              );
            }
            return null;
          },
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
});
