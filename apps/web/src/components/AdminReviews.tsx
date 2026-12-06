import {
  userHandleLabel,
  userPrimaryName,
  userProfilePath,
  userSecondaryNickname,
} from '@sytime/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { api, distance, endpoint, formatTime, money, queryClient, safeUrl } from '../lib/api';
import { useSession } from '../lib/session';
import { useUrlSearch } from '../lib/useUrlSearch';
import { PersonLink } from './PersonLink';
import {
  applicantOf,
  formatDuration,
  formatRelative,
  kindMeta,
  resolveRequestImage,
  ReviewContentShowcase,
  reviewerOf,
} from './ReviewShowcase';
import { SiteLink } from './SiteLink';
import { reviewLabels, statusLabels, type Submission } from './Submissions';
import {
  Avatar,
  Dialog,
  Empty,
  ErrorState,
  Field,
  Icon,
  Loading,
  RoleTag,
  Stars,
  useToast,
} from './ui';
import './AdminReviews.css';

type StatusKey = 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'all';
type SortKey = 'newest' | 'oldest';

type ReviewsResponse = {
  requests: Submission[];
  total: number;
  status_counts?: Record<StatusKey, number>;
  kind_counts?: Record<string, number>;
};

const statusOptions: { key: StatusKey; label: string }[] = [
  { key: 'pending', label: '待审核' },
  { key: 'approved', label: '已通过' },
  { key: 'rejected', label: '未通过' },
  { key: 'withdrawn', label: '已撤回' },
  { key: 'all', label: '全部' },
];

const quickReasons = [
  '内容不符合社区规范，请调整后重新提交',
  '信息不够完整或准确，请补充实用细节',
  '图片不清晰或与提交内容不符，请更换图片',
  '请使用合规且易于辨识的资料内容',
];

function buildConfirmLines(request: Submission): { label: string; value: string }[] {
  const p = request.payload || {};
  const ctx = request.context || {};
  switch (request.kind) {
    case 'username':
      return [
        ...(ctx.current_value ? [{ label: '当前拾光号', value: `@${ctx.current_value}` }] : []),
        { label: '申请拾光号', value: p.value ? `@${String(p.value)}` : '' },
      ];
    case 'nickname':
      return [
        ...(ctx.current_value ? [{ label: '当前昵称', value: ctx.current_value }] : []),
        { label: '申请昵称', value: String(p.value || '（清空昵称）') },
      ];
    case 'signature':
      return [{ label: '申请签名', value: String(p.value || '（清空个性签名）') }];
    case 'avatar':
      return [{ label: '变更内容', value: '更新账号公开头像（见下方预览）' }];
    case 'dish_review':
      return [
        { label: '菜品', value: ctx.dish_name || String(p.name || `#${p.dish_id ?? ''}`) },
        { label: '评分', value: `${p.rating ?? '-'} / 5 分` },
        { label: '评价内容', value: String(p.comment || '').trim() || '仅评分，未填写文字评价' },
      ];
    case 'shop_review': {
      const lines = [
        { label: '店铺', value: ctx.shop_name || `店铺 #${p.shop_id ?? ''}` },
        { label: '评分', value: `${p.rating ?? '-'} / 5 分` },
      ];
      if (p.guests || p.total_price != null) {
        const parts = [
          p.guests ? `${p.guests} 人` : '',
          p.total_price != null ? `总价 ${money(p.total_price)}` : '',
        ].filter(Boolean);
        lines.push({ label: '消费信息', value: parts.join(' · ') });
      }
      lines.push({
        label: '评价内容',
        value: String(p.content || '').trim() || '仅评分，未填写文字评价',
      });
      return lines;
    }
    case 'shop':
      return [
        { label: '店铺名称', value: String(p.name || '') },
        { label: '店铺类型', value: String(p.type || '') },
        { label: '地址', value: String(p.address || '') },
        ...(p.location_note ? [{ label: '位置说明', value: String(p.location_note) }] : []),
      ];
    case 'appeal':
      return [
        ...(ctx.ban_reason ? [{ label: '原封禁原因', value: ctx.ban_reason }] : []),
        { label: '申诉理由', value: String(p.appeal_reason || '') },
      ];
    case 'wiki_create':
    case 'wiki_edit':
      return [
        { label: '词条标题', value: String(p.title || '') },
        { label: '归属文件夹', value: String(p.folder_path || '') },
        { label: '编辑摘要', value: String(p.summary || '') },
      ];
    default:
      return [{ label: '申请内容', value: request.summary || reviewLabels[request.kind] || '' }];
  }
}

