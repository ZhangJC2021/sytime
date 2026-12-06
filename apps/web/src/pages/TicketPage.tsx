import { roleLabels, userHandleLabel } from '@sytime/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useId, useRef, useState } from 'react';
import { PersonLink } from '../components/PersonLink';
import { SiteLink } from '../components/SiteLink';
import { TicketMarkdown } from '../components/TicketMarkdown';
import { TicketMarkdownEditor, type MarkdownEditorTab } from '../components/TicketMarkdownEditor';
import {
  avatarUser,
  formatRelativeTime,
  personLabel,
  ticketCategoryLabels,
  TicketCategoryBadge,
  ticketPriorityMeta,
  TicketPriorityBadge,
  ticketStatusMeta,
  TicketStatusBadge,
  ticketVisibility,
  type TicketCategory,
  type TicketDetailResponse,
  type TicketPriority,
  type TicketStatus,
  type TicketTimelineItem,
} from '../components/Tickets';
import {
  Avatar,
  Confirm,
  Empty,
  ErrorState,
  Icon,
  Loading,
  RoleTag,
  UserName,
  useToast,
} from '../components/ui';
import { api, endpoint, formatTime, queryClient } from '../lib/api';
import { RequireLogin, useSession } from '../lib/session';
import { useUrlSearch } from '../lib/useUrlSearch';

const quickTemplates = [
  '已收到反馈，我们正在核实排查，有进展会第一时间同步。',
  '问题已处理完成，请刷新页面后确认是否恢复正常。',
  '方便补充一下具体页面链接或复现步骤吗？以便我们更快定位。',
];

export function TicketPage() {
  return (
    <RequireLogin>
      <TicketDetailContent />
    </RequireLogin>
  );
}

function renderEvent(item: TicketTimelineItem) {
  const actorName = personLabel(item.author, '工作人员');
  const actorNode = (
    <PersonLink id={item.author.id} username={item.author.username}>
      {actorName}
    </PersonLink>
  );
  const meta = item.meta || {};
  const eventType = String(meta.event || '');

  if (eventType === 'status_changed') {
    const from = ticketStatusMeta[meta.from as TicketStatus]?.label || String(meta.from || '');
    const to = ticketStatusMeta[meta.to as TicketStatus]?.label || String(meta.to || '');
    const toKey = meta.to as TicketStatus;
    const iconName = ticketStatusMeta[toKey]?.icon || 'flag';
    const tone = ticketStatusMeta[toKey]?.tone || 'closed';
    return {
      icon: iconName,
      tone,
      text: (
        <>
          {actorNode} 将状态从「{from}」调整为「<strong>{to}</strong>」
        </>
      ),
    };
  }
  if (eventType === 'assignee_added') {
    const self = Boolean(meta.self);
    const targetName = String(meta.assignee_name || '工作人员');
    const targetId = typeof meta.assignee_id === 'number' ? meta.assignee_id : null;
    return {
      icon: 'users',
      tone: 'progress',
      text: self ? (
        <>{actorNode} 认领了此工单</>
      ) : (
        <>
          {actorNode} 指派了 <PersonLink id={targetId}>{targetName}</PersonLink> 协助处理
        </>
      ),
    };
  }
  if (eventType === 'assignee_removed') {
    const self = Boolean(meta.self);
    const targetName = String(meta.assignee_name || '工作人员');
    const targetId = typeof meta.assignee_id === 'number' ? meta.assignee_id : null;
    return {
      icon: 'minus',
      tone: 'closed',
      text: self ? (
        <>{actorNode} 退出了此工单协办</>
      ) : (
        <>
          {actorNode} 移除了负责人 <PersonLink id={targetId}>{targetName}</PersonLink>
        </>
      ),
    };
  }
  if (eventType === 'priority_changed') {
    const from = ticketPriorityMeta[meta.from as TicketPriority]?.label || String(meta.from || '');
    const to = ticketPriorityMeta[meta.to as TicketPriority]?.label || String(meta.to || '');
    return {
      icon: 'flag',
      tone: meta.to === 'urgent' || meta.to === 'high' ? 'pending' : 'closed',
      text: (
        <>
          {actorNode} 将优先级从「{from}」调整为「<strong>{to}</strong>」
        </>
      ),
    };
  }
  if (eventType === 'category_changed') {
    const from = ticketCategoryLabels[meta.from as TicketCategory] || String(meta.from || '');
    const to = ticketCategoryLabels[meta.to as TicketCategory] || String(meta.to || '');
    return {
      icon: 'tag',
      tone: 'closed',
      text: (
        <>
          {actorNode} 将分类从「{from}」调整为「<strong>{to}</strong>」
        </>
      ),
    };
  }
  if (eventType === 'visibility_changed') {
    const to = ticketVisibility[String(meta.to || '')] || String(meta.to || '');
    return {
      icon: 'lock',
      tone: 'pending',
      text: (
        <>
          {actorNode} 将可见范围调整为「<strong>{to}</strong>」
        </>
      ),
    };
  }
  return {
    icon: 'info',
    tone: 'closed',
    text: <>{actorNode} 更新了工单信息</>,
  };
}

