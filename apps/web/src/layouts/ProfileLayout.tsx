import { SiteLink } from '../components/SiteLink';
import { iconHref } from '../components/ui';
import type { ReactNode, ComponentProps } from 'react';
export function ProfileLayout({
  slots = {},
  bind = {},
  activePanel = 'home',
}: {
  activePanel?: string;
  slots?: {
    profileStatus?: ReactNode;
    heroUsername?: ReactNode;
    heroDisplayId?: ReactNode;
    heroNickname?: ReactNode;
    heroSignature?: ReactNode;
    heroRole?: ReactNode;
    avatarBox?: ReactNode;
    'view-home'?: ReactNode;
    'view-favorites'?: ReactNode;
    'view-submissions'?: ReactNode;
    titleChoices?: ReactNode;
    titlePreview?: ReactNode;
    titlesLocked?: ReactNode;
  };
  bind?: {
    chooseAvatar?: ComponentProps<'button'>;
    avatarFile?: ComponentProps<'input'>;
    heroNickname?: ComponentProps<'span'>;
    heroSignature?: ComponentProps<'span'>;
    'view-home'?: ComponentProps<'section'>;
    'view-favorites'?: ComponentProps<'section'>;
    'view-titles'?: ComponentProps<'section'>;
    'view-submissions'?: ComponentProps<'section'>;
    wearSubmit?: ComponentProps<'button'>;
  };
}) {
  return (
    <main id="main" className="main container">
      <div id="profileStatus">{slots['profileStatus']}</div>
      <header className="profile-hero">
        <span className="avatar-edit profile-hero__avatar">
          <span id="avatarBox">{slots['avatarBox']}</span>
          <button
            type="button"
            className="avatar-edit__btn"
            id="chooseAvatar"
            aria-label="更换头像"
            {...bind['chooseAvatar']}
          >
            <svg className="icon icon--sm" aria-hidden="true">
              <use href={iconHref('pencil')}></use>
            </svg>
          </button>
          <input
            type="file"
            id="avatarFile"
            accept="image/jpeg,image/png"
            hidden
            name="avatarFile"
            {...bind['avatarFile']}
          />
        </span>
        <div className="profile-hero__info">
          <div className="profile-hero__row">
            <h1 className="profile-hero__username" id="heroUsername">
              {slots['heroUsername']}
            </h1>
            <span className="profile-hero__field">
              <span
                className="profile-hero__edit profile-hero__nickname"
                id="heroNickname"
                contentEditable="plaintext-only"
                role="textbox"
                aria-label="昵称，点击编辑"
                spellCheck="false"
                {...bind['heroNickname']}
              >
                {slots['heroNickname']}
              </span>
              {!slots['heroNickname'] && (
                <span className="profile-hero__placeholder" aria-hidden="true">
                  <svg className="icon icon--sm" aria-hidden="true">
                    <use href={iconHref('pencil')}></use>
                  </svg>
                  <span>编辑昵称</span>
                </span>
              )}
            </span>
            <span id="heroRole">{slots['heroRole']}</span>
          </div>
          {slots.heroDisplayId && (
            <div className="profile-hero__row profile-hero__row--id">{slots.heroDisplayId}</div>
          )}
          <div className="profile-hero__row">
            <span className="profile-hero__field">
              <span
                className="profile-hero__edit profile-hero__edit--sig"
                id="heroSignature"
                contentEditable="plaintext-only"
                role="textbox"
                aria-label="个性签名，点击编辑"
                spellCheck="false"
                {...bind['heroSignature']}
              >
                {slots['heroSignature']}
              </span>
              {!slots['heroSignature'] && (
                <span
                  className="profile-hero__placeholder profile-hero__placeholder--sig"
                  aria-hidden="true"
                >
                  <svg className="icon icon--sm" aria-hidden="true">
                    <use href={iconHref('pencil')}></use>
                  </svg>
                  <span>编辑个性签名</span>
                </span>
              )}
            </span>
          </div>
        </div>
      </header>
      <nav className="profile-tabs" aria-label="个人中心分区" id="profileNav">
        <SiteLink
          className={`side-nav__item${activePanel === 'home' ? ' is-active' : ''}`}
          aria-current={activePanel === 'home' ? 'page' : undefined}
          href="#home"
          data-panel="home"
        >
          <svg className="icon" aria-hidden="true">
            <use href={iconHref('home')}></use>
          </svg>
          {'主页'}
        </SiteLink>
        <SiteLink
          className={`side-nav__item${activePanel === 'favorites' ? ' is-active' : ''}`}
          aria-current={activePanel === 'favorites' ? 'page' : undefined}
          href="#favorites"
          data-panel="favorites"
        >
          <svg className="icon" aria-hidden="true">
            <use href={iconHref('star')}></use>
          </svg>
          {'收藏'}
        </SiteLink>
        <SiteLink
          className={`side-nav__item${activePanel === 'titles' ? ' is-active' : ''}`}
          aria-current={activePanel === 'titles' ? 'page' : undefined}
          href="#titles"
          data-panel="titles"
          id="titlesNav"
        >
          <svg className="icon" aria-hidden="true">
            <use href={iconHref('award')}></use>
          </svg>
          {'头衔'}
        </SiteLink>
        <SiteLink
          className={`side-nav__item${activePanel === 'submissions' ? ' is-active' : ''}`}
          aria-current={activePanel === 'submissions' ? 'page' : undefined}
          href="#submissions"
          data-panel="submissions"
          id="submissionsNav"
        >
          <svg className="icon" aria-hidden="true">
            <use href={iconHref('clipboard')}></use>
          </svg>
          {'我的申请'}
        </SiteLink>
        <SiteLink className="side-nav__item" href="/settings">
          <svg className="icon" aria-hidden="true">
            <use href={iconHref('settings')}></use>
          </svg>
          {'设置'}
        </SiteLink>
      </nav>
      <section className="view" id="view-home" hidden {...bind['view-home']}>
        {slots['view-home']}
      </section>
      <section className="view" id="view-favorites" hidden {...bind['view-favorites']}>
        {slots['view-favorites']}
      </section>
      <section className="view" id="view-submissions" hidden {...bind['view-submissions']}>
        {slots['view-submissions']}
      </section>
      <section className="view" id="view-titles" hidden {...bind['view-titles']}>
        <div className="panel">
          <div className="panel__head">
            <h2 className="panel__title">{'选择佩戴'}</h2>
            <p className="panel__desc">{' 同一时间只能佩戴一个头衔；也可以不佩戴。 '}</p>
          </div>
          <div className="panel__body stack">
            <div className="title-preview" aria-live="polite">
              <span className="title-preview__label">{'预览'}</span>
              <span id="titlePreview">{slots['titlePreview']}</span>
            </div>
            <div className="choice-group choice-group--2" id="titleChoices">
              {slots['titleChoices']}
            </div>
            <div id="titlesEmpty"></div>
            <div className="choice-group choice-group--2" id="titlesLocked">
              {slots['titlesLocked']}
            </div>
          </div>
          <div className="panel__foot">
            <span className="status-text" id="wearMsg"></span>
            <button
              type="button"
              className="btn btn--primary"
              id="wearSubmit"
              disabled
              {...bind['wearSubmit']}
            >
              {' 保存佩戴 '}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
