import { atLeast } from '@sytime/shared';
import './AdminAnalytics.css';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { endpoint, formatTime } from '../lib/api';
import { useSession } from '../lib/session';
import { Empty, ErrorState, Icon, Loading, Tabs } from './ui';

type RangeKey = '7d' | '30d' | '90d';

type BreakdownRow = {
  key?: string;
  name: string;
  visitors: number;
  visits: number;
  share: number;
};

type GradeRow = {
  name: string;
  accounts: number;
  logged_in: number;
  active_users: number;
  visits: number;
  share: number;
  active_share: number;
};

type ClassRow = GradeRow & {
  grade: string;
};

type AccountBucket = {
  key: string;
  label: string;
  count: number;
  share: number;
};

type DailyPoint = {
  day: string;
  active_visitors: number;
  active_users: number;
  visits: number;
  logins: number;
  new_accounts: number;
};

type HourlyPoint = {
  hour: number;
  visits: number;
  active_visitors: number;
  logged_in_users: number;
};

type AnalyticsData = {
  range: RangeKey;
  days: number;
  timezone: string;
  generated_at: number;
  today: string;
  summary: {
    total_accounts: number;
    active_accounts_ever: number;
    total_visitors: number;
    total_visitors_ever: number;
    dau: number;
    dau_logged_in: number;
    wau: number;
    wau_logged_in: number;
    mau: number;
    mau_logged_in: number;
    dau_mau_ratio: number;
    visits_today: number;
    visits_in_range: number;
    logins_today: number;
    logins_in_range: number;
    new_accounts_today: number;
    new_accounts_in_range: number;
  };
  daily_trend: DailyPoint[];
  hourly_distribution: HourlyPoint[];
  breakdowns: {
    os: BreakdownRow[];
    device: BreakdownRow[];
    client: BreakdownRow[];
    browser: BreakdownRow[];
  };
  demographics: {
    student_accounts: number;
    classed_accounts: number;
    unclassed_accounts: number;
    active_students_in_range: number;
    grade_count: number;
    class_count: number;
    by_grade: GradeRow[];
    by_class: ClassRow[];
  };
  top_pages: {
    page: string;
    label: string;
    visits: number;
    visitors: number;
    share: number;
  }[];
  accounts: {
    by_role: AccountBucket[];
    by_source: AccountBucket[];
    by_status: AccountBucket[];
    logged_in_count: number;
    never_logged_in_count: number;
  };
  community: {
    dish_reviews_total: number;
    dish_reviews_in_range: number;
    shops_total: number;
    shop_reviews_total: number;
    shop_reviews_in_range: number;
    wiki_entries_total: number;
    tickets_total: number;
    tickets_in_range: number;
    pending_reviews: number;
  };
};

const RANGE_OPTIONS: { value: RangeKey; label: string }[] = [
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
  { value: '90d', label: '近 90 天' },
];

function shortDay(day: string) {
  return day.slice(5);
}

