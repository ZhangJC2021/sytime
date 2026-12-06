import {
  roleLabels,
  userHandleLabel,
  userPrimaryName,
  userSecondaryNickname,
  validPassword,
  type User,
} from '@sytime/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, endpoint, formatTime, formValues, queryClient } from '../lib/api';
import { useSession } from '../lib/session';
import { PasswordField, TextField } from './FormFields';
import { PersonLink } from './PersonLink';
import { GrantTitles } from './TitleManagement';
import {
  Confirm,
  Dialog,
  Empty,
  ErrorState,
  Field,
  Icon,
  Loading,
  RoleTag,
  Submit,
  useToast,
} from './ui';
type Account = User & {
  allow_appeal: number;
  ban_reason: string;
  student_number?: string;
  class_name?: string;
  created_at?: number;
  first_login_at?: number | null;
  last_login_at?: number | null;
};
function LoginTime({ value }: { value?: number | null }) {
  if (!value) return <span className="u-muted">未登录</span>;
  return (
    <time className="admin-time" dateTime={new Date(value * 1000).toISOString()}>
      {formatTime(value)}
    </time>
  );
}
export function AdminUsers() {
  const { user: actor } = useSession();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [dialog, setDialog] = useState<{ user: Account; kind: 'ban' | 'role' | 'titles' } | null>(
    null,
  );
  const [confirm, setConfirm] = useState<{
    title: string;
    path: string;
    body?: unknown;
    method?: string;
  } | null>(null);
  const query = useQuery(
    endpoint<{ users: Account[]; total: number }>(
      `/api/admin/users?search=${encodeURIComponent(search)}&offset=${page * 20}`,
    ),
  );
  const action = useMutation({
    mutationFn: ({
      path,
      body,
      method = 'PUT',
    }: {
      path: string;
      body?: unknown;
      method?: string;
    }) => api(path, { method, body }),
    onSuccess: () => {
      toast('账号已更新，相关用户已收到通知');
      setDialog(null);
      setConfirm(null);
      queryClient.invalidateQueries();
    },
    onError: (e) => toast(e.message, 'error'),
  });
  const createTeacher = useMutation({
    mutationFn: (body: { username: string; nickname: string; password: string }) =>
      api('/api/admin/users', { method: 'POST', body: { ...body, role: 'teacher' } }),
    onSuccess: () => {
      toast('教师账号已创建，并已自动授予「师者」头衔');
      setCreateOpen(false);
      queryClient.invalidateQueries();
    },
    onError: (e) => toast(e.message, 'error'),
  });
  const editable = (u: Account) =>
    actor?.id !== u.id &&
    u.role !== 'operator' &&
    (u.role !== 'admin' || actor?.role === 'operator');
  return (
    <section className="admin-panel">
      <div className="admin-panel__head">
        <div>
          <h2>社区账号</h2>
          <p>
            {actor?.role === 'operator'
              ? '管理普通账号、教师与管理员，可新建教师账号；运营者账号由服务器维护。'
              : '管理普通用户、学生与教师；管理员与新建教师账号由运营者管理。'}
          </p>
        </div>
        <div className="row" style={{ gap: '12px' }}>
          <span className="u-muted u-fs-sm">{query.data?.total || 0} 个账号</span>
          {actor?.role === 'operator' && (
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => setCreateOpen(true)}
            >
              <Icon name="plus" className="icon--sm" />
              新建教师账号
            </button>
          )}
        </div>
      </div>
      <div className="admin-toolbar">
        <label>
          搜索用户
          <input
            className="input"
            placeholder="真实姓名、昵称、拾光号或 UID"
            value={search}
            maxLength={50}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </label>
      </div>
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorState error={query.error} retry={query.refetch} />
      ) : query.data?.users.length ? (
        <div className="admin-table-wrap" tabIndex={0} role="region" aria-label="社区账号列表">
          <table className="admin-table">
            <thead>
              <tr>
                {[
                  '账号',
                  '新生号',
                  '班级',
                  '角色',
                  '状态',
                  '首次登录',
                  '最后登录',
                  '管理操作',
                ].map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {query.data.users.map((u) => (
                <tr key={u.id}>
                  <td data-label="账号">
                    <PersonLink id={u.id} username={u.username}>
                      <strong>{userPrimaryName(u)}</strong>
                      {userSecondaryNickname(u) && (
                        <span className="user-name__nick"> {userSecondaryNickname(u)}</span>
                      )}
                    </PersonLink>
                    <small>
                      {userHandleLabel(u)} · UID {u.id}
                    </small>
                  </td>
                  <td data-label="新生号">
                    {u.auth_source === 'sso' ? u.student_number || '未提供' : '—'}
                  </td>
                  <td data-label="班级">
                    {u.auth_source === 'sso' ? u.class_name || '未提供' : '—'}
                  </td>
                  <td data-label="角色">
                    <RoleTag role={u.role} />
                  </td>
                  <td data-label="状态">
                    <span
                      className={`review-status review-status--${u.status === 'active' ? 'approved' : 'rejected'}`}
                    >
                      {u.status === 'active' ? '正常' : '已封禁'}
                    </span>
                  </td>
                  <td data-label="首次登录">
                    <LoginTime value={u.first_login_at} />
                  </td>
                  <td data-label="最后登录">
                    <LoginTime value={u.last_login_at} />
                  </td>
                  <td data-label="管理操作">
                    {editable(u) ? (
                      <div className="admin-user-actions">
                        <button
                          className="btn btn--sm"
                          disabled={u.auth_source === 'sso'}
                          title={u.auth_source === 'sso' ? '学生角色由社盟登录身份确定' : undefined}
                          onClick={() => setDialog({ user: u, kind: 'role' })}
                        >
                          角色
                        </button>
                        <button
                          className="btn btn--sm"
                          onClick={() => setDialog({ user: u, kind: 'titles' })}
                        >
                          头衔
                        </button>
                        <button
                          className="btn btn--sm"
                          onClick={() =>
                            u.status === 'banned'
                              ? setConfirm({
                                  title: `解封 ${userPrimaryName(u)}？`,
                                  path: '/api/admin/users/unban',
                                  body: { userId: u.id },
                                })
                              : setDialog({ user: u, kind: 'ban' })
                          }
                        >
                          {u.status === 'banned' ? '解封' : '封禁'}
                        </button>
                      </div>
                    ) : (
                      <span className="u-muted">
                        {actor?.id === u.id ? '当前账号' : '受保护账号'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="没有匹配的账号" />
      )}
      {!!query.data && query.data.total > 20 && (
        <div className="admin-pagination">
          <span>共 {query.data.total} 个账号</span>
          <button className="btn btn--sm" disabled={!page} onClick={() => setPage((p) => p - 1)}>
            上一页
          </button>
          <button
            className="btn btn--sm"
            disabled={(page + 1) * 20 >= query.data.total}
            onClick={() => setPage((p) => p + 1)}
          >
            下一页
          </button>
        </div>
      )}
      {dialog?.kind === 'titles' && (
        <GrantTitles
          userId={dialog.user.id}
          username={userPrimaryName(dialog.user)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog && dialog.kind !== 'titles' && (
        <Dialog
          title={`${dialog.kind === 'ban' ? '封禁' : '调整角色'} · ${userPrimaryName(dialog.user)}`}
          onClose={() => setDialog(null)}
        >
          <form
            className="dialog__form"
            onSubmit={(e) => {
              e.preventDefault();
              const value = formValues(e.currentTarget);
              if (dialog.kind === 'ban')
                action.mutate({
                  path: '/api/admin/users/ban',
                  body: {
                    userId: dialog.user.id,
                    ban_reason: value.ban_reason,
                    allow_appeal: value.allow_appeal === 'on',
                  },
                });
              else
                setConfirm({
                  title: `确认修改 ${userPrimaryName(dialog.user)} 的角色？`,
                  path: '/api/admin/users/role',
                  body: { userId: dialog.user.id, newRole: value.role },
                });
            }}
          >
            <div className="dialog__body stack">
              {dialog.kind === 'ban' ? (
                <>
                  <Field label="封禁原因">
                    <textarea className="textarea" name="ban_reason" required maxLength={500} />
                  </Field>
                  <label className="row">
                    <input type="checkbox" name="allow_appeal" defaultChecked />
                    允许在线申诉
                  </label>
                  <p className="field__hint">
                    封禁立即撤销所有设备会话。关闭申诉后，后端也会拒绝在线申请。
                  </p>
                </>
              ) : (
                <>
                  <Field label="角色">
                    <select className="select" name="role" defaultValue={dialog.user.role}>
                      {(
                        [
                          'user',
                          ...(actor?.role === 'operator' ? ['teacher', 'admin'] : []),
                        ] as const
                      ).map((r) => (
                        <option key={r} value={r}>
                          {roleLabels[r as keyof typeof roleLabels]}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <p className="field__hint">
                    学生角色由社盟登录身份确定；设置为教师角色会自动授予「师者」头衔。角色变更使所有设备退出登录。
                  </p>
                </>
              )}
            </div>
            <div className="dialog__foot">
              <button type="button" className="btn" onClick={() => setDialog(null)}>
                取消
              </button>
              <Submit pending={action.isPending}>确认操作</Submit>
            </div>
          </form>
        </Dialog>
      )}
      {createOpen && actor?.role === 'operator' && (
        <Dialog title="新建教师账号" onClose={() => setCreateOpen(false)}>
          <form
            className="dialog__form"
            onSubmit={(e) => {
              e.preventDefault();
              const value = formValues(e.currentTarget);
              if (!validPassword(value.password || '')) {
                toast('密码须为 8–72 字节，包含大写字母、小写字母和数字，且首尾没有空白', 'error');
                return;
              }
              createTeacher.mutate({
                username: value.username || '',
                nickname: value.nickname || '',
                password: value.password || '',
              });
            }}
          >
            <div className="dialog__body stack">
              <TextField
                label="拾光号（登录用户名）"
                id="teacherUsername"
                name="username"
                placeholder="例如：zhang_teacher"
                hint="3–32 位字母、数字、下划线或连字符，以字母开头（登录用）"
                minLength={3}
                maxLength={32}
                pattern="[A-Za-z][A-Za-z0-9_-]{2,31}"
                autoComplete="off"
                required
              />
              <TextField
                label="昵称"
                id="teacherNickname"
                name="nickname"
                placeholder="例如：张老师"
                maxLength={20}
                autoComplete="off"
                required
              />
              <PasswordField
                label="初始密码"
                id="teacherPassword"
                name="password"
                autoComplete="new-password"
                required
              />
              <p className="field__hint">
                教师账号使用账号密码登录，拥有与学生相同的互动与投稿权限，创建后自动授予「师者」头衔。
              </p>
            </div>
            <div className="dialog__foot">
              <button type="button" className="btn" onClick={() => setCreateOpen(false)}>
                取消
              </button>
              <Submit pending={createTeacher.isPending}>创建教师账号</Submit>
            </div>
          </form>
        </Dialog>
      )}
      {confirm && (
        <Confirm
          title={confirm.title}
          message="操作将记录并通知用户；角色或封禁变更会撤销会话。"
          label="确认"
          onClose={() => setConfirm(null)}
          onConfirm={() => action.mutate(confirm)}
          pending={action.isPending}
        />
      )}
    </section>
  );
}
