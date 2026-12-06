import {
  atLeast,
  roleWeights,
  userHandleLabel,
  userPrimaryName,
  userProfilePath,
  userSecondaryNickname,
  validHandle,
  type Title,
  type User,
} from '@sytime/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { SubmissionHistory } from '../components/Submissions';
import { AccountManagement } from '../components/AccountManagement';
import { CollectionsBrowser } from '../components/Collections';
import {
  Avatar,
  Dialog,
  Empty,
  ErrorState,
  Icon,
  Loading,
  RoleTag,
  TitleBadge,
  useToast,
} from '../components/ui';
import { ProfileLayout } from '../layouts/ProfileLayout';
import { UserLayout } from '../layouts/UserLayout';
import { api, endpoint, queryClient } from '../lib/api';
import { RequireLogin, useSession } from '../lib/session';
import { usePanel } from '../lib/usePanel';
import { useUrlSearch } from '../lib/useUrlSearch';
import { prepareImage } from '../lib/imageUpload';
type OwnedTitle = Omit<Title, 'progress'> & {
  hue: string;
  equipped: number;
  source: string;
  granted_at?: number;
  progress?: number;
  target?: number;
  text?: string;
  met?: boolean;
};
export function ProfilePage() {
  return (
    <RequireLogin>
      <ProfileContent />
    </RequireLogin>
  );
}
export function UserPage() {
  const { user } = useSession();
  const params = useParams({ strict: false }) as { ident?: string };
  const rawIdent = (params.ident || new URLSearchParams(location.search).get('id') || '').trim();
  const validIdent = /^(?:@[A-Za-z0-9_-]{1,32}|[1-9]\d*)$/.test(rawIdent);
  if (
    validIdent &&
    user &&
    ((/^[1-9]\d*$/.test(rawIdent) && Number(rawIdent) === user.id) ||
      (rawIdent.startsWith('@') &&
        user.username &&
        rawIdent.slice(1).toLowerCase() === user.username.toLowerCase()))
  ) {
    location.replace('/profile');
    return null;
  }
  if (!validIdent)
    return (
      <main id="main" className="main container">
        <Empty title="用户不存在" />
      </main>
    );
  return <ProfileContent userIdent={rawIdent} />;
}
function ProfileContent({ userIdent }: { userIdent?: string }) {
  const { user: actor } = useSession();
  const toast = useToast();
  const encodedIdent = userIdent ? encodeURIComponent(userIdent) : '';
  const profile = useQuery(
    endpoint<{ user: User }>(
      userIdent ? `/api/users/${encodedIdent}/profile` : '/api/user/profile',
      !userIdent,
    ),
  );
  const user = profile.data?.user;
  const publicCollections = useQuery({
    ...endpoint<{ collections: { id: number }[] }>(`/api/users/${user?.id}/collections`, false),
    enabled: !!userIdent && !!user?.id,
  });
  useEffect(() => {
    if (!userIdent || !user) return;
    if (actor?.id === user.id) {
      location.replace('/profile');
      return;
    }
    const canonical = userProfilePath(user);
    if (location.pathname !== canonical) {
      history.replaceState(history.state, '', canonical + location.search + location.hash);
    }
  }, [actor?.id, user, userIdent]);
  const [search, updateSearch] = useUrlSearch();
  const hasSubmissionParam = Boolean(Number(search.submission));
  const [panel, setPanel] = usePanel(
    userIdent
      ? ['home', 'favorites', 'titles', 'manage']
      : ['home', 'favorites', 'titles', 'submissions'],
    !userIdent && hasSubmissionParam ? 'submissions' : 'home',
  );
  const lastSubmissionRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!userIdent && hasSubmissionParam && lastSubmissionRef.current !== search.submission) {
      lastSubmissionRef.current = search.submission;
      if (panel !== 'submissions') setPanel('submissions');
    } else if (!hasSubmissionParam) {
      lastSubmissionRef.current = undefined;
    }
  }, [userIdent, hasSubmissionParam, search.submission, panel, setPanel]);
  const [edit, setEdit] = useState<{
    field: 'nickname' | 'signature' | 'username';
    value: string;
  } | null>(null);
  const [editingHandle, setEditingHandle] = useState(false);
  const [handleDraft, setHandleDraft] = useState('');
  const handleInputRef = useRef<HTMLInputElement>(null);
  const handleCancelRef = useRef(false);
  useEffect(() => {
    if (!editingHandle) return;
    const input = handleInputRef.current;
    if (!input) return;
    input.focus();
    if (input.value) input.select();
  }, [editingHandle]);
  const [selection, setSelection] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [preparingAvatar, setPreparingAvatar] = useState(false);
  const titles = useQuery({
    ...endpoint<{ titles: OwnedTitle[]; locked: OwnedTitle[] }>(
      userIdent ? `/api/users/${user?.id}/titles` : '/api/user/titles',
      !userIdent,
    ),
    enabled: !!user,
  });
  const titleRows = titles.data?.titles || [];
  const equipped = titleRows.find((t) => t.equipped);
  const selected = selection === null ? (equipped ? String(equipped.id) : '') : selection;
  const mutation = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) =>
      api<{ published?: boolean }>(path, {
        method: path.endsWith('/avatar') ? 'POST' : 'PUT',
        body,
      }),
    onSuccess: (data) => {
      toast(data?.published ? '已保存并立即生效' : '已提交审核或保存设置');
      queryClient.invalidateQueries({
        predicate: (q) =>
          String(q.queryKey[0]).includes('/profile') || q.queryKey[0] === '/api/user/titles',
      });
      setEdit(null);
    },
    onError: (e) => toast(e.message, 'error'),
  });
  function blur(field: 'nickname' | 'signature', e: FocusEvent<HTMLSpanElement>) {
    const text = e.currentTarget.textContent?.replace(/\s+/g, ' ').trim() || '';
    if (text !== String(user?.[field] || '')) setEdit({ field, value: text });
    e.currentTarget.textContent = String(user?.[field] || '');
  }
  function startEditHandle() {
    if (userIdent || user?.auth_source !== 'sso') return;
    handleCancelRef.current = false;
    setHandleDraft(String(user.username || ''));
    setEditingHandle(true);
  }
  function finishEditHandle() {
    if (handleCancelRef.current) {
      handleCancelRef.current = false;
      return;
    }
    const cleaned = handleDraft.replace(/^@+/, '').trim();
    setEditingHandle(false);
    const current = String(user?.username || '');
    if (!cleaned || cleaned === current) return;
    if (!validHandle(cleaned)) {
      toast('拾光号须为 3–24 位字母、数字或下划线，且至少包含一个字母', 'error');
      return;
    }
    setEdit({ field: 'username', value: cleaned });
  }
  if (profile.isPending)
    return (
      <main id="main" className="main container">
        <Loading />
      </main>
    );
  if (profile.error || !user)
    return (
      <main id="main" className="main container">
        <ErrorState error={profile.error || new Error('用户不存在')} retry={profile.refetch} />
      </main>
    );
  const canManage =
    !!userIdent &&
    !!actor &&
    actor.id !== user.id &&
    roleWeights[actor.role] > roleWeights[user.role] &&
    atLeast(actor.role, 'admin');
  const bind: Record<string, Record<string, unknown>> = {
    profileStatus: {},
    userHero: { hidden: false },
    userNav: { hidden: false },
    heroNickname: userIdent
      ? {}
      : {
          contentEditable: 'plaintext-only',
          suppressContentEditableWarning: true,
          onBlur: (e: FocusEvent<HTMLSpanElement>) => blur('nickname', e),
          onKeyDown: (e: React.KeyboardEvent<HTMLSpanElement>) => {
            if (e.key === 'Enter') {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.preventDefault();
              e.currentTarget.blur();
            }
            if (e.key === 'Escape') {
              e.currentTarget.textContent = String(user.nickname || '');
              e.currentTarget.blur();
            }
          },
        },
    heroSignature: userIdent
      ? {}
      : {
          contentEditable: 'plaintext-only',
          suppressContentEditableWarning: true,
          onBlur: (e: FocusEvent<HTMLSpanElement>) => blur('signature', e),
          onKeyDown: (e: React.KeyboardEvent<HTMLSpanElement>) => {
            if (e.key === 'Enter') {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.preventDefault();
              e.currentTarget.blur();
            }
            if (e.key === 'Escape') {
              e.currentTarget.textContent = String(user.signature || '');
              e.currentTarget.blur();
            }
          },
        },
    chooseAvatar: {
      disabled: preparingAvatar || mutation.isPending,
      onClick: () => file.current?.click(),
      'aria-label': preparingAvatar ? '正在压缩头像' : '更换头像',
    },
    avatarFile: {
      ref: file,
      onChange: async (e: React.ChangeEvent<HTMLInputElement>) => {
        const input = e.currentTarget;
        const f = input.files?.[0];
        if (!f || preparingAvatar) return;
        setPreparingAvatar(true);
        try {
          const body = new FormData();
          body.set('avatar', await prepareImage(f));
          mutation.mutate({ path: '/api/user/avatar', body });
        } catch (error) {
          toast((error as Error).message, 'error');
        } finally {
          setPreparingAvatar(false);
          input.value = '';
        }
      },
    },
    wearSubmit: {
      disabled: mutation.isPending || selected === (equipped ? String(equipped.id) : ''),
      onClick: () =>
        mutation.mutate({
          path: '/api/user/title',
          body: { title_id: selected ? Number(selected) : null },
        }),
    },
    favoritesNav: { hidden: !!userIdent && !publicCollections.data?.collections.length },
    manageNav: { hidden: !canManage },
  };
  ['home', 'favorites', 'titles', 'submissions', 'manage'].forEach(
    (p) =>
      (bind[`view-${p}`] = {
        hidden: panel !== p,
        className: `view${panel === p ? ' is-active' : ''}`,
      }),
  );
  const titlesContent = titles.isPending ? (
    <Loading />
  ) : (
    <>
      {!userIdent && (
        <label className="choice">
          <input
            className="choice__input"
            type="radio"
            name="wear"
            value=""
            checked={selected === ''}
            onChange={() => setSelection('')}
          />
          <span className="choice__body">
            <span className="choice__title">不佩戴头衔</span>
          </span>
        </label>
      )}
      {titleRows.map((t) => (
        <label className="choice" data-hue={t.hue} key={t.id}>
          <input
            className="choice__input"
            type="radio"
            name="wear"
            value={t.id}
            checked={selected === String(t.id)}
            disabled={!!userIdent}
            onChange={() => setSelection(String(t.id))}
          />
          <span className="choice__body">
            <span className="choice__badge-row">
              <TitleBadge title={t} />
              <Icon name="check-circle" className="choice__check" />
            </span>
            <span className="choice__desc">
              {t.description || (t.source === 'auto' ? '自动获得' : '管理员授予')}
            </span>
          </span>
        </label>
      ))}
    </>
  );
  const primaryName = userPrimaryName(user);
  const secondaryNick = userIdent ? userSecondaryNickname(user) : String(user.nickname || '');
  const handleLabel = userHandleLabel(user);
  const heroDisplayIdSlot: React.ReactNode = userIdent ? (
    handleLabel
  ) : user.auth_source === 'sso' ? (
    editingHandle ? (
      <span className="profile-hero__id-editor">
        <span className="profile-hero__id-prefix" aria-hidden="true">
          @
        </span>
        <input
          ref={handleInputRef}
          id="heroDisplayIdInput"
          type="text"
          className="profile-hero__edit profile-hero__id-input"
          aria-label="拾光号"
          value={handleDraft}
          maxLength={24}
          placeholder="输入拾光号"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setHandleDraft(e.target.value)}
          onBlur={finishEditHandle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.preventDefault();
              e.currentTarget.blur();
            }
            if (e.key === 'Escape') {
              handleCancelRef.current = true;
              setEditingHandle(false);
            }
          }}
        />
      </span>
    ) : (
      <button
        type="button"
        className="profile-hero__id profile-hero__id--editable"
        id="heroDisplayId"
        aria-label={user.username ? '拾光号，点击修改' : '拾光号，点击设置'}
        onClick={startEditHandle}
      >
        <span>{handleLabel}</span>
        <Icon name="pencil" className="profile-hero__id-icon" />
      </button>
    )
  ) : handleLabel ? (
    <p className="profile-hero__id">{handleLabel}</p>
  ) : null;
  const slots: Record<string, React.ReactNode> = {
    profileStatus: null,
    userStatus: null,
    heroUsername: primaryName,
    heroDisplayId: heroDisplayIdSlot,
    heroNickname: secondaryNick,
    heroSignature: String(user.signature || ''),
    heroRole: (
      <>
        <RoleTag role={user.role} showRole={user.show_role} />
        <TitleBadge title={user.title as Title} />
      </>
    ),
    avatarBox: <Avatar user={user} size="xl" />,
    heroAvatar: <Avatar user={user} size="xl" />,
    'view-home': userIdent ? (
      <Empty
        icon="compass"
        title={`${primaryName} 的主页`}
        description="公开资料与内容均经过审核。"
      />
    ) : (
      <div className="stack stack--lg">
        <section className="card stack">
          <h2 className="section__title">公开资料</h2>
          {user.auth_source === 'sso' ? (
            <>
              <p className="field__hint">真实姓名由社盟账号同步：{user.real_name || primaryName}</p>
              <p className="u-muted">
                拾光号是你的个人公开标识，在个人主页以 @ 开头展示（未自定义时显示 UID {user.id}
                ），需为 3–24
                位字母、数字或下划线且至少包含一个字母。点击上方昵称、拾光号或个性签名可直接编辑，修改经审核后生效。
              </p>
            </>
          ) : (
            <p className="u-muted">
              拾光号（登录用户名）：{userHandleLabel(user)}
              。账号密码登录的账号拾光号保持固定；点击上方昵称或个性签名可编辑并提交审核。
            </p>
          )}
        </section>
      </div>
    ),
    'view-submissions': !userIdent && panel === 'submissions' ? <SubmissionHistory /> : null,
    'view-favorites':
      panel === 'favorites' ? (
        <CollectionsBrowser userId={userIdent ? user.id : undefined} />
      ) : null,
    titleChoices: titlesContent,
    titlePreview: <TitleBadge title={titleRows.find((t) => String(t.id) === selected)} />,
    titlesLocked: (
      <>
        {titles.data?.locked
          ?.filter((t) => !t.met && Number(t.progress) > 0)
          .sort((a, b) => (b.progress || 0) / (b.target || 1) - (a.progress || 0) / (a.target || 1))
          .map((t) => (
            <label className="choice choice--locked" data-hue={t.hue} key={t.id}>
              <input className="choice__input" type="radio" disabled />
              <span className="choice__body">
                <TitleBadge title={t} />
                <span className="choice__desc">{t.description}</span>
                <span className="choice__meta">{t.text}</span>
              </span>
            </label>
          ))}
      </>
    ),
    'view-manage': canManage && panel === 'manage' ? <AccountManagement userId={user.id} /> : null,
  };
  if (userIdent) slots['view-titles'] = titlesContent;
  return (
    <div
      onClick={(e) => {
        const nav = (e.target as HTMLElement).closest<HTMLElement>('[data-panel]');
        if (nav) {
          e.preventDefault();
          const next = nav.dataset.panel!;
          if (next !== 'submissions' && search.submission) {
            updateSearch({ submission: undefined });
          }
          setPanel(next);
        }
      }}
    >
      {userIdent ? (
        <UserLayout bind={bind} slots={slots} />
      ) : (
        <ProfileLayout bind={bind} slots={slots} activePanel={panel} />
      )}
      {edit && (
        <Dialog
          title={
            edit.field === 'nickname'
              ? '保存昵称'
              : edit.field === 'signature'
                ? '保存个性签名'
                : '保存拾光号'
          }
          onClose={() => {
            if (edit.field === 'nickname' || edit.field === 'signature') {
              const el = document.getElementById(
                edit.field === 'nickname' ? 'heroNickname' : 'heroSignature',
              );
              if (el) el.textContent = String(user[edit.field] || '');
            }
            setEdit(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              mutation.mutate({
                path: `/api/user/${edit.field}`,
                body: {
                  [edit.field]:
                    edit.field === 'username'
                      ? edit.value
                      : edit.value.slice(0, edit.field === 'nickname' ? 20 : 200),
                },
              });
            }}
          >
            <div className="dialog__body">
              {edit.field === 'username'
                ? `是否将拾光号修改为 @${edit.value}？`
                : `是否保存${edit.field === 'nickname' ? '昵称' : '个性签名'}的修改？`}
            </div>
            <div className="dialog__foot">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (edit.field === 'nickname' || edit.field === 'signature') {
                    const el = document.getElementById(
                      edit.field === 'nickname' ? 'heroNickname' : 'heroSignature',
                    );
                    if (el) el.textContent = String(user[edit.field] || '');
                  }
                  setEdit(null);
                }}
              >
                不保存
              </button>
              <button type="submit" className="btn btn--primary" disabled={mutation.isPending}>
                保存
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