function TicketDetailContent() {
  const { user } = useSession();
  const [search] = useUrlSearch();
  const navigate = useNavigate();
  const toast = useToast();
  const ticketId = /^[1-9]\d*$/.test(String(search.id || '')) ? Number(search.id) : null;
  const replyInputId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [composerMode, setComposerMode] = useState<'reply' | 'internal_note'>('reply');
  const [editorTab, setEditorTab] = useState<MarkdownEditorTab>('write');
  const [content, setContent] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [escalateConfirm, setEscalateConfirm] = useState(false);

  const query = useQuery({
    ...endpoint<TicketDetailResponse>(`/api/tickets/${ticketId}`),
    enabled: ticketId !== null,
    refetchInterval: 30_000,
  });

  const invalidateAll = () => {
    if (ticketId) {
      queryClient.invalidateQueries({ queryKey: [`/api/tickets/${ticketId}`] });
    }
    queryClient.invalidateQueries({ queryKey: ['/api/tickets/mine'] });
    queryClient.invalidateQueries({
      predicate: (q) => String(q.queryKey[0]).startsWith('/api/admin/tickets'),
    });
    queryClient.invalidateQueries({ queryKey: ['/api/admin/overview'] });
  };

  const replyMutation = useMutation({
    mutationFn: (payload: {
      content: string;
      kind: 'reply' | 'internal_note';
      next_status?: TicketStatus;
    }) =>
      api<TicketDetailResponse>(`/api/tickets/${ticketId}/replies`, {
        method: 'POST',
        body: payload,
      }),
    onSuccess: (data, vars) => {
      setContent('');
      setEditorTab('write');
      if (ticketId) {
        queryClient.setQueryData([`/api/tickets/${ticketId}`, true], data);
      }
      toast(
        vars.kind === 'internal_note'
          ? '内部备注已添加'
          : vars.next_status === 'resolved'
            ? '已回复并标记为已解决'
            : vars.next_status === 'closed'
              ? '已回复并关闭工单'
              : vars.next_status === 'pending'
                ? '已重新打开并发送回复'
                : '回复已发送',
      );
      invalidateAll();
    },
    onError: (e) => toast(e.message, 'error'),
  });

  const statusMutation = useMutation({
    mutationFn: (nextStatus: TicketStatus) =>
      api<TicketDetailResponse>(`/api/tickets/${ticketId}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      }),
    onSuccess: (data, nextStatus) => {
      if (ticketId) {
        queryClient.setQueryData([`/api/tickets/${ticketId}`, true], data);
      }
      const label = ticketStatusMeta[nextStatus]?.label || nextStatus;
      toast(`工单状态已更新为「${label}」`);
      invalidateAll();
    },
    onError: (e) => toast(e.message, 'error'),
  });

  const assigneeMutation = useMutation({
    mutationFn: (body: { action: 'add' | 'remove' | 'toggle'; user_id?: number }) =>
      api<TicketDetailResponse>(`/api/admin/tickets/${ticketId}/assignees`, {
        method: 'PUT',
        body,
      }),
    onSuccess: (data) => {
      if (ticketId) {
        queryClient.setQueryData([`/api/tickets/${ticketId}`, true], data);
      }
      toast('负责人已更新');
      invalidateAll();
    },
    onError: (e) => toast(e.message, 'error'),
  });

  const metaMutation = useMutation({
    mutationFn: (body: {
      priority?: TicketPriority;
      category?: TicketCategory;
      visibility?: 'admin' | 'operator';
    }) =>
      api<TicketDetailResponse & { escalated?: boolean }>(`/api/admin/tickets/${ticketId}`, {
        method: 'PATCH',
        body,
      }),
    onSuccess: (data) => {
      if (data.escalated) {
        toast('已将此工单转交仅运营者处理');
        invalidateAll();
        void navigate({ to: '/admin', hash: 'tickets' });
        return;
      }
      if (ticketId) {
        queryClient.setQueryData([`/api/tickets/${ticketId}`, true], data);
      }
      toast('工单属性已更新');
      invalidateAll();
    },
    onError: (e) => toast(e.message, 'error'),
  });

  if (!ticketId) {
    return (
      <main id="main" className="main container ticket-page">
        <Empty icon="clipboard" title="工单编号无效" description="请从工单列表或消息箱进入工单。">
          <SiteLink className="btn" href="/settings#tickets">
            返回我的工单
          </SiteLink>
        </Empty>
      </main>
    );
  }

  if (query.isPending) {
    return (
      <main id="main" className="main container ticket-page">
        <Loading />
      </main>
    );
  }

  if (query.error || !query.data) {
    const err = query.error || new Error('工单加载失败');
    return (
      <main id="main" className="main container ticket-page">
        <ErrorState error={err} retry={query.refetch} />
      </main>
    );
  }

  const { ticket, timeline, permissions, eligible_staff = [] } = query.data;
  const isEnded = ticket.status === 'resolved' || ticket.status === 'closed';
  const isAssignedToMe = ticket.assignees?.some((a) => a.id === user?.id) ?? false;
  const backHref = permissions.can_staff ? '/admin#tickets' : '/settings#tickets';
  const backLabel = permissions.can_staff ? '返回后台工单列表' : '返回我的工单';
  const trimmed = content.trim();
  const busy =
    replyMutation.isPending ||
    statusMutation.isPending ||
    assigneeMutation.isPending ||
    metaMutation.isPending;

  const submitReply = (nextStatus?: TicketStatus) => {
    if (!trimmed) {
      toast(
        composerMode === 'internal_note' ? '请先输入内部备注内容' : '请先输入回复内容',
        'error',
      );
      setEditorTab('write');
      requestAnimationFrame(() => textareaRef.current?.focus());
      return;
    }
    replyMutation.mutate({
      content: trimmed,
      kind: permissions.can_note ? composerMode : 'reply',
      ...(nextStatus ? { next_status: nextStatus } : {}),
    });
  };

  const canCompose = permissions.can_staff || !isEnded;

  const quotePost = (source: string, isInternalNote: boolean) => {
    if (!canCompose) return;
    if (isInternalNote && permissions.can_note) {
      setComposerMode('internal_note');
    }
    const quoted = source
      .replace(/\r\n?/g, '\n')
      .trim()
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n');
    setEditorTab('write');
    setContent((prev) => {
      const next = prev.trim() ? `${prev.trimEnd()}\n\n${quoted}\n\n` : `${quoted}\n\n`;
      return next.slice(0, 2000);
    });
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast('工单链接已复制');
    } catch {
      toast('复制失败，请手动复制地址栏链接', 'error');
    }
  };

  const effectiveMode = permissions.can_note ? composerMode : 'reply';

  return (
    <main id="main" className="main container ticket-page">
      <div className="ticket-breadcrumb">
        <SiteLink className="ticket-back" href={backHref}>
          <Icon name="arrow-left" />
          <span>{backLabel}</span>
        </SiteLink>
        <div className="ticket-header__actions">
          <button type="button" className="btn btn--sm btn--ghost" onClick={handleCopyLink}>
            <Icon name="copy" />
            复制链接
          </button>
          <button
            type="button"
            className="btn btn--sm"
            disabled={query.isFetching}
            onClick={() => query.refetch()}
          >
            <Icon name="refresh" />
            刷新
          </button>
        </div>
      </div>

      <header className="ticket-header">
        <div className="ticket-header__top">
          <h1 className="ticket-header__title">
            {ticket.title}
            <span className="ticket-header__num">#{ticket.id}</span>
          </h1>
        </div>

        <div className="ticket-header__meta">
          <TicketStatusBadge status={ticket.status} size="md" />
          <TicketCategoryBadge category={ticket.category} />
          {permissions.can_staff && <TicketPriorityBadge priority={ticket.priority} />}
          <span
            className={`ticket-chip${ticket.visibility === 'operator' ? ' ticket-chip--operator' : ' ticket-chip--subtle'}`}
          >
            <Icon name={ticket.visibility === 'operator' ? 'lock' : 'shield'} />
            {ticketVisibility[ticket.visibility] || '管理员及以上'}
          </span>
          <span>
            <PersonLink
              className="user-link-plain"
              id={ticket.author?.id ?? ticket.user_id}
              username={ticket.author?.username}
            >
              <UserName user={ticket.author || { id: ticket.user_id, username: ticket.username }} />
            </PersonLink>{' '}
            提交于{' '}
            <time dateTime={new Date(ticket.created_at * 1000).toISOString()}>
              {formatTime(ticket.created_at)}
            </time>
            {' · '}
            {ticket.reply_count ?? 0} 条公开回复
            {permissions.can_staff && !!ticket.note_count && ` · ${ticket.note_count} 条内部备注`}
          </span>
        </div>
      </header>

      <div className="ticket-layout">
        {/* 主对话时间线 */}
        <section className="ticket-thread" aria-label="工单对话时间线">
          {/* 原始工单正文 */}
          <article className="ticket-post" data-ticket-opening={ticket.id}>
            <div className="ticket-post__head">
              <div className="ticket-post__author">
                <Avatar
                  user={avatarUser(ticket.author, {
                    id: ticket.user_id,
                    username: ticket.username,
                  })}
                  size="sm"
                />
                <PersonLink
                  className="ticket-post__name"
                  id={ticket.author?.id ?? ticket.user_id}
                  username={ticket.author?.username}
                >
                  <UserName
                    user={ticket.author || { id: ticket.user_id, username: ticket.username }}
                  />
                </PersonLink>
                {ticket.author?.role && (
                  <RoleTag role={ticket.author.role} showRole={ticket.author.show_role} />
                )}
                <span className="ticket-author-pill">提交人</span>
              </div>
              <div className="ticket-post__head-right">
                {canCompose && (
                  <button
                    type="button"
                    className="ticket-post__quote-btn"
                    aria-label="引用工单正文回复"
                    onClick={() => quotePost(ticket.content, false)}
                  >
                    <Icon name="message" />
                    <span>引用</span>
                  </button>
                )}
                <time
                  className="ticket-post__time"
                  dateTime={new Date(ticket.created_at * 1000).toISOString()}
                  title={formatTime(ticket.created_at)}
                >
                  {formatTime(ticket.created_at)}
                </time>
              </div>
            </div>
            <div className="ticket-post__body">
              <TicketMarkdown source={ticket.content} />
            </div>
          </article>

          {/* 时间线：回复、内部备注与状态动态 */}
          {timeline.map((item) => {
            if (item.kind === 'event') {
              const ev = renderEvent(item);
              return (
                <div className="ticket-timeline-slot" key={item.id}>
                  <div className="ticket-event" data-ticket-event={item.id}>
                    <span className={`ticket-event__icon ticket-event__icon--${ev.tone}`}>
                      <Icon name={ev.icon} />
                    </span>
                    <div className="ticket-event__text">
                      {ev.text}
                      <time
                        className="ticket-event__time"
                        dateTime={new Date(item.created_at * 1000).toISOString()}
                        title={formatTime(item.created_at)}
                      >
                        {formatRelativeTime(item.created_at)}
                      </time>
                    </div>
                  </div>
                </div>
              );
            }

            const isNote = item.kind === 'internal_note';
            const isStaffMsg = !isNote && item.author.is_staff;
            return (
              <div className="ticket-timeline-slot" key={item.id}>
                <article
                  className={`ticket-post${isNote ? ' ticket-post--note' : isStaffMsg ? ' ticket-post--staff' : ''}`}
                  data-ticket-message={item.id}
                  data-message-kind={item.kind}
                >
                  <div className="ticket-post__head">
                    <div className="ticket-post__author">
                      <Avatar user={avatarUser(item.author)} size="sm" />
                      <PersonLink
                        className="ticket-post__name"
                        id={item.author.id}
                        username={item.author.username}
                      >
                        <UserName user={item.author} />
                      </PersonLink>
                      {item.author.role && (
                        <RoleTag role={item.author.role} showRole={item.author.show_role} />
                      )}
                      <div className="ticket-post__badges">
                        {isNote ? (
                          <span className="ticket-author-pill ticket-author-pill--note">
                            <Icon name="lock" />
                            内部备注 · 仅工作人员可见
                          </span>
                        ) : item.author.is_author ? (
                          <span className="ticket-author-pill">提交人</span>
                        ) : (
                          <span className="ticket-author-pill ticket-author-pill--staff">
                            工作人员
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="ticket-post__head-right">
                      {canCompose && (
                        <button
                          type="button"
                          className="ticket-post__quote-btn"
                          aria-label={
                            isNote
                              ? `引用 ${personLabel(item.author)} 的内部备注`
                              : `引用 ${personLabel(item.author)} 的回复`
                          }
                          onClick={() => quotePost(item.content, isNote)}
                        >
                          <Icon name="message" />
                          <span>引用</span>
                        </button>
                      )}
                      <time
                        className="ticket-post__time"
                        dateTime={new Date(item.created_at * 1000).toISOString()}
                        title={formatTime(item.created_at)}
                      >
                        {formatTime(item.created_at)}
                      </time>
                    </div>
                  </div>
                  <div className="ticket-post__body">
                    <TicketMarkdown source={item.content} />
                  </div>
                </article>
              </div>
            );
          })}

          {/* 底部回复框或已结束提示 */}
          {!permissions.can_staff && isEnded ? (
            <div className="ticket-closed-banner" data-ticket-closed-banner>
              <div className="ticket-closed-banner__text">
                <TicketStatusBadge status={ticket.status} />
                <span>
                  此工单当前为「
                  {ticketStatusMeta[ticket.status as TicketStatus]?.label || ticket.status}
                  」状态。如需继续补充情况，可以重新打开工单。
                </span>
              </div>
              <button
                type="button"
                className="btn btn--sm"
                disabled={busy}
                onClick={() => statusMutation.mutate('pending')}
              >
                <Icon name="refresh" />
                重新打开工单
              </button>
            </div>
          ) : (
            <form
              className={`ticket-composer${effectiveMode === 'internal_note' ? ' ticket-composer--note' : ''}`}
              onSubmit={(e) => {
                e.preventDefault();
                if (effectiveMode === 'reply' && isEnded) {
                  submitReply('pending');
                } else {
                  submitReply();
                }
              }}
            >
              <div className="ticket-composer__head">
                {permissions.can_note ? (
                  <div className="ticket-composer__modes" role="tablist" aria-label="回复类型">
                    <button
                      type="button"
                      role="tab"
                      className="ticket-composer__mode"
                      aria-selected={effectiveMode === 'reply'}
                      onClick={() => setComposerMode('reply')}
                    >
                      <Icon name="message" />
                      公开回复
                    </button>
                    <button
                      type="button"
                      role="tab"
                      className="ticket-composer__mode"
                      aria-selected={effectiveMode === 'internal_note'}
                      onClick={() => setComposerMode('internal_note')}
                    >
                      <Icon name="lock" />
                      内部备注
                    </button>
                  </div>
                ) : (
                  <strong className="u-fs-sm">追加回复</strong>
                )}
                <span className="u-muted u-fs-xs">支持 Ctrl/⌘ + Enter 快速发送</span>
              </div>

              <div className="ticket-composer__body">
                {effectiveMode === 'internal_note' && (
                  <div className="ticket-composer__notice">
                    <Icon name="lock" />
                    <span>
                      内部备注仅对有权限的工作人员可见，不会向提交人展示，适合多位管理员同步排查进展与交接信息。
                    </span>
                  </div>
                )}

                {permissions.can_staff && effectiveMode === 'reply' && !isEnded && (
                  <div className="ticket-composer__templates" aria-label="常用回复模板">
                    {quickTemplates.map((tpl) => (
                      <button
                        key={tpl}
                        type="button"
                        className="ticket-template-btn"
                        onClick={() => {
                          setEditorTab('write');
                          setContent((prev) => (prev.trim() ? `${prev.trim()}\n${tpl}` : tpl));
                          requestAnimationFrame(() => textareaRef.current?.focus());
                        }}
                      >
                        {tpl.slice(0, 14)}…
                      </button>
                    ))}
                  </div>
                )}

                <TicketMarkdownEditor
                  id={replyInputId}
                  name="content"
                  srLabel={effectiveMode === 'internal_note' ? '内部备注内容' : '回复内容'}
                  textareaRef={textareaRef}
                  textareaClassName="ticket-composer__textarea"
                  maxLength={2000}
                  value={content}
                  onChange={setContent}
                  activeTab={editorTab}
                  onTabChange={setEditorTab}
                  tone={effectiveMode === 'internal_note' ? 'note' : 'default'}
                  showCounter={false}
                  onSubmitShortcut={() => {
                    if (effectiveMode === 'reply' && isEnded) {
                      submitReply('pending');
                    } else {
                      submitReply();
                    }
                  }}
                  placeholder={
                    effectiveMode === 'internal_note'
                      ? '输入仅工作人员可见的排查记录或协作说明（支持 Markdown）…'
                      : isEnded
                        ? '输入回复内容并重新打开此工单（支持 Markdown）…'
                        : permissions.can_staff
                          ? '输入回复内容，提交后将通知工单提交人（支持 Markdown）…'
                          : '补充更多细节或回复工作人员（支持 Markdown）…'
                  }
                />
              </div>

              <div className="ticket-composer__foot">
                <span className="ticket-composer__meta">{content.length} / 2000</span>
                <div className="ticket-composer__actions">
                  {effectiveMode === 'internal_note' ? (
                    <button type="submit" className="btn btn--primary" disabled={busy || !trimmed}>
                      <Icon name="lock" />
                      {replyMutation.isPending ? '提交中…' : '添加内部备注'}
                    </button>
                  ) : isEnded ? (
                    <>
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() => statusMutation.mutate('pending')}
                      >
                        重新打开工单
                      </button>
                      {trimmed && (
                        <button type="submit" className="btn btn--primary" disabled={busy}>
                          {replyMutation.isPending ? '提交中…' : '重新打开并回复'}
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn--ghost"
                        disabled={busy}
                        onClick={() =>
                          trimmed ? submitReply('closed') : statusMutation.mutate('closed')
                        }
                      >
                        {trimmed ? '回复并关闭' : '关闭工单'}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() =>
                          trimmed ? submitReply('resolved') : statusMutation.mutate('resolved')
                        }
                      >
                        <Icon name="check-circle" />
                        {trimmed ? '回复并标记已解决' : '标记已解决'}
                      </button>
                      <button
                        type="submit"
                        className="btn btn--primary"
                        disabled={busy || !trimmed}
                      >
                        <Icon name="send" />
                        {replyMutation.isPending ? '发送中…' : '发送回复'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </form>
          )}
        </section>

        {/* 右侧协作与属性面板 */}
        <aside className="ticket-sidebar" aria-label="工单状态与协作信息">
          {/* 状态控制 */}
          <section className="ticket-side-card">
            <div className="ticket-side-card__head">
              <h2 className="ticket-side-card__title">工单状态</h2>
              <TicketStatusBadge status={ticket.status} />
            </div>
            <p className="u-muted u-fs-xs" style={{ margin: 0 }}>
              {ticketStatusMeta[ticket.status as TicketStatus]?.desc}
            </p>
            {permissions.can_staff ? (
              <div className="ticket-status-actions" role="group" aria-label="切换工单状态">
                {(['pending', 'in_progress', 'resolved', 'closed'] as TicketStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className="ticket-status-btn"
                    aria-pressed={ticket.status === st}
                    disabled={busy}
                    onClick={() => statusMutation.mutate(st)}
                  >
                    <Icon name={ticketStatusMeta[st].icon} />
                    <span>{ticketStatusMeta[st].label}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="ticket-status-actions">
                {isEnded ? (
                  <button
                    type="button"
                    className="btn btn--sm"
                    disabled={busy}
                    onClick={() => statusMutation.mutate('pending')}
                  >
                    重新打开
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn--sm"
                      disabled={busy}
                      onClick={() => statusMutation.mutate('resolved')}
                    >
                      标记已解决
                    </button>
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      disabled={busy}
                      onClick={() => statusMutation.mutate('closed')}
                    >
                      关闭工单
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          {/* 负责人 / 多管理协同 */}
          <section className="ticket-side-card">
            <div className="ticket-side-card__head">
              <h2 className="ticket-side-card__title">负责人 / 协办</h2>
              {permissions.can_assign && (
                <button
                  type="button"
                  className="btn btn--sm btn--ghost"
                  disabled={busy}
                  onClick={() =>
                    assigneeMutation.mutate({ action: isAssignedToMe ? 'remove' : 'add' })
                  }
                >
                  {isAssignedToMe ? '退出协办' : '认领协办'}
                </button>
              )}
            </div>

            {ticket.assignees?.length ? (
              <div className="ticket-assignee-list">
                {ticket.assignees.map((member) => (
                  <div className="ticket-assignee-item" key={member.id}>
                    <div className="ticket-assignee-item__who">
                      <Avatar user={avatarUser(member)} size="xs" />
                      <PersonLink
                        className="ticket-assignee-item__name"
                        id={member.id}
                        username={member.username}
                      >
                        <UserName user={member} />
                      </PersonLink>
                      <RoleTag role={member.role} />
                    </div>
                    {permissions.can_assign && member.id && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`移除负责人 ${personLabel(member)}`}
                        disabled={busy}
                        onClick={() =>
                          assigneeMutation.mutate({ action: 'remove', user_id: member.id! })
                        }
                      >
                        <Icon name="close" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="u-muted u-fs-xs" style={{ margin: 0 }}>
                暂未指派负责人，可由多名工作人员共同认领协助。
              </p>
            )}

            {permissions.can_assign && eligible_staff.length > 0 && (
              <div>
                <button
                  type="button"
                  className="btn btn--sm"
                  style={{ width: '100%' }}
                  aria-expanded={pickerOpen}
                  onClick={() => setPickerOpen((v) => !v)}
                >
                  <Icon name="users" />
                  {pickerOpen ? '收起人员列表' : '指派 / 管理协办人员'}
                </button>
                {pickerOpen && (
                  <div
                    className="ticket-assignee-picker"
                    role="group"
                    aria-label="选择协办工作人员"
                  >
                    {eligible_staff.map((staffMember) => {
                      const assigned =
                        ticket.assignees?.some((a) => a.id === staffMember.id) ?? false;
                      return (
                        <button
                          key={staffMember.id}
                          type="button"
                          className="ticket-assignee-option"
                          aria-pressed={assigned}
                          disabled={busy}
                          onClick={() =>
                            assigneeMutation.mutate({
                              action: assigned ? 'remove' : 'add',
                              user_id: staffMember.id!,
                            })
                          }
                        >
                          <span className="ticket-assignee-item__who">
                            <Avatar user={avatarUser(staffMember)} size="xs" />
                            <span>{personLabel(staffMember)}</span>
                            <RoleTag role={staffMember.role} />
                          </span>
                          {assigned && <Icon name="check" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 工单属性 */}
          <section className="ticket-side-card">
            <h2 className="ticket-side-card__title">工单属性</h2>

            <div className="ticket-side-field">
              <label htmlFor="ticketDetailCategory">分类</label>
              {permissions.can_staff ? (
                <select
                  id="ticketDetailCategory"
                  className="select"
                  value={ticket.category || 'other'}
                  disabled={busy}
                  onChange={(e) =>
                    metaMutation.mutate({ category: e.target.value as TicketCategory })
                  }
                >
                  {Object.entries(ticketCategoryLabels).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              ) : (
                <div>
                  <TicketCategoryBadge category={ticket.category} />
                </div>
              )}
            </div>

            {permissions.can_staff && (
              <div className="ticket-side-field">
                <label htmlFor="ticketDetailPriority">优先级</label>
                <select
                  id="ticketDetailPriority"
                  className="select"
                  value={ticket.priority || 'normal'}
                  disabled={busy}
                  onChange={(e) =>
                    metaMutation.mutate({ priority: e.target.value as TicketPriority })
                  }
                >
                  <option value="low">低</option>
                  <option value="normal">普通</option>
                  <option value="high">高</option>
                  <option value="urgent">紧急</option>
                </select>
              </div>
            )}

            <div className="ticket-side-field">
              <label htmlFor="ticketDetailVisibility">可见范围</label>
              {permissions.can_change_visibility ? (
                <select
                  id="ticketDetailVisibility"
                  className="select"
                  value={ticket.visibility}
                  disabled={busy}
                  onChange={(e) => {
                    const nextVis = e.target.value as 'admin' | 'operator';
                    if (nextVis === 'operator' && user?.role !== 'operator') {
                      setEscalateConfirm(true);
                    } else {
                      metaMutation.mutate({ visibility: nextVis });
                    }
                  }}
                >
                  <option value="admin">管理员及以上</option>
                  <option value="operator">仅运营者</option>
                </select>
              ) : (
                <div>
                  <span className="ticket-chip">
                    {ticketVisibility[ticket.visibility] || '管理员及以上'}
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* 参与人员 */}
          {!!ticket.participants?.length && (
            <section className="ticket-side-card">
              <h2 className="ticket-side-card__title">参与人员 ({ticket.participants.length})</h2>
              <div className="ticket-participants">
                {ticket.participants.map((p) => (
                  <PersonLink
                    className="ticket-participant-link"
                    id={p.id}
                    username={p.username}
                    key={p.id ?? p.username}
                  >
                    <Avatar user={avatarUser(p)} size="xs" />
                    <UserName user={p} />
                  </PersonLink>
                ))}
              </div>
            </section>
          )}

          {/* 提交人核验信息（仅工作人员可见） */}
          {permissions.can_staff && ticket.author && (
            <section className="ticket-side-card">
              <h2 className="ticket-side-card__title">提交人信息</h2>
              <dl className="ticket-submitter-dl">
                <div>
                  <dt>账号</dt>
                  <dd>
                    <PersonLink id={ticket.author.id} username={ticket.author.username}>
                      <UserName user={ticket.author} />
                    </PersonLink>
                  </dd>
                </div>
                <div>
                  <dt>拾光号</dt>
                  <dd>{userHandleLabel(ticket.author) || '—'}</dd>
                </div>
                <div>
                  <dt>身份</dt>
                  <dd>{roleLabels[ticket.author.role] || ticket.author.role}</dd>
                </div>
                <div>
                  <dt>新生号</dt>
                  <dd>{ticket.author.student_number || '未提供'}</dd>
                </div>
                <div>
                  <dt>班级</dt>
                  <dd>{ticket.author.class_name || '未提供'}</dd>
                </div>
              </dl>
            </section>
          )}
        </aside>
      </div>

      {escalateConfirm && (
        <Confirm
          title="将工单调整为仅运营者可见？"
          message="调整后仅运营者与工单提交人可查看此工单，现有普通管理员负责人将被自动移除，你也将退出此工单访问范围。"
          label="确认转交运营者"
          tone="primary"
          pending={metaMutation.isPending}
          onClose={() => setEscalateConfirm(false)}
          onConfirm={() => metaMutation.mutate({ visibility: 'operator' })}
        />
      )}
    </main>
  );
}
