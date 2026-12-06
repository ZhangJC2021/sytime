import { stripMarkdown } from '@sytime/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { api, endpoint, formatTime, queryClient } from '../lib/api';
import { useSession } from '../lib/session';
import { PersonLink } from './PersonLink';
import { SiteLink } from './SiteLink';
import {
  avatarUser,
  formatRelativeTime,
  personLabel,
  ticketCategoryLabels,
  TicketCategoryBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
  type Ticket,
  type TicketPerson,
} from './Tickets';
import { Avatar, Empty, ErrorState, Icon, Loading, useToast } from './ui';

type StatusTab = 'open' | 'pending' | 'in_progress' | 'resolved' | 'closed' | 'all';
type SortKey = 'updated' | 'newest' | 'oldest' | 'priority';

interface AdminTicketsResponse {
  tickets: Ticket[];
  total: number;
  status_counts: Record<StatusTab, number>;
  staff: TicketPerson[];
}

const statusTabs: { key: StatusTab; label: string }[] = [
  { key: 'open', label: '未结束' },
  { key: 'pending', label: '待处理' },
  { key: 'in_progress', label: '处理中' },
  { key: 'resolved', label: '已解决' },
  { key: 'closed', label: '已关闭' },
  { key: 'all', label: '全部' },
];

