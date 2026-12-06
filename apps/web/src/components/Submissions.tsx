import { atLeast, type Role } from '@sytime/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { api, distance, endpoint, formatTime, money, queryClient, safeUrl } from '../lib/api';
import { useSession } from '../lib/session';
import { useUrlSearch } from '../lib/useUrlSearch';
import {
  formatDuration,
  formatRelative,
  kindMeta,
  ReviewContentShowcase,
} from './ReviewShowcase';
import { SiteLink } from './SiteLink';
import { Dialog, Empty, ErrorState, Icon, Loading, Stars, useToast } from './ui';
import './AdminReviews.css';

export const reviewLabels: Record<string, string> = {
  username: '拾光号',
  avatar: '头像',
  nickname: '昵称',
  signature: '个性签名',
  dish_review: '菜品评价',
  shop: '店铺推荐',
  shop_review: '店铺评价',
  appeal: '封禁申诉',
  wiki_create: 'Wiki 新建词条',
  wiki_edit: 'Wiki 修改词条',
};
export const statusLabels: Record<string, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '未通过',
  withdrawn: '已撤回',
};
export type SubmissionPreview = {
  title: string;
  detail: string;
  has_image: boolean;
  image_url: string;
  image_count: number;
  rating?: number;
  dish_id?: number;
  shop_id?: number;
  shop_type?: string;
  campus_distance_m?: number;
  campus_walk_min?: number;
  guests?: number;
  total_price?: number;
  per_person?: number;
  folder_path?: string;
};
export type SubmissionContext = {
  target_url?: string;
  current_value?: string;
  published_image_url?: string;
  image_from_current_profile?: boolean;
  shop_exists?: boolean;
  shop_name?: string;
  shop_type?: string;
  shop_address?: string;
  dish_exists?: boolean;
  dish_name?: string;
  ban_reason?: string;
  allow_appeal?: boolean;
  wiki_entry_id?: number;
  wiki_manual_locked?: boolean;
  wiki_lock_reason?: string;
  wiki_deleted?: boolean;
};
export type Submission = {
  id: number;
  kind: string;
  status: string;
  reason: string;
  summary?: string;
  target_url?: string;
  user_id: number;
  real_name?: string;
  username?: string | null;
  nickname?: string;
  avatar_url?: string;
  role?: Role;
  applicant_status?: 'active' | 'banned';
  auth_source?: 'local' | 'sso';
  student_number?: string;
  class_name?: string;
  ban_reason?: string;
  allow_appeal?: number;
  created_at: number;
  reviewed_at?: number;
  reviewer_id?: number;
  reviewer_real_name?: string;
  reviewer_username?: string | null;
  reviewer_nickname?: string;
  reviewer_auth_source?: 'local' | 'sso';
  reviewer_role?: Role;
  reviewer_avatar_url?: string;
  published_id?: number;
  entry_exists?: boolean;
  preview?: SubmissionPreview;
  context?: SubmissionContext;
  payload: Record<string, unknown>;
};

type StatusKey = 'all' | 'pending' | 'approved' | 'rejected' | 'withdrawn';
type SortKey = 'newest' | 'oldest';

type UserSubmissionsResponse = {
  requests: Submission[];
  total: number;
  status_counts?: Record<StatusKey, number>;
  kind_counts?: Record<string, number>;
};

const userStatusOptions: { key: StatusKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待审核' },
  { key: 'approved', label: '已通过' },
  { key: 'rejected', label: '未通过' },
  { key: 'withdrawn', label: '已撤回' },
];

