import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/ui';
import {
  APP_PLATFORMS,
  APP_RELEASE_HISTORY,
  detectAppPlatform,
  IOS_TESTFLIGHT_URL,
  LATEST_ANDROID_RELEASE,
  type AppRelease,
} from '../lib/appReleases';
import './DownloadPage.css';

function ReleaseActionLink({ release }: { release: AppRelease }) {
  return release.external ? (
    <a
      className="btn btn--sm download-dialog__action"
      href={release.href}
      target="_blank"
      rel="noopener noreferrer"
    >
      <Icon name="external" />
      TestFlight
    </a>
  ) : (
    <a
      className="btn btn--sm btn--primary download-dialog__action"
      href={release.href}
      download={release.downloadName}
    >
      <Icon name="download" />
      下载 APK
    </a>
  );
}

export function DownloadPage() {
  const platform = useMemo(() => detectAppPlatform(), []);
  const [modalOpen, setModalOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (modalOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [modalOpen]);

  // Fallback for browsers without native <dialog closedby="any"> support (e.g. Safari).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    const onBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener('click', onBackdropClick);
    return () => dialog.removeEventListener('click', onBackdropClick);
  }, []);

  return (
    <main id="main" className="download-page">
      <div className="download-hero">
        <div className="download-hero__logo">
          <img src="/img/brand-lime.svg?v=20261019" alt="拾光酥糕应用图标" width={72} height={72} />
        </div>
        <h1 className="download-hero__title">拾光酥糕</h1>
        {platform === 'ios' ? (
          <a
            className="download-cta"
            href={IOS_TESTFLIGHT_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="download" />
            下载 iOS / iPadOS 版
          </a>
        ) : platform === 'android' ? (
          <a
            className="download-cta"
            href={LATEST_ANDROID_RELEASE.href}
            download={LATEST_ANDROID_RELEASE.downloadName}
          >
            <Icon name="download" />
            下载 Android 版
          </a>
        ) : (
          <button type="button" className="download-cta" onClick={() => setModalOpen(true)}>
            <Icon name="download" />
            下载 App
          </button>
        )}
        <button type="button" className="download-more" onClick={() => setModalOpen(true)}>
          查看历史版本与其他系统
        </button>
      </div>

      <dialog
        ref={dialogRef}
        className="download-dialog"
        aria-labelledby={titleId}
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={() => setModalOpen(false)}
      >
        <div className="download-dialog__head">
          <h2 className="download-dialog__title" id={titleId}>
            全部系统与历史版本
          </h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="关闭"
            onClick={() => setModalOpen(false)}
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="download-dialog__body">
          <section className="download-dialog__section" aria-label="其他系统">
            <h3 className="download-dialog__heading">支持系统</h3>
            <ul className="download-dialog__list">
              {APP_PLATFORMS.map((release) => (
                <li key={release.id} className="download-dialog__item">
                  <div className="download-dialog__meta">
                    <div className="download-dialog__name">
                      <span>{release.platformLabel}</span>
                      <span className="download-dialog__tag">{release.version}</span>
                    </div>
                    <div className="download-dialog__sub">
                      {[release.requirement, release.size].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <ReleaseActionLink release={release} />
                </li>
              ))}
            </ul>
          </section>

          <section className="download-dialog__section" aria-label="历史版本">
            <h3 className="download-dialog__heading">历史版本</h3>
            <ul className="download-dialog__list">
              {APP_RELEASE_HISTORY.map((release) => (
                <li key={`history-${release.id}`} className="download-dialog__item">
                  <div className="download-dialog__meta">
                    <div className="download-dialog__name">
                      <span>
                        {release.platformLabel} {release.version}
                      </span>
                      {release.latest && <span className="download-dialog__tag">最新</span>}
                    </div>
                    <div className="download-dialog__sub">
                      {[release.date, release.size, release.notes].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <ReleaseActionLink release={release} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </dialog>
    </main>
  );
}