export function AdminReviews() {
  const { user } = useSession();
  const toast = useToast();
  const [urlSearch, updateUrlSearch] = useUrlSearch({ pendingSearch: true });
  const searchInputId = useId();
  const status: StatusKey =
    urlSearch.status &&
    ['pending', 'approved', 'rejected', 'withdrawn', 'all'].includes(urlSearch.status)
      ? (urlSearch.status as StatusKey)
      : 'pending';
  const kind = urlSearch.kind && reviewLabels[urlSearch.kind] ? urlSearch.kind : '';
  const sort: SortKey = urlSearch.sort === 'oldest' ? 'oldest' : 'newest';
  const [searchInput, setSearchInput] = useState<string>(() => urlSearch.q || '');
  const [debouncedQ, setDebouncedQ] = useState<string>(() => (urlSearch.q || '').trim());
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<number | null>(
    () => Number(urlSearch.request || new URLSearchParams(location.search).get('request')) || null,
  );
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState<'approve' | 'reject' | null>(null);
  const statusTabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const lastUrlRequest = useRef<number | null>(
    Number(urlSearch.request || new URLSearchParams(location.search).get('request')) || null,
  );
  useEffect(() => {
    const reqId = Number(urlSearch.request) || null;
    if (reqId !== lastUrlRequest.current) {
      lastUrlRequest.current = reqId;
      if (reqId) {
        setSelected(reqId);
        setConfirm(null);
        setReason('');
      }
    }
  }, [urlSearch.request]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedQ((prev) => {
        if (prev !== next) setPage(0);
        return next;
      });
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const queryPath = useMemo(() => {
    const params = new URLSearchParams({
      status,
      sort,
      offset: String(page * 20),
    });
    if (kind) params.set('kind', kind);
    if (debouncedQ) params.set('q', debouncedQ);
    return `/api/admin/reviews?${params.toString()}`;
  }, [status, kind, sort, debouncedQ, page]);

  const query = useQuery(endpoint<ReviewsResponse>(queryPath));
  const detail = useQuery({
    ...endpoint<{ request: Submission }>(`/api/admin/reviews/${selected}`),
    enabled: selected !== null,
  });

  const action = useMutation({
    mutationFn: ({
      path,
      body,
      method = 'POST',
    }: {
      path: string;
      body?: unknown;
      method?: string;
    }) => api(path, { method, body }),
    onSuccess: () => {
      toast('审核结果已提交并通知申请人');
      queryClient.removeQueries({
        predicate: (q) =>
          typeof q.queryKey[0] === 'string' && q.queryKey[0].startsWith('/api/admin/reviews/'),
      });
      queryClient.invalidateQueries();
    },
    onError: (e) => toast(e.message, 'error'),
  });

  const requests = useMemo(() => query.data?.requests ?? [], [query.data?.requests]);
  const total = query.data?.total ?? 0;
  const statusCounts = query.data?.status_counts;
  const kindCounts = useMemo(() => query.data?.kind_counts ?? {}, [query.data?.kind_counts]);
  const request = detail.data?.request;

  const selectedIndex = useMemo(
    () => (selected === null ? -1 : requests.findIndex((item) => item.id === selected)),
    [requests, selected],
  );

  const hasActiveFilters = Boolean(kind || debouncedQ || sort !== 'newest' || status !== 'pending');

  const applyStatus = (next: StatusKey) => {
    setPage(0);
    updateUrlSearch({ status: next === 'pending' ? undefined : next });
  };

  const applyKind = (next: string) => {
    setPage(0);
    updateUrlSearch({ kind: next || undefined });
  };

  const applySort = (next: SortKey) => {
    setPage(0);
    updateUrlSearch({ sort: next === 'newest' ? undefined : next });
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedQ('');
    setPage(0);
    updateUrlSearch({
      status: undefined,
      kind: undefined,
      sort: undefined,
      q: undefined,
    });
  };

  const openDetail = (id: number) => {
    setSelected(id);
    setConfirm(null);
    setReason('');
    action.reset();
  };

  const closeDetail = () => {
    if (action.isPending) return;
    if (confirm) {
      setConfirm(null);
      return;
    }
    setSelected(null);
    setReason('');
    action.reset();
    if (urlSearch.request) updateUrlSearch({ request: undefined });
  };

  const submitDecision = (value: 'approve' | 'reject') => {
    if (selected === null || action.isPending) return;
    action.mutate(
      { path: `/api/admin/reviews/${selected}/decision`, body: { decision: value, reason } },
      {
        onSuccess: () => {
          setSelected(null);
          setConfirm(null);
          setReason('');
          if (urlSearch.request) updateUrlSearch({ request: undefined });
        },
      },
    );
  };

  const allKindTotal = useMemo(
    () => Object.values(kindCounts).reduce((sum, n) => sum + n, 0),
    [kindCounts],
  );

  return (
    <section className="admin-panel review-center">
      <div className="admin-panel__head review-center__head">
        <div>
          <h2>统一审核队列</h2>
          <p>资料变更、社区评价、店铺推荐、Wiki 修订与封禁申诉统一处理；审核后即时通知申请人。</p>
        </div>
        <div className="review-center__head-meta">
          <span className="review-total-badge">
            共 <strong>{total}</strong> 项
          </span>
        </div>
      </div>

      {/* Apple HIG Filter Bar: Status Segmented Control + Search/Sort + Type Scope Chips */}
      <div className="review-filters">
        <div className="review-filters__row">
          <div
            className="segmented review-status-seg"
            role="tablist"
            aria-label="按审核状态筛选"
            onKeyDown={(e) => {
              const idx = statusOptions.findIndex((opt) => opt.key === status);
              const nextIdx =
                e.key === 'ArrowRight'
                  ? (idx + 1) % statusOptions.length
                  : e.key === 'ArrowLeft'
                    ? (idx - 1 + statusOptions.length) % statusOptions.length
                    : e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? statusOptions.length - 1
                        : -1;
              if (nextIdx >= 0) {
                e.preventDefault();
                applyStatus(statusOptions[nextIdx].key);
                statusTabRefs.current[nextIdx]?.focus();
              }
            }}
          >
            {statusOptions.map((opt, idx) => {
              const count = statusCounts?.[opt.key];
              return (
                <button
                  key={opt.key}
                  ref={(el) => {
                    statusTabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  className="segmented__item review-status-seg__item"
                  aria-selected={status === opt.key}
                  tabIndex={status === opt.key ? 0 : -1}
                  onClick={() => applyStatus(opt.key)}
                >
                  <span>{opt.label}</span>
                  {count !== undefined && (
                    <span className="review-count-pill" aria-hidden="true">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="review-filters__controls">
            <div className="review-search">
              <label htmlFor={searchInputId} className="visually-hidden">
                搜索申请
              </label>
              <Icon name="search" className="review-search__icon" />
              <input
                id={searchInputId}
                type="search"
                className="input review-search__input"
                placeholder="搜索姓名、用户名、#编号或内容"
                value={searchInput}
                maxLength={60}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              {searchInput && (
                <button
                  type="button"
                  className="review-search__clear"
                  aria-label="清空搜索"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedQ('');
                    setPage(0);
                  }}
                >
                  <Icon name="close" />
                </button>
              )}
            </div>

            <div className="review-sort" role="group" aria-label="排序方式">
              <button
                type="button"
                className="review-sort__btn"
                aria-pressed={sort === 'newest'}
                onClick={() => applySort('newest')}
              >
                最新提交
              </button>
              <button
                type="button"
                className="review-sort__btn"
                aria-pressed={sort === 'oldest'}
                onClick={() => applySort('oldest')}
              >
                最早提交
              </button>
            </div>

            {hasActiveFilters && (
              <button type="button" className="btn btn--sm btn--ghost" onClick={resetFilters}>
                重置筛选
              </button>
            )}
          </div>
        </div>

        <div className="review-scope-bar" role="group" aria-label="按申请类型筛选">
          <button
            type="button"
            className="review-scope-chip"
            aria-pressed={kind === ''}
            onClick={() => applyKind('')}
          >
            <span>全部类型</span>
            <span className="review-scope-chip__count">{allKindTotal}</span>
          </button>
          {Object.entries(reviewLabels).map(([k, label]) => {
            const count = kindCounts[k] ?? 0;
            const meta = kindMeta[k] || { icon: 'clipboard', hue: 'stone', short: label };
            const isSelected = kind === k;
            return (
              <button
                key={k}
                type="button"
                className={`review-scope-chip${count === 0 && !isSelected ? ' is-zero' : ''}`}
                aria-pressed={isSelected}
                onClick={() => applyKind(isSelected ? '' : k)}
              >
                <Icon name={meta.icon} />
                <span>{label}</span>
                <span className="review-scope-chip__count">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Queue List */}
      {query.isPending ? (
        <div className="review-state-pad">
          <Loading />
        </div>
      ) : query.error ? (
        <div className="review-state-pad">
          <ErrorState error={query.error} retry={query.refetch} />
        </div>
      ) : requests.length > 0 ? (
        <ul className="review-list" role="list" aria-label="审核申请列表">
          {requests.map((r) => {
            const meta = kindMeta[r.kind] || { icon: 'clipboard', hue: 'stone', short: r.kind };
            const applicantName = userPrimaryName(applicantOf(r));
            const applicantNick = userSecondaryNickname(applicantOf(r));
            const reviewerName = r.reviewer_id ? userPrimaryName(reviewerOf(r)) : '';
            const preview = r.preview;
            const thumbUrl = safeUrl(preview?.image_url);
            return (
              <li key={r.id} className={`review-item${selected === r.id ? ' is-selected' : ''}`}>
                <div className="review-item__icon" data-hue={meta.hue} aria-hidden="true">
                  <Icon name={meta.icon} />
                </div>

                <div className="review-item__main">
                  <div className="review-item__top">
                    <span className="review-item__kind">{reviewLabels[r.kind] || r.kind}</span>
                    <span className="review-item__id">#{r.id}</span>
                    <span className={`review-status review-status--${r.status}`}>
                      {statusLabels[r.status] || r.status}
                    </span>
                    {preview?.has_image && (
                      <span className="review-inline-tag">
                        <Icon name="image" />
                        {preview.image_count > 1 ? `${preview.image_count} 张配图` : '含图片'}
                      </span>
                    )}
                    {r.user_id === user?.id && (
                      <span className="review-inline-tag review-inline-tag--self">本人提交</span>
                    )}
                    {r.applicant_status === 'banned' && r.kind !== 'appeal' && (
                      <span className="review-inline-tag review-inline-tag--danger">
                        账号已封禁
                      </span>
                    )}
                  </div>

                  {/* Always show application content preview (pending, approved, rejected, withdrawn) */}
                  <div className="review-item__content">
                    {preview?.rating != null && (
                      <span className="review-item__rating">
                        <Stars rating={preview.rating} />
                        <b>{preview.rating.toFixed(1)}</b>
                      </span>
                    )}
                    {preview?.title && (
                      <strong className="review-item__title">{preview.title}</strong>
                    )}
                    {preview?.shop_type && (
                      <span className="review-meta-chip">{preview.shop_type}</span>
                    )}
                    {preview?.folder_path && (
                      <span className="review-meta-chip">{preview.folder_path}</span>
                    )}
                    {preview?.per_person != null && (
                      <span className="review-meta-chip">人均 {money(preview.per_person)}</span>
                    )}
                    {preview?.campus_distance_m != null && (
                      <span className="review-meta-chip">
                        距校 {distance(preview.campus_distance_m)}
                      </span>
                    )}
                  </div>
                  {preview?.detail && <p className="review-item__snippet">{preview.detail}</p>}

                  {r.reason && (
                    <p className="review-item__note">
                      <span>处理说明：</span>
                      {r.reason}
                    </p>
                  )}

                  <div className="review-item__meta">
                    <span className="review-item__person">
                      <Avatar user={applicantOf(r)} size="xs" />
                      <PersonLink id={r.user_id} username={r.username} className="review-item__name">
                        {applicantName}
                        {applicantNick && <span className="user-name__nick"> {applicantNick}</span>}
                      </PersonLink>
                      <span className="review-item__handle">{userHandleLabel(applicantOf(r))}</span>
                      <RoleTag role={r.role} />
                    </span>

                    <span className="review-item__dot" aria-hidden="true">
                      ·
                    </span>
                    <time
                      className="review-item__time"
                      dateTime={new Date(r.created_at * 1000).toISOString()}
                      title={formatTime(r.created_at)}
                    >
                      提交于 {formatTime(r.created_at)}
                    </time>

                    {r.reviewed_at && (
                      <>
                        <span className="review-item__dot" aria-hidden="true">
                          ·
                        </span>
                        <span className="review-item__reviewer">
                          {r.status === 'withdrawn' ? (
                            `撤回于 ${formatTime(r.reviewed_at)}`
                          ) : (
                            <>
                              审核人：
                              <PersonLink id={r.reviewer_id} username={r.reviewer_username}>
                                {reviewerName}
                              </PersonLink>
                              （
                              {formatTime(r.reviewed_at)}）
                            </>
                          )}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="review-item__aside">
                  {thumbUrl && (
                    <img
                      className="review-item__thumb"
                      src={thumbUrl}
                      alt={`${reviewLabels[r.kind] || '申请'}配图缩略图`}
                      loading="lazy"
                    />
                  )}
                  <div className="review-item__actions">
                    {r.status === 'approved' && r.target_url && (
                      <SiteLink className="btn btn--sm btn--ghost" href={r.target_url}>
                        查看已发布
                        <Icon name="external" />
                      </SiteLink>
                    )}
                    <button
                      type="button"
                      className={`btn btn--sm${r.status === 'pending' ? ' btn--secondary' : ''}`}
                      onClick={() => openDetail(r.id)}
                    >
                      查看详情
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="review-state-pad">
          <Empty
            title={hasActiveFilters ? '没有符合条件的申请' : '当前没有待审核申请'}
            description={
              hasActiveFilters
                ? '可以尝试切换状态、放宽类型或清空搜索关键词。'
                : '新的用户资料变更、社区评价、店铺推荐和 Wiki 提交会第一时间出现在这里。'
            }
            icon={hasActiveFilters ? 'search' : 'check-circle'}
          >
            {hasActiveFilters && (
              <button type="button" className="btn btn--sm" onClick={resetFilters}>
                重置筛选条件
              </button>
            )}
          </Empty>
        </div>
      )}

      {total > 20 && (
        <div className="admin-pagination">
          <span>
            共 {total} 项 · 第 {page + 1} / {Math.ceil(total / 20)} 页
          </span>
          <button
            type="button"
            className="btn btn--sm"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            上一页
          </button>
          <button
            type="button"
            className="btn btn--sm"
            disabled={(page + 1) * 20 >= total}
            onClick={() => setPage((p) => p + 1)}
          >
            下一页
          </button>
        </div>
      )}

      {selected !== null && (
        <Dialog
          className={confirm ? 'dialog--confirm' : 'dialog--wide dialog--sheet review-dialog'}
          id="reviewDetail"
          title={confirm ? (confirm === 'approve' ? '确认通过申请' : '确认不通过') : '审核申请'}
          onClose={closeDetail}
        >
          {confirm ? (
            <form
              className="dialog__form"
              onSubmit={(e) => {
                e.preventDefault();
                submitDecision(confirm);
              }}
            >
              <div className="dialog__body stack">
                <div className="review-confirm-head">
                  <span
                    className={`dialog__icon${confirm === 'reject' ? ' dialog__icon--danger' : ''}`}
                    aria-hidden="true"
                  >
                    <Icon name={confirm === 'approve' ? 'shield-check' : 'alert-circle'} />
                  </span>
                  <div>
                    <p className="review-confirm-title">
                      {reviewLabels[request?.kind || '']} #{selected}
                    </p>
                    <p className="review-confirm-sub">
                      申请人：
                      <PersonLink id={request?.user_id} username={request?.username}>
                        <strong>{userPrimaryName(applicantOf(request))}</strong>
                      </PersonLink>{' '}
                      <span>{userHandleLabel(applicantOf(request))}</span>
                    </p>
                  </div>
                </div>

                {/* Show submitted content preview right inside both Approve & Reject confirmations */}
                {request && (
                  <div className="review-confirm-card">
                    <span className="review-compare__label">本次申请内容</span>
                    <dl className="review-confirm-dl">
                      {buildConfirmLines(request).map((line) => (
                        <div key={line.label}>
                          <dt>{line.label}</dt>
                          <dd>{line.value}</dd>
                        </div>
                      ))}
                    </dl>
                    {(() => {
                      const img = resolveRequestImage(request);
                      return img ? (
                        <img className="review-confirm-thumb" src={img.src} alt={img.caption} />
                      ) : null;
                    })()}
                  </div>
                )}

                <p className="review-confirm-desc">
                  {confirm === 'approve'
                    ? '通过后申请立即生效，并向申请人发送结果通知。'
                    : '申请将不予发布，并向申请人发送以下原因。'}
                </p>

                {reason && <p className="callout prose">{reason}</p>}

                {action.error && (
                  <p role="alert" className="field__error">
                    {action.error.message}
                  </p>
                )}
              </div>

              <div className="dialog__foot">
                <button
                  type="button"
                  className="btn"
                  disabled={action.isPending}
                  autoFocus
                  onClick={() => setConfirm(null)}
                >
                  返回检查
                </button>
                <button
                  type="submit"
                  className={`btn btn--${confirm === 'approve' ? 'primary' : 'danger'}`}
                  disabled={action.isPending}
                >
                  {action.isPending ? '处理中…' : confirm === 'approve' ? '确认通过' : '确认不通过'}
                </button>
              </div>
            </form>
          ) : (
            <div className="dialog__body review-dialog__body">
              {detail.isPending ? (
                <Loading />
              ) : detail.error ? (
                <ErrorState error={detail.error} retry={detail.refetch} />
              ) : (
                request && (
                  <div className="review-detail-flow">
                    {/* Top Summary Bar + Queue Prev/Next Stepper */}
                    <div className="review-detail-bar">
                      <div className="review-detail-bar__left">
                        <span
                          className="review-item__icon review-item__icon--sm"
                          data-hue={(kindMeta[request.kind] || { hue: 'stone' }).hue}
                          aria-hidden="true"
                        >
                          <Icon name={(kindMeta[request.kind] || { icon: 'clipboard' }).icon} />
                        </span>
                        <strong>{reviewLabels[request.kind] || request.kind}</strong>
                        <span className="review-item__id">#{request.id}</span>
                        <span className={`review-status review-status--${request.status}`}>
                          {statusLabels[request.status] || request.status}
                        </span>
                      </div>

                      {selectedIndex >= 0 && requests.length > 1 && (
                        <div className="review-stepper" role="group" aria-label="切换队列中的申请">
                          <span className="review-stepper__pos">
                            {selectedIndex + 1} / {requests.length}
                          </span>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label="上一条申请"
                            disabled={selectedIndex <= 0}
                            onClick={() => openDetail(requests[selectedIndex - 1].id)}
                          >
                            <Icon name="chevron-left" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label="下一条申请"
                            disabled={selectedIndex >= requests.length - 1}
                            onClick={() => openDetail(requests[selectedIndex + 1].id)}
                          >
                            <Icon name="chevron-right" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Applicant Card */}
                    <section className="review-card" aria-label="申请人信息">
                      <div className="review-card__head">
                        <h3>申请人信息</h3>
                        <SiteLink
                          className="review-inline-link"
                          href={
                            user?.id === request.user_id
                              ? '/profile'
                              : userProfilePath(applicantOf(request))
                          }
                        >
                          查看主页 <Icon name="external" />
                        </SiteLink>
                      </div>
                      <div className="review-person-card">
                        <Avatar user={applicantOf(request)} size="md" />
                        <div className="review-person-card__body">
                          <div className="review-person-card__name-row">
                            <PersonLink id={request.user_id} username={request.username}>
                              <strong>{userPrimaryName(applicantOf(request))}</strong>
                              {userSecondaryNickname(applicantOf(request)) && (
                                <span className="user-name__nick">
                                  {' '}
                                  {userSecondaryNickname(applicantOf(request))}
                                </span>
                              )}
                            </PersonLink>
                            <RoleTag role={request.role} />
                            <span className="review-meta-chip">
                              {request.auth_source === 'sso' ? '社盟实名账号' : '本地账号'}
                            </span>
                            {request.applicant_status === 'banned' && (
                              <span className="review-status review-status--rejected">已封禁</span>
                            )}
                          </div>
                          <div className="review-person-card__sub">
                            <span>{userHandleLabel(applicantOf(request))}</span>
                            <span>UID {request.user_id}</span>
                            {request.auth_source === 'sso' && (
                              <>
                                <span>新生号：{request.student_number || '未提供'}</span>
                                <span>班级：{request.class_name || '未提供'}</span>
                              </>
                            )}
                            <span title={formatTime(request.created_at)}>
                              提交于 {formatTime(request.created_at)}（
                              {formatRelative(request.created_at)}）
                            </span>
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* Proactive Contextual Warnings */}
                    {request.status === 'pending' && request.user_id === user?.id && (
                      <div className="review-alert review-alert--danger" role="status">
                        <Icon name="alert-circle" />
                        <span>请由其他管理员处理你的申请。</span>
                      </div>
                    )}
                    {request.status === 'pending' &&
                      request.applicant_status === 'banned' &&
                      request.kind !== 'appeal' && (
                        <div className="review-alert review-alert--warn" role="status">
                          <Icon name="alert-triangle" />
                          <span>
                            该申请人当前处于封禁状态
                            {request.ban_reason ? `（封禁原因：${request.ban_reason}）` : ''}
                            ，系统不允许通过其非申诉申请，请核对后选择拒绝。
                          </span>
                        </div>
                      )}
                    {request.status === 'pending' && request.context?.wiki_manual_locked && (
                      <div className="review-alert review-alert--warn" role="status">
                        <Icon name="lock" />
                        <span>
                          目标 Wiki 词条当前处于手动锁定状态
                          {request.context.wiki_lock_reason
                            ? `（锁定说明：${request.context.wiki_lock_reason}）`
                            : ''}
                          。如需通过，请先在「Wiki 管理」中解除锁定，或直接拒绝该修改申请。
                        </span>
                      </div>
                    )}
                    {request.status === 'pending' &&
                      (request.context?.shop_exists === false ||
                        request.context?.dish_exists === false ||
                        request.context?.wiki_deleted) && (
                        <div className="review-alert review-alert--warn" role="status">
                          <Icon name="alert-triangle" />
                          <span>关联的目标内容已不存在，无法发布生效，请拒绝该申请。</span>
                        </div>
                      )}

                    {/* Application Content Card (ALWAYS visible regardless of status!) */}
                    <section className="review-card" aria-label="申请内容">
                      <div className="review-card__head">
                        <h3>申请内容</h3>
                        {request.status === 'approved' && request.context?.target_url && (
                          <SiteLink
                            className="review-inline-link"
                            href={request.context.target_url}
                          >
                            查看已发布内容 <Icon name="external" />
                          </SiteLink>
                        )}
                      </div>
                      <ReviewContentShowcase request={request} />
                    </section>

                    {/* Handled Outcome Card */}
                    {request.status !== 'pending' && (
                      <section className="review-card review-outcome" aria-label="审核处理记录">
                        <div className="review-card__head">
                          <h3>处理记录</h3>
                          <span className={`review-status review-status--${request.status}`}>
                            {statusLabels[request.status] || request.status}
                          </span>
                        </div>
                        <div className="review-outcome__grid">
                          <div>
                            <span className="review-compare__label">
                              {request.status === 'withdrawn' ? '操作人' : '审核人'}
                            </span>
                            {request.status === 'withdrawn' ? (
                              <p className="review-outcome__val">申请人自行撤回</p>
                            ) : (
                              <div className="review-outcome__person">
                                <Avatar user={reviewerOf(request)} size="xs" />
                                <PersonLink id={request.reviewer_id} username={request.reviewer_username}>
                                  <strong>{userPrimaryName(reviewerOf(request))}</strong>
                                </PersonLink>
                                <span className="review-item__handle">
                                  {userHandleLabel(reviewerOf(request))}
                                </span>
                                {request.reviewer_id && (
                                  <span className="review-item__handle">
                                    UID {request.reviewer_id}
                                  </span>
                                )}
                                <RoleTag role={request.reviewer_role} />
                              </div>
                            )}
                          </div>
                          <div>
                            <span className="review-compare__label">处理时间</span>
                            <p className="review-outcome__val">
                              {request.reviewed_at ? formatTime(request.reviewed_at) : '未记录'}
                              {formatDuration(request.created_at, request.reviewed_at) && (
                                <small className="review-outcome__dur">
                                  （{formatDuration(request.created_at, request.reviewed_at)}）
                                </small>
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="review-outcome__reason">
                          <span className="review-compare__label">处理说明</span>
                          <p className={request.reason ? 'callout prose' : 'u-muted'}>
                            {request.reason || '未填写处理说明'}
                          </p>
                        </div>
                      </section>
                    )}

                    {/* Decision Composer (Pending only) */}
                    {request.status === 'pending' && (
                      <section className="review-card review-decision-card" aria-label="审核决定">
                        <div className="review-card__head">
                          <h3>审核决定</h3>
                          <span className="review-char-count" aria-live="off">
                            {reason.length} / 500
                          </span>
                        </div>
                        <Field label="处理说明（拒绝时必填）">
                          <textarea
                            className="textarea"
                            maxLength={500}
                            rows={3}
                            placeholder="填写补充说明或拒绝理由，提交后会同步发送至申请人消息箱…"
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                          />
                        </Field>
                        <div
                          className="review-quick-reasons"
                          role="group"
                          aria-label="常用处理说明"
                        >
                          <span className="review-quick-reasons__label">快捷填充：</span>
                          {quickReasons.map((tpl) => (
                            <button
                              key={tpl}
                              type="button"
                              className="review-quick-chip"
                              onClick={() => setReason(tpl)}
                            >
                              {tpl}
                            </button>
                          ))}
                        </div>
                        <div className="review-decision-foot">
                          <p className="field__hint">
                            结果会即时送达申请人消息箱；确认步骤可再次核对申请内容。
                          </p>
                          <div className="review-decision-actions">
                            <button
                              type="button"
                              className="btn btn--danger-quiet"
                              disabled={
                                action.isPending || !reason.trim() || request.user_id === user?.id
                              }
                              title={!reason.trim() ? '拒绝申请前请先填写处理说明' : undefined}
                              onClick={() => setConfirm('reject')}
                            >
                              拒绝申请
                            </button>
                            <button
                              type="button"
                              className="btn btn--primary"
                              disabled={action.isPending || request.user_id === user?.id}
                              onClick={() => setConfirm('approve')}
                            >
                              审核通过
                            </button>
                          </div>
                        </div>
                      </section>
                    )}
                  </div>
                )
              )}
            </div>
          )}
        </Dialog>
      )}
    </section>
  );
}