export function SubmissionHistory() {
  const { user } = useSession();
  const canEditWiki = atLeast(user?.role, 'student');
  const toast = useToast();
  const [search, updateSearch] = useUrlSearch();
  const searchInputId = useId();
  const focused = Number(search.submission) || null;

  const [status, setStatus] = useState<StatusKey>('all');
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState<SortKey>('newest');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<Submission | null>(null);
  const statusTabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      if (next !== debouncedQ) {
        setDebouncedQ(next);
        setPage(0);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedQ]);

  const queryPath = useMemo(() => {
    const params = new URLSearchParams();
    if (focused) {
      params.set('id', String(focused));
      params.set('offset', '0');
    } else {
      params.set('status', status);
      params.set('sort', sort);
      params.set('offset', String(page * 20));
      if (kind) params.set('kind', kind);
      if (debouncedQ) params.set('q', debouncedQ);
    }
    return `/api/user/submissions?${params.toString()}`;
  }, [focused, status, sort, page, kind, debouncedQ]);

  const query = useQuery(endpoint<UserSubmissionsResponse>(queryPath));
  const detail = useQuery({
    ...endpoint<{ request: Submission }>(`/api/user/submissions/${selectedId}`),
    enabled: selectedId !== null,
  });

  const withdraw = useMutation({
    mutationFn: (id: number) => api(`/api/user/submissions/${id}/withdraw`, { method: 'POST' }),
    onSuccess: () => {
      toast('申请已撤回');
      setWithdrawTarget(null);
      if (selectedId === withdrawTarget?.id) {
        void detail.refetch();
      }
      void queryClient.invalidateQueries();
    },
    onError: (e) => toast(e.message, 'error'),
  });

  const requests = query.data?.requests || [];
  const total = query.data?.total || 0;
  const statusCounts = query.data?.status_counts;
  const kindCounts = useMemo(() => query.data?.kind_counts || {}, [query.data?.kind_counts]);
  const allKindTotal = useMemo(
    () => Object.values(kindCounts).reduce((sum, n) => sum + n, 0),
    [kindCounts],
  );
  const visibleKinds = useMemo(
    () =>
      Object.entries(reviewLabels).filter(
        ([k]) => (kindCounts[k] ?? 0) > 0 || kind === k,
      ),
    [kindCounts, kind],
  );
  const hasActiveFilters = status !== 'all' || !!kind || !!debouncedQ || sort !== 'newest';

  const applyStatus = (next: StatusKey) => {
    setStatus(next);
    setPage(0);
  };
  const applyKind = (next: string) => {
    setKind(next);
    setPage(0);
  };
  const applySort = (next: SortKey) => {
    setSort(next);
    setPage(0);
  };
  const resetFilters = () => {
    setStatus('all');
    setKind('');
    setSort('newest');
    setSearchInput('');
    setDebouncedQ('');
    setPage(0);
  };

  const selectedIndex =
    selectedId !== null ? requests.findIndex((item) => item.id === selectedId) : -1;
  const detailRequest = detail.data?.request;
  const detailIsWiki =
    detailRequest?.kind === 'wiki_create' || detailRequest?.kind === 'wiki_edit';
  const detailCanReedit =
    canEditWiki &&
    detailIsWiki &&
    (detailRequest?.status === 'rejected' || detailRequest?.status === 'withdrawn');
  const detailReeditLabel =
    detailRequest?.kind === 'wiki_edit' && detailRequest?.entry_exists === false
      ? '作为新词条恢复'
      : '重新编辑';

  return (
    <section className="submissions-center review-center" aria-label="我的申请">
      <div className="submissions-center__head">
        <div>
          <h2>{focused ? '申请详情' : '我的申请'}</h2>
          <p>
            公开资料、评价、店铺推荐与 Wiki 修订均在审核通过后生效；未通过或撤回的 Wiki
            申请可直接恢复草稿重新编辑。
          </p>
        </div>
        <div className="review-center__head-meta">
          <span className="review-total-badge">
            共 <strong>{total}</strong> 项
          </span>
          <button
            type="button"
            className="btn btn--sm"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <Icon name="refresh" />
            刷新
          </button>
        </div>
      </div>

      {focused ? (
        <div className="submissions-focus-bar" role="status">
          <span>正在定位查看申请 #{focused}</span>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => updateSearch({ submission: undefined })}
          >
            查看全部申请
          </button>
        </div>
      ) : (
        <div className="review-filters">
          <div className="review-filters__row">
            <div
              className="segmented review-status-seg"
              role="tablist"
              aria-label="按申请状态筛选"
              onKeyDown={(e) => {
                const idx = userStatusOptions.findIndex((opt) => opt.key === status);
                const nextIdx =
                  e.key === 'ArrowRight'
                    ? (idx + 1) % userStatusOptions.length
                    : e.key === 'ArrowLeft'
                      ? (idx - 1 + userStatusOptions.length) % userStatusOptions.length
                      : e.key === 'Home'
                        ? 0
                        : e.key === 'End'
                          ? userStatusOptions.length - 1
                          : -1;
                if (nextIdx >= 0) {
                  e.preventDefault();
                  applyStatus(userStatusOptions[nextIdx].key);
                  statusTabRefs.current[nextIdx]?.focus();
                }
              }}
            >
              {userStatusOptions.map((opt, idx) => {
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
                  搜索我的申请
                </label>
                <Icon name="search" className="review-search__icon" />
                <input
                  id={searchInputId}
                  type="search"
                  className="input review-search__input"
                  placeholder="搜索 #编号、标题或内容"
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

          {visibleKinds.length > 1 && (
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
              {visibleKinds.map(([k, label]) => {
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
          )}
        </div>
      )}

      {query.isPending ? (
        <div className="review-state-pad">
          <Loading />
        </div>
      ) : query.error ? (
        <div className="review-state-pad">
          <ErrorState error={query.error} retry={query.refetch} />
        </div>
      ) : requests.length > 0 ? (
        <ul className="review-list" role="list" aria-label="我的申请列表">
          {requests.map((r) => {
            const meta = kindMeta[r.kind] || { icon: 'clipboard', hue: 'stone', short: r.kind };
            const isWiki = r.kind === 'wiki_create' || r.kind === 'wiki_edit';
            const canReedit =
              canEditWiki && isWiki && (r.status === 'rejected' || r.status === 'withdrawn');
            const reeditLabel =
              r.kind === 'wiki_edit' && r.entry_exists === false ? '作为新词条恢复' : '重新编辑';
            const preview = r.preview;
            const thumbUrl = safeUrl(preview?.image_url);
            const publishedLink =
              r.status === 'approved' && r.target_url && !r.target_url.startsWith('/profile')
                ? r.target_url
                : '';

            return (
              <li
                key={r.id}
                id={`submission-${r.id}`}
                className={`review-item${focused === r.id ? ' is-highlighted' : ''}${selectedId === r.id ? ' is-selected' : ''}`}
              >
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
                    {r.kind === 'wiki_edit' && r.entry_exists === false && (
                      <span className="review-inline-tag">原词条已删除</span>
                    )}
                  </div>

                  <div className="review-item__content">
                    {preview?.rating != null && (
                      <span className="review-item__rating">
                        <Stars rating={preview.rating} />
                        <b>{preview.rating.toFixed(1)}</b>
                      </span>
                    )}
                    {(preview?.title || r.summary) && (
                      <strong className="review-item__title">{preview?.title || r.summary}</strong>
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

                  {preview?.detail && (
                    <p
                      className={`review-item__snippet${focused === r.id ? ' is-expanded' : ''}`}
                    >
                      {preview.detail}
                    </p>
                  )}

                  {r.reason && (
                    <p
                      className={`review-item__note${r.status === 'rejected' ? ' review-item__note--rejected' : ''}`}
                    >
                      <span>{r.status === 'rejected' ? '审核说明：' : '处理说明：'}</span>
                      <span>{r.reason}</span>
                    </p>
                  )}

                  <div className="review-item__meta">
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
                          {r.status === 'withdrawn'
                            ? `撤回于 ${formatTime(r.reviewed_at)}`
                            : `处理于 ${formatTime(r.reviewed_at)}${formatDuration(r.created_at, r.reviewed_at) ? `（${formatDuration(r.created_at, r.reviewed_at)}）` : ''}`}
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
                    {canReedit && (
                      <SiteLink
                        href={`/wiki-edit?submission=${r.id}`}
                        className={`btn btn--sm${r.status === 'rejected' ? ' btn--primary' : ''}`}
                        aria-label={`${reeditLabel} 申请 #${r.id}`}
                      >
                        {reeditLabel}
                      </SiteLink>
                    )}
                    {publishedLink && (
                      <SiteLink className="btn btn--sm btn--ghost" href={publishedLink}>
                        查看已发布
                        <Icon name="external" />
                      </SiteLink>
                    )}
                    {r.status === 'pending' && (
                      <button
                        type="button"
                        className="btn btn--sm btn--danger-quiet"
                        disabled={withdraw.isPending}
                        onClick={() => setWithdrawTarget(r)}
                      >
                        撤回
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--sm"
                      aria-label={`查看详情 申请 #${r.id}`}
                      onClick={() => setSelectedId(r.id)}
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
            icon="clipboard"
            title={
              focused
                ? '未找到对应申请'
                : hasActiveFilters
                  ? '没有符合条件的申请'
                  : '暂无申请记录'
            }
            description={
              focused
                ? '该申请可能不存在或不属于当前账号。'
                : hasActiveFilters
                  ? '尝试调整筛选条件或清空关键词。'
                  : '当你修改资料、提交评价、推荐店铺或编辑 Wiki 时，审核记录会集中展示在这里。'
            }
            children={
              hasActiveFilters && !focused ? (
                <button type="button" className="btn btn--sm" onClick={resetFilters}>
                  重置筛选
                </button>
              ) : undefined
            }
          />
        </div>
      )}

      {!focused && total > 20 && (
        <div className="submissions-pagination">
          <span>
            第 {page + 1} / {Math.ceil(total / 20)} 页 · 共 {total} 条
          </span>
          <button
            type="button"
            className="btn btn--sm"
            disabled={!page}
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

      {/* Full Rich Detail Dialog matching AdminReviews */}
      {selectedId !== null && (
        <Dialog
          id="submissionDetail"
          title="申请详情"
          className="dialog--review"
          onClose={() => setSelectedId(null)}
        >
          <div className="dialog__body review-dialog__body">
            {detail.isPending ? (
              <Loading />
            ) : detail.error ? (
              <ErrorState error={detail.error} retry={detail.refetch} />
            ) : (
              detailRequest && (
                <div className="review-detail-flow">
                  <div className="review-detail-bar">
                    <div className="review-detail-bar__left">
                      <span
                        className="review-item__icon review-item__icon--sm"
                        data-hue={(kindMeta[detailRequest.kind] || { hue: 'stone' }).hue}
                        aria-hidden="true"
                      >
                        <Icon
                          name={(kindMeta[detailRequest.kind] || { icon: 'clipboard' }).icon}
                        />
                      </span>
                      <strong>{reviewLabels[detailRequest.kind] || detailRequest.kind}</strong>
                      <span className="review-item__id">#{detailRequest.id}</span>
                      <span className={`review-status review-status--${detailRequest.status}`}>
                        {statusLabels[detailRequest.status] || detailRequest.status}
                      </span>
                    </div>

                    {selectedIndex >= 0 && requests.length > 1 && (
                      <div className="review-stepper" role="group" aria-label="切换列表中的申请">
                        <span className="review-stepper__pos">
                          {selectedIndex + 1} / {requests.length}
                        </span>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="上一条申请"
                          disabled={selectedIndex <= 0}
                          onClick={() => setSelectedId(requests[selectedIndex - 1].id)}
                        >
                          <Icon name="chevron-left" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="下一条申请"
                          disabled={selectedIndex >= requests.length - 1}
                          onClick={() => setSelectedId(requests[selectedIndex + 1].id)}
                        >
                          <Icon name="chevron-right" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Processing Status & Outcome Card */}
                  <section className="review-card review-outcome" aria-label="审核状态">
                    <div className="review-card__head">
                      <h3>{detailRequest.status === 'pending' ? '当前进度' : '处理结果'}</h3>
                      <span className={`review-status review-status--${detailRequest.status}`}>
                        {statusLabels[detailRequest.status] || detailRequest.status}
                      </span>
                    </div>
                    <div className="review-outcome__grid">
                      <div>
                        <span className="review-compare__label">提交时间</span>
                        <p className="review-outcome__val">
                          {formatTime(detailRequest.created_at)}
                          <small className="review-outcome__dur">
                            （{formatRelative(detailRequest.created_at)}）
                          </small>
                        </p>
                      </div>
                      <div>
                        <span className="review-compare__label">
                          {detailRequest.status === 'pending'
                            ? '审核进度'
                            : detailRequest.status === 'withdrawn'
                              ? '撤回时间'
                              : '处理时间'}
                        </span>
                        <p className="review-outcome__val">
                          {detailRequest.status === 'pending' ? (
                            '正在等待管理员审核，通过前不会对外公开'
                          ) : detailRequest.reviewed_at ? (
                            <>
                              {formatTime(detailRequest.reviewed_at)}
                              {formatDuration(
                                detailRequest.created_at,
                                detailRequest.reviewed_at,
                              ) && (
                                <small className="review-outcome__dur">
                                  （
                                  {formatDuration(
                                    detailRequest.created_at,
                                    detailRequest.reviewed_at,
                                  )}
                                  ）
                                </small>
                              )}
                            </>
                          ) : (
                            '未记录'
                          )}
                        </p>
                      </div>
                    </div>
                    {detailRequest.reason && (
                      <div className="review-outcome__reason">
                        <span className="review-compare__label">
                          {detailRequest.status === 'rejected' ? '审核说明' : '处理说明'}
                        </span>
                        <p
                          className={`callout prose${detailRequest.status === 'rejected' ? ' submissions-outcome-callout--rejected' : ''}`}
                        >
                          {detailRequest.reason}
                        </p>
                      </div>
                    )}
                    {detailCanReedit && (
                      <div className="submissions-detail-cta">
                        <span>
                          {detailRequest.kind === 'wiki_edit' &&
                          detailRequest.entry_exists === false
                            ? '原词条已被删除，可将本次提交内容恢复为新建词条草稿。'
                            : '原提交的正文、归属文件夹、别名与已上传配图均已保留，可直接恢复继续修改。'}
                        </span>
                        <SiteLink
                          href={`/wiki-edit?submission=${detailRequest.id}`}
                          className="btn btn--sm btn--primary"
                          onClick={() => setSelectedId(null)}
                        >
                          {detailReeditLabel}
                        </SiteLink>
                      </div>
                    )}
                  </section>

                  {/* Application Content Showcase */}
                  <section className="review-card" aria-label="申请内容">
                    <div className="review-card__head">
                      <h3>申请内容</h3>
                      {detailRequest.status === 'approved' && detailRequest.context?.target_url && (
                        <SiteLink
                          className="review-inline-link"
                          href={detailRequest.context.target_url}
                          onClick={() => setSelectedId(null)}
                        >
                          查看已发布内容 <Icon name="external" />
                        </SiteLink>
                      )}
                    </div>
                    <ReviewContentShowcase request={detailRequest} />
                  </section>
                </div>
              )
            )}
          </div>
          {detailRequest && (
            <div className="dialog__foot">
              {detailRequest.status === 'pending' && (
                <button
                  type="button"
                  className="btn btn--danger-quiet"
                  disabled={withdraw.isPending}
                  onClick={() => setWithdrawTarget(detailRequest)}
                >
                  撤回申请
                </button>
              )}
              {detailCanReedit && (
                <SiteLink
                  href={`/wiki-edit?submission=${detailRequest.id}`}
                  className="btn btn--primary"
                  onClick={() => setSelectedId(null)}
                >
                  {detailReeditLabel}
                </SiteLink>
              )}
              <button type="button" className="btn" onClick={() => setSelectedId(null)}>
                关闭
              </button>
            </div>
          )}
        </Dialog>
      )}

      {/* Withdraw Confirmation Dialog */}
      {withdrawTarget && (
        <Dialog
          title="撤回申请"
          onClose={() => {
            if (!withdraw.isPending) setWithdrawTarget(null);
          }}
        >
          <div className="dialog__body stack">
            <p>
              确定要撤回「{reviewLabels[withdrawTarget.kind] || withdrawTarget.kind} #
              {withdrawTarget.id}」吗？
            </p>
            <p className="u-muted">
              {withdrawTarget.kind.startsWith('wiki_')
                ? '撤回后申请将退出审核队列，对应词条的自动锁定也会立即解除；你仍可随时从「我的申请」或 Wiki 编辑器恢复原草稿继续修改。'
                : '撤回后该申请将取消审核，不会对外发布。'}
            </p>
          </div>
          <div className="dialog__foot">
            <button
              type="button"
              className="btn"
              disabled={withdraw.isPending}
              autoFocus
              onClick={() => setWithdrawTarget(null)}
            >
              取消
            </button>
            <button
              type="button"
              className="btn btn--danger"
              disabled={withdraw.isPending}
              onClick={() => withdraw.mutate(withdrawTarget.id)}
            >
              {withdraw.isPending ? '撤回中…' : '确认撤回'}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
