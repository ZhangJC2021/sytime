import { atLeast } from '@sytime/shared';
import './AdminPage.css';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { AdminAnalytics } from '../components/AdminAnalytics';
import { AdminReviews } from '../components/AdminReviews';
import { AdminTickets } from '../components/AdminTickets';
import { PersonLink } from '../components/PersonLink';
import { AdminUsers } from '../components/AdminUsers';
import { TitleManagement } from '../components/TitleManagement';
import { WikiManagement } from '../components/WikiManagement';
import { reviewLabels } from '../components/Submissions';
import {
  Confirm,
  Empty,
  ErrorState,
  Field,
  Icon,
  Loading,
  Submit,
  useToast,
} from '../components/ui';
import { api, endpoint, formatTime, formValues, queryClient } from '../lib/api';
import { RequireLogin, useSession } from '../lib/session';
import { usePanel } from '../lib/usePanel';
type Overview = {
  users: number;
  pending: number;
  tickets: number;
  reviewed_today: number;
  counts: { kind: string; count: number }[];
};
const nav = [
  { key: 'overview', label: '工作概览', icon: 'home' },
  { key: 'reviews', label: '审核中心', icon: 'shield' },
  { key: 'users', label: '用户管理', icon: 'users' },
  { key: 'tickets', label: '工单处理', icon: 'clipboard' },
  { key: 'content', label: '站点内容', icon: 'megaphone' },
  { key: 'wiki', label: 'Wiki 管理', icon: 'clipboard' },
  { key: 'titles', label: '头衔管理', icon: 'award' },
  { key: 'analytics', label: '统计分析', icon: 'bar-chart' },
  { key: 'audit', label: '操作记录', icon: 'clock' },
];
export function AdminPage() {
  return (
    <RequireLogin>
      <AdminWorkspace />
    </RequireLogin>
  );
}
function AdminWorkspace() {
  const { user } = useSession();
  const navigate = useNavigate();
  const visibleNav = nav.filter((n) => n.key !== 'audit' || user?.role === 'operator');
  const [panel, setPanel] = usePanel(
    visibleNav.map((n) => n.key),
    'overview',
  );
  const openReviewKind = (kind?: string) => {
    void navigate({
      to: '.',
      hash: 'reviews',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        status: 'pending',
        kind: kind || undefined,
        request: undefined,
      }),
      replace: true,
      resetScroll: false,
    });
  };
  const overview = useQuery({
    ...endpoint<Overview>('/api/admin/overview'),
    enabled: atLeast(user?.role, 'admin'),
  });
  if (!atLeast(user?.role, 'admin'))
    return (
      <main id="main" className="main container">
        <Empty title="暂无权限访问管理后台" description="管理后台仅向管理员与运营者开放。" />
      </main>
    );
  return (
    <main id="main" className="admin-workspace">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <span className="admin-brand__icon">
            <Icon name="shield" />
          </span>
          <div>
            <strong>拾光酥糕</strong>
            <small>管理工作台</small>
          </div>
        </div>
        <span className="admin-nav-label">管理空间</span>
        <nav aria-label="后台管理导航">
          {visibleNav.map((n) => (
            <button
              key={n.key}
              aria-label={n.label}
              type="button"
              className={panel === n.key ? 'is-active' : ''}
              aria-current={panel === n.key ? 'page' : undefined}
              onClick={() => setPanel(n.key)}
            >
              <Icon name={n.icon} />
              <span>{n.label}</span>
              {n.key === 'reviews' && !!overview.data?.pending && <b>{overview.data.pending}</b>}
              {n.key === 'tickets' && !!overview.data?.tickets && <b>{overview.data.tickets}</b>}
            </button>
          ))}
        </nav>
        <div className="admin-sidebar__foot">
          <span className="admin-online" />{' '}
          {user?.role === 'operator' ? '运营者工作空间' : '管理员工作空间'}
          <small>所有管理操作均留有记录</small>
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <div>
            <p>工作空间 / {nav.find((n) => n.key === panel)?.label}</p>
            <h1>{nav.find((n) => n.key === panel)?.label}</h1>
          </div>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => queryClient.invalidateQueries()}
          >
            <Icon name="refresh" />
            刷新数据
          </button>
        </header>
        <div className="admin-body">
          {panel === 'overview' ? (
            <OverviewPanel
              query={overview}
              open={setPanel}
              openReviewKind={openReviewKind}
              canViewAudit={user?.role === 'operator'}
            />
          ) : panel === 'reviews' ? (
            <AdminReviews />
          ) : panel === 'users' ? (
            <AdminUsers />
          ) : panel === 'tickets' ? (
            <AdminTickets />
          ) : panel === 'content' ? (
            <Content />
          ) : panel === 'wiki' ? (
            <WikiManagement />
          ) : panel === 'titles' ? (
            <TitleManagement />
          ) : panel === 'analytics' ? (
            <AdminAnalytics />
          ) : (
            <Audit />
          )}
        </div>
      </div>
    </main>
  );
}
function OverviewPanel({
  query,
  open,
  openReviewKind,
  canViewAudit,
}: {
  query: { data?: Overview; isPending: boolean; error: Error | null; refetch: () => unknown };
  open: (key: string) => void;
  openReviewKind: (kind?: string) => void;
  canViewAudit: boolean;
}) {
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorState error={query.error} retry={query.refetch} />;
  const d = query.data!;
  return (
    <>
      <div className="admin-welcome">
        <span className="admin-eyebrow">MODERATION & COMMUNITY</span>
        <h2>让每一次分享，都值得信赖。</h2>
        <p>在这里审核内容、处理反馈，并维护校园社区的账号安全。</p>
        <button className="btn btn--primary" onClick={() => openReviewKind()}>
          前往审核中心 <Icon name="arrow-right" />
        </button>
      </div>
      <div className="admin-metrics">
        {[
          { label: '待审核申请', value: d.pending, icon: 'shield', key: 'reviews' },
          { label: '待处理工单', value: d.tickets, icon: 'clipboard', key: 'tickets' },
          {
            label: '今日已处理',
            value: d.reviewed_today,
            icon: 'check',
            key: canViewAudit ? 'audit' : 'reviews',
          },
          { label: '社区账号', value: d.users, icon: 'users', key: 'users' },
        ].map((m) => (
          <button className="admin-metric" key={m.label} onClick={() => open(m.key)}>
            <span>
              {m.label}
              <Icon name={m.icon} />
            </span>
            <strong>{m.value}</strong>
            <small>
              查看详情 <Icon name="arrow-right" />
            </small>
          </button>
        ))}
      </div>
      <section className="admin-panel">
        <div className="admin-panel__head">
          <h2>待办分布</h2>
          <span>先审核，后发布</span>
        </div>
        <div className="admin-queue-grid">
          {Object.entries(reviewLabels).map(([kind, label]) => (
            <button key={kind} type="button" onClick={() => openReviewKind(kind)}>
              <span>{label}</span>
              <strong>{d.counts.find((r) => r.kind === kind)?.count || 0}</strong>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
function useAction() {
  const toast = useToast();
  return useMutation({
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
      toast('操作已完成');
      queryClient.invalidateQueries();
    },
    onError: (e) => toast(e.message, 'error'),
  });
}
export function Pagination({
  page,
  total,
  setPage,
}: {
  page: number;
  total: number;
  setPage: (value: number) => void;
}) {
  return total > 20 ? (
    <div className="admin-pagination">
      <span>
        共 {total} 项 · 第 {page + 1} 页
      </span>
      <button className="btn btn--sm" disabled={!page} onClick={() => setPage(page - 1)}>
        上一页
      </button>
      <button
        className="btn btn--sm"
        disabled={(page + 1) * 20 >= total}
        onClick={() => setPage(page + 1)}
      >
        下一页
      </button>
    </div>
  ) : null;
}
function Content() {
  const action = useAction();
  const banner = useQuery(endpoint<{ banner: string }>('/api/settings/banner'));
  const news = useQuery(
    endpoint<{ announcements: { id: number; title: string }[] }>('/api/announcements'),
  );
  const [deleting, setDeleting] = useState<number | null>(null);
  function form(title: string, path: string, children: ReactNode, method = 'POST') {
    return (
      <section className="admin-panel">
        <div className="admin-panel__head">
          <h2>{title}</h2>
        </div>
        <form
          className="form admin-content-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            action.mutate({ path, method, body: formValues(f) }, { onSuccess: () => f.reset() });
          }}
        >
          {children}
          <Submit pending={action.isPending}>确认发布</Submit>
        </form>
      </section>
    );
  }
  return (
    <div className="stack stack--lg">
      {form(
        '站点横幅',
        '/api/admin/settings/banner',
        <Field label="横幅内容（留空取消）">
          <textarea
            key={banner.data?.banner}
            className="textarea"
            name="value"
            defaultValue={banner.data?.banner}
            maxLength={500}
          />
        </Field>,
        'PUT',
      )}
      {form(
        '发布公告',
        '/api/admin/announcements',
        <>
          <Field label="公告标题">
            <input className="input" name="title" required maxLength={100} />
          </Field>
          <Field label="公告正文">
            <textarea className="textarea" name="content" required maxLength={5000} />
          </Field>
        </>,
      )}
      {form(
        '全站系统通知',
        '/api/admin/notifications',
        <>
          <Field label="通知标题">
            <input className="input" name="title" required maxLength={100} />
          </Field>
          <Field label="通知内容">
            <textarea className="textarea" name="body" required maxLength={2000} />
          </Field>
        </>,
      )}
      <section className="admin-panel">
        <div className="admin-panel__head">
          <h2>已发布公告</h2>
        </div>
        {news.isPending ? (
          <Loading />
        ) : news.error ? (
          <ErrorState error={news.error} retry={news.refetch} />
        ) : (
          news.data?.announcements.map((n) => (
            <div className="submission-row" key={n.id}>
              <strong>{n.title}</strong>
              <button className="btn btn--sm" onClick={() => setDeleting(n.id)}>
                删除
              </button>
            </div>
          ))
        )}
      </section>
      {deleting !== null && (
        <Confirm
          message="删除后无法恢复。"
          title="删除这条公告？"
          pending={action.isPending}
          onClose={() => setDeleting(null)}
          onConfirm={() =>
            action.mutate(
              { path: `/api/admin/announcements/${deleting}`, method: 'DELETE' },
              { onSuccess: () => setDeleting(null) },
            )
          }
        />
      )}
    </div>
  );
}
function Audit() {
  const [page, setPage] = useState(0);
  const [category, setCategory] = useState('');
  const query = useQuery(
    endpoint<{
      events: {
        id: number;
        actor_name: string;
        actor_username?: string | null;
        actor_id: number | null;
        target_id: number | null;
        action_label: string;
        object_label: string;
        result: string;
        target_name: string;
        target_username?: string | null;
        action: string;
        created_at: number;
        detail: string;
      }[];
      total: number;
    }>(`/api/admin/audit?offset=${page * 20}&category=${category}`),
  );
  return (
    <section className="admin-panel admin-audit">
      <div className="admin-panel__head">
        <div>
          <h2>可追溯的管理记录</h2>
          <p>已生效的管理操作，按时间倒序展示。</p>
        </div>
        <button className="btn btn--sm" disabled={query.isFetching} onClick={() => query.refetch()}>
          刷新
        </button>
      </div>

      <div className="admin-toolbar">
        <label>
          记录分类
          <select
            className="select"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(0);
            }}
          >
            {(
              [
                ['', '全部'],
                ['accounts', '账号'],
                ['reviews', '审核'],
                ['content', '站点内容'],
                ['wiki', 'Wiki'],
                ['titles', '头衔'],
                ['tickets', '工单'],
              ] as const
            ).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorState error={query.error} retry={query.refetch} />
      ) : !query.data?.events.length ? (
        <Empty title="暂无操作记录" description="当前分类下还没有管理操作。" />
      ) : (
        <div className="admin-table-wrap" tabIndex={0} role="region" aria-label="数据表格">
          <table className="admin-table admin-audit__table">
            <thead>
              <tr>
                {['时间', '操作者', '动作', '对象', '结果', '详情'].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {query.data?.events.map((e) => (
                <tr key={e.id}>
                  <td data-label="时间">{formatTime(e.created_at)}</td>
                  <td data-label="操作者">
                    <PersonLink id={e.actor_id} username={e.actor_username}>
                      {e.actor_name}
                    </PersonLink>
                    {e.actor_id ? ` #${e.actor_id}` : ''}
                  </td>
                  <td data-label="动作">{e.action_label}</td>
                  <td data-label="对象">
                    {e.object_label}
                    {e.target_id && (
                      <div className="muted">
                        关联账号：
                        <PersonLink id={e.target_id} username={e.target_username}>
                          {e.target_name || '已删除账号'}
                        </PersonLink>{' '}
                        #{e.target_id}
                      </div>
                    )}
                  </td>
                  <td data-label="结果">{e.result}</td>
                  <td data-label="详情">
                    <span className="admin-audit__detail">{e.detail}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} total={query.data?.total || 0} setPage={setPage} />
    </section>
  );
}