export function AdminTickets() {
  const { user } = useSession();
  const toast = useToast();
  const headingId = useId();
  const [status, setStatus] = useState<StatusTab>('open');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState('');
  const [visibility, setVisibility] = useState('');
  const [assignee, setAssignee] = useState('');
  const [sort, setSort] = useState<SortKey>('updated');
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);

  const params = new URLSearchParams();
  params.set('status', status);
  params.set('sort', sort);
  params.set('limit', '20');
  params.set('offset', String(page * 20));
  if (category) params.set('category', category);
  if (priority) params.set('priority', priority);
  if (visibility) params.set('visibility', visibility);
  if (assignee) params.set('assignee', assignee);
  if (q) params.set('q', q);

  const query = useQuery(endpoint<AdminTicketsResponse>(`/api/admin/tickets?${params}`));

  const claimMutation = useMutation({
    mutationFn: (ticketId: number) =>
      api(`/api/admin/tickets/${ticketId}/assignees`, {
        method: 'PUT',
        body: { action: 'add' },
      }),
    onSuccess: () => {
      toast('已认领该工单');
      queryClient.invalidateQueries({ queryKey: ['/api/admin/tickets'] });
      queryClient.invalidateQueries();
    },
    onError: (e) => toast(e.message, 'error'),
  });

  const hasFilters = Boolean(category || priority || visibility || assignee || q);
  const resetFilters = () => {
    setCategory('');
    setPriority('');
    setVisibility('');
    setAssignee('');
    setSearchInput('');
    setQ('');
    setPage(0);
  };

  const counts = query.data?.status_counts;
  const total = query.data?.total ?? 0;

  return (
    <section className="admin-panel admin-tickets">
      <div className="admin-panel__head">
        <div>
          <h2 id={headingId}>工单列表</h2>
          <p>按列表管理用户反馈与求助，进入独立工单页支持多轮回复、内部备注与多人协办。</p>
        </div>
        <div className="review-center__head-meta">
          <span className="review-total-badge">
            当前筛选 <strong>{total}</strong> 条
          </span>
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

      <div className="admin-tickets__filters">
        <div className="admin-tickets__row">
          <div className="segmented review-status-seg" role="tablist" aria-label="按工单状态筛选">
            {statusTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                className="review-status-seg__item"
                aria-selected={status === tab.key}
                onClick={() => {
                  setStatus(tab.key);
                  setPage(0);
                }}
              >
                <span>{tab.label}</span>
                {counts && <span className="review-count-pill">{counts[tab.key] ?? 0}</span>}
              </button>
            ))}
          </div>

          <div className="admin-tickets__controls">
            <div className="review-search">
              <Icon name="search" className="review-search__icon" />
              <input
                type="search"
                className="input review-search__input"
                aria-label="搜索工单"
                placeholder="搜索编号、标题、内容或提交人…"
                value={searchInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchInput(val);
                  if (!val) {
                    setQ('');
                    setPage(0);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    setQ(searchInput.trim());
                    setPage(0);
                  }
                }}
              />
            </div>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => {
                setQ(searchInput.trim());
                setPage(0);
              }}
            >
              搜索
            </button>
          </div>
        </div>

        <div className="admin-tickets__selects">
          <select
            className="select"
            aria-label="按分类筛选"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(0);
            }}
          >
            <option value="">全部分类</option>
            {Object.entries(ticketCategoryLabels).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            className="select"
            aria-label="按优先级筛选"
            value={priority}
            onChange={(e) => {
              setPriority(e.target.value);
              setPage(0);
            }}
          >
            <option value="">全部优先级</option>
            <option value="urgent">紧急</option>
            <option value="high">高</option>
            <option value="normal">普通</option>
            <option value="low">低</option>
          </select>

          <select
            className="select"
            aria-label="按负责人筛选"
            value={assignee}
            onChange={(e) => {
              setAssignee(e.target.value);
              setPage(0);
            }}
          >
            <option value="">全部负责人</option>
            <option value="me">指派给我</option>
            <option value="unassigned">未指派</option>
            {query.data?.staff.map((member) => (
              <option key={member.id} value={String(member.id)}>
                {personLabel(member)}
              </option>
            ))}
          </select>

          {user?.role === 'operator' && (
            <select
              className="select"
              aria-label="按可见范围筛选"
              value={visibility}
              onChange={(e) => {
                setVisibility(e.target.value);
                setPage(0);
              }}
            >
              <option value="">全部范围</option>
              <option value="admin">管理员及以上</option>
              <option value="operator">仅运营者</option>
            </select>
          )}

          <select
            className="select"
            aria-label="排序方式"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as SortKey);
              setPage(0);
            }}
          >
            <option value="updated">最近更新</option>
            <option value="newest">最新提交</option>
            <option value="oldest">最早提交</option>
            <option value="priority">优先级最高</option>
          </select>

          {hasFilters && (
            <button type="button" className="btn btn--sm btn--ghost" onClick={resetFilters}>
              重置筛选
            </button>
          )}
        </div>
      </div>

      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorState error={query.error} retry={query.refetch} />
      ) : !query.data?.tickets.length ? (
        <Empty
          icon="clipboard"
          title="当前筛选下暂无工单"
          description={hasFilters ? '可以尝试清空搜索或切换筛选条件。' : '所有工单都已处理完毕。'}
        >
          {hasFilters && (
            <button type="button" className="btn btn--sm" onClick={resetFilters}>
              清除筛选
            </button>
          )}
        </Empty>
      ) : (
        <div
          className="admin-tickets__table-wrap"
          tabIndex={0}
          role="region"
          aria-labelledby={headingId}
        >
          <table className="admin-tickets__table">
            <thead>
              <tr>
                <th scope="col">工单</th>
                <th scope="col">提交人</th>
                <th scope="col">负责人</th>
                <th scope="col">状态</th>
                <th scope="col">动态</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {query.data.tickets.map((t) => {
                const isAssignedToMe = t.assignees?.some((a) => a.id === user?.id);
                const canQuickClaim =
                  !isAssignedToMe &&
                  t.user_id !== user?.id &&
                  (t.status === 'pending' || t.status === 'in_progress');
                const updatedAt = t.updated_at || t.last_reply_at || t.created_at;
                return (
                  <tr key={t.id} data-ticket-row={t.id}>
                    <th scope="row">
                      <div className="ticket-row__main">
                        <div className="ticket-row__headline">
                          <span className="ticket-row__id">#{t.id}</span>
                          <SiteLink className="ticket-row__title" href={`/ticket?id=${t.id}`}>
                            {t.title}
                          </SiteLink>
                        </div>
                        <div className="ticket-row__tags">
                          <TicketCategoryBadge category={t.category} />
                          {t.priority && t.priority !== 'normal' && (
                            <TicketPriorityBadge priority={t.priority} />
                          )}
                          {t.visibility === 'operator' && (
                            <span className="ticket-chip ticket-chip--operator">
                              <Icon name="lock" />
                              仅运营者
                            </span>
                          )}
                        </div>
                        <p className="ticket-row__snippet">
                          {t.last_reply_excerpt
                            ? `${t.last_reply_by || '回复'}：${stripMarkdown(t.last_reply_excerpt)}`
                            : stripMarkdown(t.content)}
                        </p>
                      </div>
                    </th>
                    <td>
                      <div className="ticket-row__person">
                        <Avatar
                          user={avatarUser(t.author, { id: t.user_id, username: t.username })}
                          size="xs"
                        />
                        <PersonLink id={t.user_id} username={t.author?.username}>
                          {personLabel(t.author, t.username)}
                        </PersonLink>
                      </div>
                    </td>
                    <td>
                      <div className="ticket-row__assignees">
                        {t.assignees?.length ? (
                          t.assignees.map((a) => (
                            <span className="ticket-assignee-chip" key={a.id}>
                              <Avatar user={avatarUser(a)} size="xs" />
                              <span>{personLabel(a)}</span>
                            </span>
                          ))
                        ) : (
                          <span className="u-muted u-fs-xs">未指派</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <TicketStatusBadge status={t.status} />
                    </td>
                    <td>
                      <div className="ticket-row__activity">
                        <span className="ticket-row__counts">
                          <span className="ticket-row__count" title="公开回复数">
                            <Icon name="message" />
                            {t.reply_count ?? 0}
                          </span>
                          {!!t.note_count && (
                            <span
                              className="ticket-row__count ticket-row__count--note"
                              title="内部备注数"
                            >
                              <Icon name="lock" />
                              {t.note_count}
                            </span>
                          )}
                        </span>
                        <span className="u-muted" title={formatTime(updatedAt)}>
                          {formatRelativeTime(updatedAt)}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="ticket-row__actions">
                        {canQuickClaim && (
                          <button
                            type="button"
                            className="btn btn--sm btn--ghost"
                            disabled={claimMutation.isPending}
                            onClick={() => claimMutation.mutate(t.id)}
                          >
                            认领
                          </button>
                        )}
                        <SiteLink className="btn btn--sm" href={`/ticket?id=${t.id}`}>
                          进入
                          <Icon name="arrow-right" />
                        </SiteLink>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {total > 20 && (
        <div className="admin-pagination">
          <span>
            共 {total} 条 · 第 {page + 1} 页
          </span>
          <button
            type="button"
            className="btn btn--sm"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            上一页
          </button>
          <button
            type="button"
            className="btn btn--sm"
            disabled={(page + 1) * 20 >= total}
            onClick={() => setPage(page + 1)}
          >
            下一页
          </button>
        </div>
      )}
    </section>
  );
}