function TrendChart({ data, metric }: { data: DailyPoint[]; metric: 'active' | 'visits' }) {
  const width = 680;
  const height = 210;
  const pad = { top: 18, right: 16, bottom: 28, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const primaryValues = data.map((d) => (metric === 'active' ? d.active_visitors : d.visits));
  const secondaryValues = data.map((d) => (metric === 'active' ? d.active_users : d.logins));
  const rawMax = Math.max(1, ...primaryValues, ...secondaryValues);
  const maxVal = rawMax <= 4 ? 4 : Math.ceil(rawMax / 4) * 4;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));

  const xAt = (i: number) =>
    data.length <= 1 ? pad.left + plotW / 2 : pad.left + (i / (data.length - 1)) * plotW;
  const yAt = (v: number) => pad.top + plotH - (v / maxVal) * plotH;

  const primaryLine = primaryValues
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`)
    .join(' ');
  const primaryArea = `${primaryLine} L${xAt(data.length - 1).toFixed(1)},${(pad.top + plotH).toFixed(1)} L${xAt(0).toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`;
  const secondaryLine = secondaryValues
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`)
    .join(' ');

  const labelStep = data.length <= 7 ? 1 : data.length <= 30 ? 5 : 15;
  const peakIndex = primaryValues.reduce(
    (best, val, idx) => (val > primaryValues[best] ? idx : best),
    0,
  );
  const peakPoint = data[peakIndex];
  const primaryLabel = metric === 'active' ? '总活跃人数' : '总访问量';
  const secondaryLabel = metric === 'active' ? '登录账号活跃' : '登录次数';

  return (
    <figure className="analytics-figure">
      <figcaption className="analytics-figcaption">
        <div className="analytics-legend">
          <span className="analytics-legend__item">
            <span className="analytics-swatch" aria-hidden="true" />
            {primaryLabel}
          </span>
          <span className="analytics-legend__item">
            <span className="analytics-swatch analytics-swatch--secondary" aria-hidden="true" />
            {secondaryLabel}
          </span>
        </div>
        {peakPoint && (
          <span>
            峰值：{peakPoint.day}（{primaryLabel} {primaryValues[peakIndex]}，{secondaryLabel}{' '}
            {secondaryValues[peakIndex]}）
          </span>
        )}
      </figcaption>
      <svg
        className="analytics-trend-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`近 ${data.length} 天${primaryLabel}与${secondaryLabel}趋势图，峰值出现在 ${peakPoint?.day || ''}，${primaryLabel} ${primaryValues[peakIndex] || 0}`}
      >
        {yTicks.map((tick) => {
          const y = yAt(tick);
          return (
            <g key={tick}>
              <line
                className="analytics-grid-line"
                x1={pad.left}
                y1={y}
                x2={width - pad.right}
                y2={y}
              />
              <text className="analytics-axis-text" x={pad.left - 8} y={y + 4} textAnchor="end">
                {tick}
              </text>
            </g>
          );
        })}
        {data.length > 1 && <path className="analytics-trend-area" d={primaryArea} />}
        {data.length > 1 && <path className="analytics-trend-line" d={primaryLine} />}
        {data.length > 1 && <path className="analytics-trend-line--secondary" d={secondaryLine} />}
        {data.length <= 31 &&
          primaryValues.map((v, i) => (
            <circle
              key={data[i].day}
              className="analytics-trend-dot"
              cx={xAt(i)}
              cy={yAt(v)}
              r={data.length <= 7 ? 3.5 : 2.5}
            >
              <title>
                {`${data[i].day}：${primaryLabel} ${v}，${secondaryLabel} ${secondaryValues[i]}`}
              </title>
            </circle>
          ))}
        {data.map((d, i) =>
          i === 0 || i === data.length - 1 || i % labelStep === 0 ? (
            <text
              key={d.day}
              className="analytics-axis-text"
              x={xAt(i)}
              y={height - 6}
              textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}
            >
              {shortDay(d.day)}
            </text>
          ) : null,
        )}
      </svg>
    </figure>
  );
}

