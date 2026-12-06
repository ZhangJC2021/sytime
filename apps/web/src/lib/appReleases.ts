export type AppPlatform = 'ios' | 'android' | 'other';

export const IOS_TESTFLIGHT_URL = 'https://testflight.apple.com/join/WuJtewjt';

export interface AppRelease {
  id: string;
  platform: 'ios' | 'android';
  platformLabel: string;
  version: string;
  date: string;
  size?: string;
  requirement: string;
  notes: string;
  href: string;
  downloadName?: string;
  external?: boolean;
  latest?: boolean;
}

const FIRST_ANDROID_RELEASE: AppRelease = {
  id: 'android-1.0.1',
  platform: 'android',
  platformLabel: 'Android',
  version: 'v1.0.1',
  date: '2026-11-28',
  size: '3.8 MB',
  requirement: 'Android 8.0 及以上',
  notes: '首个原生 Android 版本',
  href: '/downloads/sytime-android-1.0.1.apk',
  downloadName: 'sytime-android-1.0.1.apk',
};

const PREVIOUS_ANDROID_RELEASE: AppRelease = {
  ...FIRST_ANDROID_RELEASE,
  id: 'android-1.0.2',
  version: 'v1.0.2',
  size: '3.9 MB',
  notes: '更新关于页面成员姓名与头像，包含当前客户端改进',
  href: '/downloads/sytime-android-1.0.2.apk',
  downloadName: 'sytime-android-1.0.2.apk',
};

export const LATEST_ANDROID_RELEASE: AppRelease = {
  ...PREVIOUS_ANDROID_RELEASE,
  id: 'android-1.0.3',
  version: 'v1.0.3',
  size: '3.9 MB',
  date: '2026-12-04',
  notes: '账号系统更新与客户端改进',
  href: '/downloads/sytime-android-1.0.3.apk',
  downloadName: 'sytime-android-1.0.3.apk',
  latest: true,
};

export const LATEST_IOS_RELEASE: AppRelease = {
  id: 'ios-testflight',
  platform: 'ios',
  platformLabel: 'iOS / iPadOS',
  version: 'TestFlight',
  date: '持续更新',
  requirement: 'iOS / iPadOS 18 及以上',
  notes: '通过 Apple TestFlight 加入公测',
  href: IOS_TESTFLIGHT_URL,
  external: true,
  latest: true,
};

export const APP_PLATFORMS: AppRelease[] = [LATEST_IOS_RELEASE, LATEST_ANDROID_RELEASE];

export const APP_RELEASE_HISTORY: AppRelease[] = [
  LATEST_ANDROID_RELEASE,
  PREVIOUS_ANDROID_RELEASE,
  FIRST_ANDROID_RELEASE,
  LATEST_IOS_RELEASE,
];

interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  userAgentData?: { platform?: string };
}

export function detectAppPlatform(nav?: NavigatorLike): AppPlatform {
  const source: NavigatorLike | undefined =
    nav ?? (typeof navigator !== 'undefined' ? (navigator as NavigatorLike) : undefined);
  if (!source) return 'other';
  const chPlatform = source.userAgentData?.platform?.toLowerCase() || '';
  const ua = source.userAgent || '';
  const legacyPlatform = (source.platform || '').toLowerCase();
  const touchPoints = source.maxTouchPoints || 0;

  if (
    chPlatform === 'ios' ||
    /iPhone|iPad|iPod/i.test(ua) ||
    ((chPlatform === 'macos' || legacyPlatform === 'macintel' || /Macintosh/i.test(ua)) &&
      touchPoints > 1)
  ) {
    return 'ios';
  }
  if (chPlatform === 'android' || /Android/i.test(ua)) {
    return 'android';
  }
  return 'other';
}
