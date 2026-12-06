import {
  defaultShopOrder,
  normalizeDefaultPage,
  normalizeShopSorting,
  shopSortHasOrder,
  shopSorts,
  type User,
  type ShopSort,
  type ShopOrder,
} from '@sytime/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { type Collection } from '../components/Collections';
import { TicketCard, type Ticket } from '../components/Tickets';
import { TicketMarkdownEditor, type MarkdownEditorTab } from '../components/TicketMarkdownEditor';
import { Empty, ErrorState, Loading, useToast } from '../components/ui';
import { SettingsLayout } from '../layouts/SettingsLayout';
import { api, endpoint, formValues, queryClient } from '../lib/api';
import { RequireLogin, useSession } from '../lib/session';
import { useUnsavedForm } from '../lib/useUnsavedForm';
import { usePanel } from '../lib/usePanel';
export function SettingsPage() {
  return (
    <RequireLogin>
      <SettingsContent />
    </RequireLogin>
  );
}
function SettingsContent() {
  const ticketDraft = useUnsavedForm();
  const [privacy, setPrivacy] = useState<boolean | null>(null);
  const [privacyStatus, setPrivacyStatus] = useState('');
  const [sortingDraft, setSortingDraft] = useState<{ sort: ShopSort; order: ShopOrder } | null>(
    null,
  );
  const [ticketFilter, setTicketFilter] = useState<'all' | 'open' | 'resolved' | 'closed'>('all');
  const [ticketContent, setTicketContent] = useState('');
  const [ticketEditorTab, setTicketEditorTab] = useState<MarkdownEditorTab>('write');
  const ticketContentRef = useRef<HTMLTextAreaElement>(null);
  const { logout } = useSession();
  const toast = useToast();
  const [panel, setPanel] = usePanel(['security', 'site', 'tickets', 'messages'], 'security');
  const profile = useQuery(endpoint<{ user: User }>('/api/user/profile'));
  const meta = useQuery(endpoint<{ types: { all: string[] } }>('/api/shops/meta'));
  const collections = useQuery(
    endpoint<{ collections: Collection[] }>('/api/collections?section=shops'),
  );
  const tickets = useQuery({
    ...endpoint<{
      tickets: Ticket[];
      status_counts?: {
        all: number;
        open: number;
        pending: number;
        in_progress: number;
        resolved: number;
        closed: number;
      };
    }>(`/api/tickets/mine?status=${ticketFilter}`),
    enabled: panel === 'tickets',
  });
  const user = profile.data?.user;
  const sorting =
    sortingDraft ?? normalizeShopSorting(user?.shop_default_sort, user?.shop_default_order);
  const mutation = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) =>
      api(path, { method: 'PUT', body }),
    onSuccess: (data) => {
      if (data.reauthenticate) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        location.assign('/login');
        return;
      }
      toast('已保存');
      queryClient.invalidateQueries({ queryKey: ['/api/user/profile'] });
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ['/api/user/profile'] });
      setPrivacy(null);
    },
    onError: (e) => {
      setPrivacyStatus(`${e.message}，已恢复原设置。`);
      toast(e.message, 'error');
    },
  });
  const site = useMutation({
    mutationFn: async (values: Record<string, string>) => {
      const body = {
        default_page: values.defaultPage,
        recipe_default_view: values.recipeDefaultView,
        shop_default_sort: values.shopDefaultSort,
        shop_default_order: values.shopDefaultOrder,
        shop_default_type: values.shopDefaultType,
        shop_layout_mode: values.shopLayoutMode,
        show_role: user?.role === 'user' || 'showRole' in values ? 1 : 0,
      };
      await api('/api/user/settings', { method: 'PUT', body });
      if ('defaultCollectionShops' in values)
        await api('/api/user/settings/collection', {
          method: 'PUT',
          body: {
            default_collection_shops: values.defaultCollectionShops
              ? Number(values.defaultCollectionShops)
              : null,
          },
        });
      for (const key of [
        'defaultPage',
        'recipeDefaultView',
        'shopDefaultSort',
        'shopDefaultOrder',
        'shopDefaultType',
        'shopLayoutMode',
      ])
        if (values[key]) localStorage.setItem(key, values[key]);
    },
    onSuccess: async () => {
      toast('网站设置已保存到账号');
      await queryClient.invalidateQueries({ queryKey: ['/api/user/profile'] });
      setSortingDraft(null);
    },
    onError: (e) => toast(e.message, 'error'),
  });
  const ticket = useMutation({
    mutationFn: (body: Record<string, string>) =>
      api('/api/tickets', {
        method: 'POST',
        body: {
          title: body.ticketTitle,
          content: body.ticketContent,
          visibility: body.ticketVisibility,
          category: body.ticketCategory || 'other',
        },
      }),
    onSuccess: () => {
      toast('工单已提交，点击列表项可随时跟进对话');
      queryClient.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith('/api/tickets/mine'),
      });
    },
    onError: (e) => toast(e.message, 'error'),
  });
  const bind: Record<string, Record<string, unknown>> = {};
  ['security', 'site', 'tickets', 'messages'].forEach((p) => {
    bind[`view-${p}`] = {
      hidden: panel !== p,
      className: `view${panel === p ? ' is-active' : ''}`,
    };
  });
  if (profile.isPending)
    return (
      <main id="main" className="main container">
        <Loading />
      </main>
    );
  if (profile.error || !user)
    return (
      <main id="main" className="main container">
        <ErrorState error={profile.error || new Error('设置加载失败')} retry={profile.refetch} />
      </main>
    );
  bind.settingsNav = {
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      const link = (e.target as HTMLElement).closest<HTMLElement>('[data-panel]');
      if (link) {
        e.preventDefault();
        setPanel(link.dataset.panel!);
      }
    },
  };
  bind.passwordForm = {
    noValidate: false,
    onSubmit: (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const v = formValues(form);
      if (v.newPassword !== v.confirmPassword) {
        toast('两次输入的新密码不一致', 'error');
        return;
      }
      mutation.mutate(
        {
          path: '/api/user/password',
          body: { oldPassword: v.oldPassword, newPassword: v.newPassword },
        },
        { onSuccess: () => form.reset() },
      );
    },
  };
  bind.passwordSubmit = { disabled: mutation.isPending };
  bind.siteForm = {
    onSubmit: (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      site.mutate(formValues(e.currentTarget));
    },
  };
  bind.siteSubmit = { disabled: site.isPending };
  bind.defaultPage = { defaultValue: normalizeDefaultPage(user.default_page) };
  bind.recipeDefaultView = { defaultValue: user.recipe_default_view };
  bind.shopDefaultSort = {
    value: sorting.sort,
    disabled: site.isPending,
    onChange: (e: ChangeEvent<HTMLSelectElement>) => {
      const sort = e.target.value as ShopSort;
      setSortingDraft({ sort, order: defaultShopOrder(sort) });
    },
  };
  bind.shopDefaultOrder = {
    value: sorting.order,
    disabled: site.isPending,
    onChange: (e: ChangeEvent<HTMLSelectElement>) =>
      setSortingDraft({ ...sorting, order: e.target.value as ShopOrder }),
  };
  bind.shopDefaultOrderField = { hidden: !shopSortHasOrder(sorting.sort) };
  bind.shopDefaultType = { defaultValue: user.shop_default_type };
  bind.shopPrefFields = { hidden: false };
  bind.defaultCollectionShops = {
    defaultValue: user.default_collection_shops,
    disabled: collections.isPending,
  };
  bind.showRole = {
    defaultChecked: user.role === 'user' || user.show_role !== 0,
    disabled: user.role === 'user',
  };
  bind.collectionDefaultPublic = {
    checked: privacy ?? user.collection_default_public === 1,
    disabled: mutation.isPending,
    onChange: (e: ChangeEvent<HTMLInputElement>) => {
      setPrivacy(e.target.checked);
      setPrivacyStatus('');
      mutation.mutate({
        path: '/api/user/settings',
        body: { collection_default_public: e.target.checked ? 1 : 0 },
      });
    },
  };
  bind.ticketForm = {
    onInput: ticketDraft.onInput,
    noValidate: false,
    onSubmit: (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const values = formValues(form);
      const bodyContent = ticketContent.trim();
      if (!bodyContent) {
        setTicketEditorTab('write');
        toast('请填写工单内容', 'error');
        requestAnimationFrame(() => ticketContentRef.current?.focus());
        return;
      }
      ticket.mutate(
        { ...values, ticketContent },
        {
          onSuccess: () => {
            ticketDraft.clean();
            setTicketContent('');
            setTicketEditorTab('write');
            form.reset();
          },
        },
      );
    },
  };
  bind.ticketSubmit = { disabled: ticket.isPending };
  const slots: Record<string, React.ReactNode> = {
    shopSortOptions: Object.entries(shopSorts).map(([value, label]) => (
      <option key={value} value={value}>
        {label}
      </option>
    )),
    settingsStatus: null,
    accountSecurity:
      user.auth_source === 'sso' ? (
        <div className="panel">
          <div className="panel__body stack">
            <h2>社盟账号安全</h2>
            <p>姓名与账号密码由社盟管理。</p>
            <p>重新验证社盟身份后，可撤销所有设备的本站会话。</p>
            <a className="btn" href="/api/sso/start?purpose=revoke">
              撤销所有设备会话
            </a>
          </div>
        </div>
      ) : undefined,
    sessionSecurity:
      user.auth_source !== 'sso' ? (
        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            const password = formValues(e.currentTarget).password;
            try {
              await api('/api/user/sessions/revoke', { method: 'POST', body: { password } });
              localStorage.removeItem('token');
              localStorage.removeItem('user');
              location.assign('/login');
            } catch (e) {
              toast((e as Error).message, 'error');
            }
          }}
        >
          <div className="panel__body stack">
            <h2>撤销所有设备会话</h2>
            <label className="field">
              当前密码
              <input
                className="input"
                type="password"
                name="password"
                autoComplete="current-password"
                required
              />
            </label>
            <button className="btn" type="submit">
              撤销所有设备会话
            </button>
          </div>
        </form>
      ) : null,
    siteMsg: privacyStatus,
    shopDefaultType: (
      <>
        <option value="">全部</option>
        {meta.data?.types.all.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </>
    ),
    defaultCollectionShops: (
      <>
        <option value="">自动选择</option>
        {collections.data?.collections.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </>
    ),
    shopLayoutModeChoices: (
      <>
        {[
          { value: 'manual', label: '手动选择', desc: '页面内切换纵向 / 双栏，并记住上次选择。' },
          { value: 'auto', label: '自动', desc: '根据屏幕宽度自动切换布局。' },
        ].map((o) => (
          <label
            className="choice"
            key={o.value}
            title={o.value === 'manual' ? '手动切换样式' : '根据屏幕宽度自动切换'}
          >
            <input
              className="choice__input"
              type="radio"
              name="shopLayoutMode"
              value={o.value}
              defaultChecked={user.shop_layout_mode === o.value}
            />
            <span className="choice__body">
              <span className="choice__title">{o.label}</span>
              <span className="choice__desc">{o.desc}</span>
            </span>
          </label>
        ))}
      </>
    ),
    showRoleHint:
      user.role === 'user'
        ? '普通用户始终展示权限等级，无需设置。'
        : '关闭后，你的权限等级标签将不在评价等位置显示。',
    ticketContentEditor: (
      <TicketMarkdownEditor
        id="ticketContent"
        name="ticketContent"
        value={ticketContent}
        onChange={setTicketContent}
        maxLength={2000}
        required
        textareaRef={ticketContentRef}
        activeTab={ticketEditorTab}
        onTabChange={setTicketEditorTab}
        placeholder="详细描述问题现象、复现步骤或建议（支持 Markdown 排版）…"
      />
    ),
    myTicketFilters: tickets.data?.status_counts?.all ? (
      <div className="ticket-filter-pills" role="group" aria-label="按状态筛选我的工单">
        {(
          [
            ['all', '全部', tickets.data.status_counts.all],
            ['open', '进行中', tickets.data.status_counts.open],
            ['resolved', '已解决', tickets.data.status_counts.resolved],
            ['closed', '已关闭', tickets.data.status_counts.closed],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            className="ticket-filter-pill"
            aria-pressed={ticketFilter === key}
            onClick={() => setTicketFilter(key)}
          >
            <span>{label}</span>
            <span className="ticket-filter-pill__count">{count}</span>
          </button>
        ))}
      </div>
    ) : null,
    myTicketList: tickets.isPending ? (
      <Loading />
    ) : tickets.error ? (
      <ErrorState error={tickets.error} retry={tickets.refetch} />
    ) : tickets.data?.tickets.length ? (
      tickets.data.tickets.map((t) => <TicketCard ticket={t} key={t.id} />)
    ) : (
      <Empty
        icon="clipboard"
        title={ticketFilter === 'all' ? '暂无工单' : '该状态下暂无工单'}
        description={
          ticketFilter === 'all' ? '遇到问题可以提交工单，提交后可随时进入对话跟进。' : undefined
        }
      />
    ),
  };
  return (
    <div
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('[data-logout]')) {
          logout();
        }
      }}
    >
      <SettingsLayout key={String(user.id)} bind={bind} slots={slots} />
    </div>
  );
}