function BreakdownCard({
  title,
  subtitle,
  rows,
  tone = 'primary',
}: {
  title: string;
  subtitle: string;
  rows: BreakdownRow[];
  tone?: 'primary' | 'indigo' | 'ochre' | 'wisteria';
}) {
  return (
    <article className="analytics-card">
      <div className="analytics-card__head">
        <h3>{title}</h3>
        <span>{subtitle}</span>
      </div>
      <div className="analytics-card__body">
        {rows.length ? (
          <ul className="analytics-bars" role="list">
            {rows.map((row) => (
              <li key={row.name} className="analytics-bar-row">
                <div className="analytics-bar-row__top">
                  <span className="analytics-bar-row__name">{row.name}</span>
                  <span className="analytics-bar-row__stat">
                    {row.visitors} 人 · {row.visits} 次 · {row.share}%
                  </span>
                </div>
                <div className="analytics-meter" aria-hidden="true">
                  <div
                    className={`analytics-meter__fill${tone !== 'primary' ? ` analytics-meter__fill--${tone}` : ''}`}
                    style={{ width: `${Math.max(row.share, row.visitors > 0 ? 2 : 0)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="analytics-empty-inline">当前统计周期内暂无访问数据。</p>
        )}
      </div>
    </article>
  );
}

export function AdminAnalytics() {
  const { user } = useSession();
  const [range, setRange] = useState<RangeKey>('30d');
  const [trendMetric, setTrendMetric] = useState<'active' | 'visits'>('active');
  const [demoMetric, setDemoMetric] = useState<'accounts' | 'active'>('accounts');
  const [gradeFilter, setGradeFilter] = useState('');
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);

  const query = useQuery({
    ...endpoint<AnalyticsData>(`/api/admin/analytics?range=${range}`),
    enabled: atLeast(user?.role, 'admin'),
  });

  if (!atLeast(user?.role, 'admin')) {
    return (
      <section className="admin-panel">
        <Empty
          title="仅管理员与运营者可查看统计分析"
          description="该页面仅向管理员与运营者账号开放。"
        />
      </section>
    );
  }

  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorState error={query.error} retry={query.refetch} />;

  const data = query.data!;
  const {
    summary,
    daily_trend,
    hourly_distribution,
    breakdowns,
    demographics,
    top_pages,
    accounts,
    community,
  } = data;

  const effectiveGradeFilter =
    gradeFilter && demographics.by_grade.some((g) => g.name === gradeFilter) ? gradeFilter : '';

  const sortedGrades =
    demoMetric === 'active'
      ? [...demographics.by_grade].sort(
          (a, b) =>
            b.active_users - a.active_users || b.visits - a.visits || b.accounts - a.accounts,
        )
      : demographics.by_grade;

  const filteredClasses = (() => {
    const base = effectiveGradeFilter
      ? demographics.by_class.filter((c) => c.grade === effectiveGradeFilter)
      : demographics.by_class;
    return demoMetric === 'active'
      ? [...base].sort(
          (a, b) =>
            b.active_users - a.active_users || b.visits - a.visits || b.accounts - a.accounts,
        )
      : base;
  })();

  const filteredClassTotalAccounts = filteredClasses.reduce((sum, c) => sum + c.accounts, 0);
  const filteredClassTotalActive = filteredClasses.reduce((sum, c) => sum + c.active_users, 0);
  const visibleClasses = filteredClasses.slice(0, 10);
  const studentActiveRate = demographics.student_accounts
    ? Math.round((demographics.active_students_in_range / demographics.student_accounts) * 1000) /
      10
    : 0;

  const maxHourVisits = Math.max(1, ...hourly_distribution.map((h) => h.visits));
  const totalHourVisits = hourly_distribution.reduce((sum, h) => sum + h.visits, 0);
  const peakHour = hourly_distribution.reduce(
    (best, cur) => (cur.visits > best.visits ? cur : best),
    hourly_distribution[0],
  );
  const activeHourInfo =
    hoveredHour !== null ? hourly_distribution[hoveredHour] : totalHourVisits > 0 ? peakHour : null;

  const periodBuckets = [
    { name: '凌晨', rangeLabel: '00:00–05:59', hours: [0, 1, 2, 3, 4, 5] },
    { name: '上午', rangeLabel: '06:00–11:59', hours: [6, 7, 8, 9, 10, 11] },
    { name: '下午', rangeLabel: '12:00–17:59', hours: [12, 13, 14, 15, 16, 17] },
    { name: '晚间', rangeLabel: '18:00–23:59', hours: [18, 19, 20, 21, 22, 23] },
  ].map((bucket) => {
    const visits = bucket.hours.reduce((sum, h) => sum + (hourly_distribution[h]?.visits || 0), 0);
    const share = totalHourVisits ? Math.round((visits / totalHourVisits) * 1000) / 10 : 0;
    return { ...bucket, visits, share };
  });

  const loginCoverage = summary.total_accounts
    ? Math.round((accounts.logged_in_count / summary.total_accounts) * 1000) / 10
    : 0;

  return (
    <div className="analytics-stack">
      <section className="admin-panel">
        <div className="admin-panel__head analytics-head">
          <div>
            <h2>运营统计分析</h2>
            <p className="analytics-head__meta">
              统计口径：北京时间（UTC+8） · 今日 {data.today} · 更新于{' '}
              {formatTime(data.generated_at)}
            </p>
          </div>
          <div className="analytics-head__controls">
            <Tabs
              value={range}
              label="统计时间范围"
              items={RANGE_OPTIONS}
              onChange={(v) => setRange(v as RangeKey)}
            />
            <button
              type="button"
              className="btn btn--sm"
              disabled={query.isFetching}
              onClick={() => query.refetch()}
            >
              <Icon name="refresh" />
              刷新统计
            </button>
          </div>
        </div>
      </section>

      <div className="analytics-kpis">
        {[
          {
            label: '累计使用人数',
            value: summary.total_visitors_ever,
            icon: 'users',
            sub: `注册账号 ${summary.total_accounts} · 曾登录 ${summary.active_accounts_ever}`,
          },
          {
            label: '今日活跃 (DAU)',
            value: summary.dau,
            icon: 'bar-chart',
            sub: `登录账号 ${summary.dau_logged_in} · 今日访问 ${summary.visits_today} 次`,
          },
          {
            label: '近 7 日活跃 (WAU)',
            value: summary.wau,
            icon: 'calendar',
            sub: `登录账号 ${summary.wau_logged_in}`,
          },
          {
            label: '近 30 日活跃 (MAU)',
            value: summary.mau,
            icon: 'clock',
            sub: `登录账号 ${summary.mau_logged_in} · 粘性 DAU/MAU ${summary.dau_mau_ratio}%`,
          },
          {
            label: `近 ${data.days} 天访问量`,
            value: summary.visits_in_range,
            icon: 'eye',
            sub: `周期独立人数 ${summary.total_visitors} · 登录 ${summary.logins_in_range} 次`,
          },
          {
            label: `近 ${data.days} 天新增账号`,
            value: summary.new_accounts_in_range,
            icon: 'user',
            sub: `今日新增 ${summary.new_accounts_today} · 今日登录 ${summary.logins_today} 次`,
          },
        ].map((kpi) => (
          <div className="analytics-kpi" key={kpi.label}>
            <span className="analytics-kpi__label">
              {kpi.label}
              <Icon name={kpi.icon} />
            </span>
            <strong className="analytics-kpi__value">{kpi.value}</strong>
            <span className="analytics-kpi__sub">{kpi.sub}</span>
          </div>
        ))}
      </div>

      <section className="admin-panel">
        <div className="admin-panel__head">
          <div>
            <h2>活跃趋势（近 {data.days} 天）</h2>
            <p>按北京时间自然日统计活跃人数、登录账号活跃数、访问量与新增账号。</p>
          </div>
          <Tabs
            value={trendMetric}
            label="趋势指标切换"
            items={[
              { value: 'active', label: '活跃人数' },
              { value: 'visits', label: '访问与登录' },
            ]}
            onChange={(v) => setTrendMetric(v as 'active' | 'visits')}
          />
        </div>
        <div className="analytics-panel__body">
          <TrendChart data={daily_trend} metric={trendMetric} />
          <details className="analytics-details">
            <summary>查看按日明细数据表</summary>
            <div
              className="admin-table-wrap"
              tabIndex={0}
              role="region"
              aria-label="每日活跃明细表"
            >
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">日期</th>
                    <th scope="col">活跃总人数</th>
                    <th scope="col">登录活跃账号</th>
                    <th scope="col">访问量</th>
                    <th scope="col">登录次数</th>
                    <th scope="col">新增账号</th>
                  </tr>
                </thead>
                <tbody>
                  {[...daily_trend].reverse().map((row) => (
                    <tr key={row.day}>
                      <td>{row.day}</td>
                      <td>{row.active_visitors}</td>
                      <td>{row.active_users}</td>
                      <td>{row.visits}</td>
                      <td>{row.logins}</td>
                      <td>{row.new_accounts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      </section>

      <section className="admin-panel">
        <div className="admin-panel__head">
          <div>
            <h2>访问时段分布（0–23 时）</h2>
            <p>按北京时间统计近 {data.days} 天各小时的访问热度与活跃人数。</p>
          </div>
          {activeHourInfo ? (
            <span className="analytics-peak-badge">
              {hoveredHour !== null ? '当前查看' : '访问高峰'}：
              {String(activeHourInfo.hour).padStart(2, '0')}:00–
              {String(activeHourInfo.hour).padStart(2, '0')}:59 · {activeHourInfo.visits} 次访问 /{' '}
              {activeHourInfo.active_visitors} 人
            </span>
          ) : (
            <span>暂无时段数据</span>
          )}
        </div>
        <div className="analytics-panel__body">
          <figure className="analytics-figure">
            <div
              className="analytics-hourly"
              role="img"
              aria-label={
                totalHourVisits > 0
                  ? `近 ${data.days} 天 24 小时访问分布，总访问 ${totalHourVisits} 次，高峰在 ${String(peakHour.hour).padStart(2, '0')}:00，共 ${peakHour.visits} 次访问`
                  : `近 ${data.days} 天 24 小时访问分布，暂无访问记录`
              }
              onMouseLeave={() => setHoveredHour(null)}
            >
              {hourly_distribution.map((h) => {
                const pct = totalHourVisits > 0 ? Math.round((h.visits / maxHourVisits) * 100) : 0;
                const isPeak = totalHourVisits > 0 && h.visits === peakHour.visits && h.visits > 0;
                return (
                  <div
                    key={h.hour}
                    className={`analytics-hour${isPeak ? ' analytics-hour--peak' : ''}${h.visits === 0 ? ' analytics-hour--empty' : ''}`}
                    title={`${String(h.hour).padStart(2, '0')}:00–${String(h.hour).padStart(2, '0')}:59 · ${h.visits} 次访问 · ${h.active_visitors} 人`}
                    onMouseEnter={() => setHoveredHour(h.hour)}
                  >
                    <div className="analytics-hour__track" aria-hidden="true">
                      <div
                        className="analytics-hour__bar"
                        style={{ height: `${h.visits > 0 ? Math.max(pct, 6) : 2}%` }}
                      />
                    </div>
                    <span className="analytics-hour__label" aria-hidden="true">
                      {h.hour % 2 === 0 || isPeak ? String(h.hour).padStart(2, '0') : ''}
                    </span>
                  </div>
                );
              })}
            </div>
            <figcaption className="analytics-figcaption">
              <span>横轴为北京时间小时（00–23），悬停柱条可查看该时段详情。</span>
              <span>周期内总访问：{totalHourVisits} 次</span>
            </figcaption>
          </figure>
          <div className="analytics-periods">
            {periodBuckets.map((b) => (
              <div className="analytics-period" key={b.name}>
                <span className="analytics-period__name">{b.name}</span>
                <span className="analytics-period__range">{b.rangeLabel}</span>
                <strong className="analytics-period__val">
                  {b.visits} 次 ({b.share}%)
                </strong>
              </div>
            ))}
          </div>
          <details className="analytics-details">
            <summary>查看 24 小时时段明细表</summary>
            <div
              className="admin-table-wrap"
              tabIndex={0}
              role="region"
              aria-label="24 小时访问时段明细表"
            >
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">时段（北京时间）</th>
                    <th scope="col">访问量</th>
                    <th scope="col">独立人数</th>
                    <th scope="col">登录账号数</th>
                  </tr>
                </thead>
                <tbody>
                  {hourly_distribution.map((h) => (
                    <tr key={h.hour}>
                      <td>
                        {String(h.hour).padStart(2, '0')}:00–{String(h.hour).padStart(2, '0')}:59
                      </td>
                      <td>{h.visits}</td>
                      <td>{h.active_visitors}</td>
                      <td>{h.logged_in_users}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      </section>

      <section className="admin-panel">
        <div className="admin-panel__head">
          <div>
            <h2>系统与终端分布</h2>
            <p>按近 {data.days} 天内独立使用人数统计操作系统、设备类型、客户端与浏览器。</p>
          </div>
        </div>
        <div className="analytics-panel__body">
          <div className="analytics-breakdowns">
            <BreakdownCard
              title="操作系统"
              subtitle="按独立人数占比"
              rows={breakdowns.os}
              tone="primary"
            />
            <BreakdownCard
              title="设备类型"
              subtitle="手机 / 平板 / 桌面"
              rows={breakdowns.device}
              tone="indigo"
            />
            <BreakdownCard
              title="客户端类型"
              subtitle="Web 与原生 App"
              rows={breakdowns.client}
              tone="ochre"
            />
            <BreakdownCard
              title="浏览器分布"
              subtitle="含微信 / QQ 内置"
              rows={breakdowns.browser}
              tone="wisteria"
            />
          </div>
        </div>
      </section>

      <section className="admin-panel">
        <div className="admin-panel__head">
          <div>
            <h2>年级与班级分布</h2>
            <p>
              统计学生账号的年级、班级人数与近 {data.days} 天活跃情况（共{' '}
              {demographics.student_accounts} 名学生账号）。
            </p>
          </div>
          <Tabs
            value={demoMetric}
            label="年级与班级统计口径"
            items={[
              { value: 'accounts', label: '按注册人数' },
              { value: 'active', label: '按周期活跃' },
            ]}
            onChange={(v) => setDemoMetric(v as 'accounts' | 'active')}
          />
        </div>
        <div className="analytics-panel__body">
          {demographics.student_accounts > 0 ? (
            <>
              <div className="analytics-periods">
                <div className="analytics-period">
                  <span className="analytics-period__name">学生账号总数</span>
                  <span className="analytics-period__range">
                    已同步班级 {demographics.classed_accounts} · 未提供{' '}
                    {demographics.unclassed_accounts}
                  </span>
                  <strong className="analytics-period__val">{demographics.student_accounts}</strong>
                </div>
                <div className="analytics-period">
                  <span className="analytics-period__name">近 {data.days} 天活跃学生</span>
                  <span className="analytics-period__range">占学生总数 {studentActiveRate}%</span>
                  <strong className="analytics-period__val">
                    {demographics.active_students_in_range}
                  </strong>
                </div>
                <div className="analytics-period">
                  <span className="analytics-period__name">覆盖年级</span>
                  <span className="analytics-period__range">按班级信息识别</span>
                  <strong className="analytics-period__val">{demographics.grade_count}</strong>
                </div>
                <div className="analytics-period">
                  <span className="analytics-period__name">覆盖班级</span>
                  <span className="analytics-period__range">已同步独立班级数</span>
                  <strong className="analytics-period__val">{demographics.class_count}</strong>
                </div>
              </div>

              <div className="analytics-breakdowns">
                <article className="analytics-card">
                  <div className="analytics-card__head">
                    <h3>年级分布</h3>
                    <span>
                      {demoMetric === 'accounts'
                        ? '按注册人数占比'
                        : `按近 ${data.days} 天活跃占比`}
                    </span>
                  </div>
                  <div className="analytics-card__body">
                    <ul className="analytics-bars" role="list">
                      {sortedGrades.map((row) => {
                        const value = demoMetric === 'accounts' ? row.accounts : row.active_users;
                        const share = demoMetric === 'accounts' ? row.share : row.active_share;
                        return (
                          <li key={row.name} className="analytics-bar-row">
                            <div className="analytics-bar-row__top">
                              <span className="analytics-bar-row__name">{row.name}</span>
                              <span className="analytics-bar-row__stat">
                                {demoMetric === 'accounts'
                                  ? `${row.accounts} 人 · 活跃 ${row.active_users} · ${share}%`
                                  : `${row.active_users} 人活跃 · ${row.visits} 次 · ${share}%`}
                              </span>
                            </div>
                            <div className="analytics-meter" aria-hidden="true">
                              <div
                                className="analytics-meter__fill"
                                style={{ width: `${Math.max(share, value > 0 ? 2 : 0)}%` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </article>

                <article className="analytics-card">
                  <div className="analytics-card__head">
                    <h3>班级分布</h3>
                    <select
                      className="select analytics-select"
                      aria-label="按年级筛选班级"
                      value={effectiveGradeFilter}
                      onChange={(e) => setGradeFilter(e.target.value)}
                    >
                      <option value="">全部年级</option>
                      {demographics.by_grade.map((g) => (
                        <option key={g.name} value={g.name}>
                          {g.name} ({g.accounts})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="analytics-card__body">
                    {visibleClasses.length ? (
                      <>
                        <ul className="analytics-bars" role="list">
                          {visibleClasses.map((row) => {
                            const value =
                              demoMetric === 'accounts' ? row.accounts : row.active_users;
                            const denom =
                              demoMetric === 'accounts'
                                ? filteredClassTotalAccounts
                                : filteredClassTotalActive;
                            const share = denom ? Math.round((value / denom) * 1000) / 10 : 0;
                            return (
                              <li key={row.name} className="analytics-bar-row">
                                <div className="analytics-bar-row__top">
                                  <span className="analytics-bar-row__name">{row.name}</span>
                                  <span className="analytics-bar-row__stat">
                                    {demoMetric === 'accounts'
                                      ? `${row.accounts} 人 · 活跃 ${row.active_users} · ${share}%`
                                      : `${row.active_users} 人活跃 · ${row.visits} 次 · ${share}%`}
                                  </span>
                                </div>
                                <div className="analytics-meter" aria-hidden="true">
                                  <div
                                    className="analytics-meter__fill analytics-meter__fill--indigo"
                                    style={{ width: `${Math.max(share, value > 0 ? 2 : 0)}%` }}
                                  />
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                        {filteredClasses.length > 10 && (
                          <p className="analytics-more-hint">
                            仅展示前 10 个班级，展开下方明细表可查看全部 {filteredClasses.length}{' '}
                            个班级。
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="analytics-empty-inline">当前筛选条件下暂无班级数据。</p>
                    )}
                  </div>
                </article>
              </div>

              <details className="analytics-details">
                <summary>
                  查看全部班级明细表（共 {filteredClasses.length} 项
                  {effectiveGradeFilter ? ` · ${effectiveGradeFilter}` : ''}）
                </summary>
                <div
                  className="admin-table-wrap"
                  tabIndex={0}
                  role="region"
                  aria-label="班级统计明细表"
                >
                  <table className="admin-table analytics-sticky-table">
                    <thead>
                      <tr>
                        <th scope="col">班级</th>
                        <th scope="col">所属年级</th>
                        <th scope="col">注册人数</th>
                        <th scope="col">曾登录</th>
                        <th scope="col">近 {data.days} 天活跃</th>
                        <th scope="col">近 {data.days} 天访问</th>
                        <th scope="col">学生占比</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredClasses.map((row) => (
                        <tr key={row.name}>
                          <th scope="row">{row.name}</th>
                          <td>{row.grade}</td>
                          <td>{row.accounts}</td>
                          <td>{row.logged_in}</td>
                          <td>{row.active_users}</td>
                          <td>{row.visits}</td>
                          <td>{row.share}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          ) : (
            <Empty
              title="暂无年级与班级数据"
              description="学生通过社盟账号登录并同步班级信息后将在此展示统计。"
              icon="graduation"
            />
          )}
        </div>
      </section>

      <div className="analytics-breakdowns">
        <section className="admin-panel">
          <div className="admin-panel__head">
            <div>
              <h2>热门页面排行</h2>
              <p>近 {data.days} 天公开页面的浏览量与独立访客数。</p>
            </div>
          </div>
          {top_pages.length ? (
            <div className="admin-table-wrap" tabIndex={0} role="region" aria-label="热门页面排行">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">页面</th>
                    <th scope="col">访问量</th>
                    <th scope="col">独立人数</th>
                    <th scope="col">占比</th>
                  </tr>
                </thead>
                <tbody>
                  {top_pages.map((p) => (
                    <tr key={p.page}>
                      <td>
                        <strong>{p.label}</strong>
                        <small>{p.page === 'index' ? '/' : `/${p.page}`}</small>
                      </td>
                      <td>{p.visits}</td>
                      <td>{p.visitors}</td>
                      <td>
                        <div className="analytics-inline-bar">
                          <div className="analytics-meter" aria-hidden="true">
                            <div
                              className="analytics-meter__fill"
                              style={{ width: `${Math.max(p.share, 3)}%` }}
                            />
                          </div>
                          <span>{p.share}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="暂无页面访问记录" description="站点产生公开页面浏览后将在此展示排行。" />
          )}
        </section>

        <section className="admin-panel">
          <div className="admin-panel__head">
            <div>
              <h2>账号构成与社区活跃</h2>
              <p>全站账号角色、来源分布及内容共建情况。</p>
            </div>
          </div>
          <div className="analytics-panel__body analytics-account-blocks">
            <div>
              <h3 className="analytics-subhead">
                角色分布（已登录覆盖率 {loginCoverage}%：{accounts.logged_in_count} /{' '}
                {summary.total_accounts}）
              </h3>
              <ul className="analytics-bars" role="list">
                {accounts.by_role.map((item) => (
                  <li key={item.key} className="analytics-bar-row">
                    <div className="analytics-bar-row__top">
                      <span className="analytics-bar-row__name">{item.label}</span>
                      <span className="analytics-bar-row__stat">
                        {item.count} 人 · {item.share}%
                      </span>
                    </div>
                    <div className="analytics-meter" aria-hidden="true">
                      <div
                        className="analytics-meter__fill analytics-meter__fill--indigo"
                        style={{ width: `${Math.max(item.share, item.count > 0 ? 2 : 0)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="analytics-subhead">登录来源与状态</h3>
              <ul className="analytics-bars" role="list">
                {accounts.by_source.map((item) => (
                  <li key={item.key} className="analytics-bar-row">
                    <div className="analytics-bar-row__top">
                      <span className="analytics-bar-row__name">{item.label}</span>
                      <span className="analytics-bar-row__stat">
                        {item.count} 人 · {item.share}%
                      </span>
                    </div>
                    <div className="analytics-meter" aria-hidden="true">
                      <div
                        className="analytics-meter__fill analytics-meter__fill--ochre"
                        style={{ width: `${Math.max(item.share, item.count > 0 ? 2 : 0)}%` }}
                      />
                    </div>
                  </li>
                ))}
                {accounts.by_status.map((item) => (
                  <li key={`status-${item.key}`} className="analytics-bar-row">
                    <div className="analytics-bar-row__top">
                      <span className="analytics-bar-row__name">账号状态：{item.label}</span>
                      <span className="analytics-bar-row__stat">
                        {item.count} 人 · {item.share}%
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="analytics-subhead">社区内容活跃</h3>
              <div className="analytics-community-grid">
                <div className="analytics-mini">
                  <span>食堂菜品评价</span>
                  <strong>{community.dish_reviews_total}</strong>
                  <small>
                    近 {data.days} 天新增 {community.dish_reviews_in_range}
                  </small>
                </div>
                <div className="analytics-mini">
                  <span>必吃榜店铺 / 评价</span>
                  <strong>
                    {community.shops_total} / {community.shop_reviews_total}
                  </strong>
                  <small>
                    近 {data.days} 天新增评价 {community.shop_reviews_in_range}
                  </small>
                </div>
                <div className="analytics-mini">
                  <span>公开 Wiki 词条</span>
                  <strong>{community.wiki_entries_total}</strong>
                  <small>当前待审核申请 {community.pending_reviews}</small>
                </div>
                <div className="analytics-mini">
                  <span>用户工单</span>
                  <strong>{community.tickets_total}</strong>
                  <small>
                    近 {data.days} 天新增 {community.tickets_in_range}
                  </small>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
