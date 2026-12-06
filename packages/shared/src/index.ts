export * from './shopSort';
export * from './about';

export const roleWeights = {
  operator: 5,
  admin: 4,
  teacher: 3,
  student: 3,
  user: 2,
  guest: 1,
} as const;
export type Role = keyof typeof roleWeights;
export const roleLabels: Record<Role, string> = {
  operator: '运营者',
  admin: '管理员',
  teacher: '教师',
  student: '学生',
  user: '普通用户',
  guest: '访客',
};
export const roleHues: Record<Role, string> = {
  operator: 'wisteria',
  admin: 'ochre',
  teacher: 'indigo',
  student: 'bamboo',
  user: 'stone',
  guest: 'stone',
};
export const passwordRules = (value: string) => [
  {
    label: '至少 8 个字符',
    passed: value.length >= 8 && new TextEncoder().encode(value).length <= 72,
  },
  { label: '至少 1 个大写字母', passed: /[A-Z]/.test(value) },
  { label: '至少 1 个小写字母', passed: /[a-z]/.test(value) },
  { label: '至少 1 个数字', passed: /[0-9]/.test(value) },
  { label: '首尾没有空白', passed: !!value && value.trim() === value },
];
export const validPassword = (value: unknown): value is string =>
  typeof value === 'string' && passwordRules(value).every((rule) => rule.passed);
export const pageSize = 20;
export const titleHues = [
  'teal',
  'vermilion',
  'ochre',
  'bamboo',
  'wisteria',
  'indigo',
  'rose',
  'stone',
] as const;
export interface Title {
  id: number;
  name: string;
  color?: string;
  hue?: string;
  description?: string;
  rule_key?: string;
  source?: string;
  owned?: boolean;
  progress?: number;
}
export interface User {
  auth_source?: 'local' | 'sso';
  sso_sync_required?: number;
  id: number;
  real_name?: string;
  username?: string | null;
  nickname?: string;
  avatar_url?: string;
  role: Role;
  show_role?: number;
  signature?: string;
  user_title?: Title | null;
  title?: Title | null;
  status?: 'active' | 'banned';
  default_page?: string;
  recipe_default_view?: 'all' | 'reviews' | 'weekly' | 'daily';
  shop_default_sort?: string;
  shop_default_order?: string;
  shop_default_type?: string;
  shop_layout?: 'stacked' | 'split';
  shop_layout_mode?: 'manual' | 'auto';
  default_collection_shops?: number | null;
  collection_default_public?: number;
  created_at?: number;
  first_login_at?: number | null;
  last_login_at?: number | null;
}
export interface UserIdentityLike {
  id?: number | null;
  auth_source?: string | null;
  real_name?: string | null;
  username?: string | null;
  nickname?: string | null;
}
export function userPrimaryName(user?: UserIdentityLike | null): string {
  if (!user) return '?';
  const realName = (user.real_name || '').trim();
  const username = (user.username || '').trim();
  const nickname = (user.nickname || '').trim();
  if (user.auth_source === 'sso' || realName) {
    return realName || nickname || username || (user.id ? `UID ${user.id}` : '?');
  }
  return username || nickname || (user.id ? `UID ${user.id}` : '?');
}
export function userSecondaryNickname(user?: UserIdentityLike | null): string {
  if (!user) return '';
  const nick = (user.nickname || '').trim();
  if (!nick) return '';
  return nick === userPrimaryName(user) ? '' : nick;
}
export function userHandleLabel(
  user?: { username?: string | null; id?: number | null } | null,
): string {
  const handle = (user?.username || '').trim();
  if (handle) return `@${handle}`;
  return user?.id ? `UID ${user.id}` : '';
}
export function userProfilePath(
  user?: { username?: string | null; id?: number | null } | null,
): string {
  const handle = (user?.username || '').trim();
  if (handle) return `/user/@${encodeURIComponent(handle)}`;
  if (user?.id) return `/user/${user.id}`;
  return '/profile';
}
export function validHandle(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_]{3,24}$/.test(value) && /[a-zA-Z]/.test(value);
}
export function normalizeDefaultPage(value: unknown): '/' | '/map' | '/recipe' {
  const raw = String(value || '').trim();
  if (raw === '/map' || raw === 'map' || raw === 'map.html') return '/map';
  if (raw === '/recipe' || raw === 'recipe' || raw === 'recipe.html') return '/recipe';
  return '/';
}
export interface Dish {
  id: number;
  name: string;
  initial: string;
  pinyin: string;
  pinyin_initials: string;
  sort_key: string;
  rating_avg?: number | null;
  reviews_count?: number;
}
export interface Review {
  id: number;
  user_id: number;
  auth_source?: 'local' | 'sso';
  real_name?: string;
  username?: string | null;
  nickname?: string;
  role: Role;
  show_role?: number;
  avatar_url?: string;
  user_title?: Title | null;
  title?: Title | null;
  name?: string;
  rating: number;
  comment?: string;
  content?: string;
  image_url?: string;
  created_at: number;
  updated_at?: number;
  dish_id?: number | null;
  guests?: number | null;
  total_price?: number | null;
}
export interface Shop {
  id: number;
  name: string;
  type: string;
  address: string;
  lat: number;
  lng: number;
  campus_distance_m: number;
  campus_walk_min: number;
  metro_distance_m: number;
  metro_walk_min: number;
  metro_station: string;
  metro_exit: string;
  location_note?: string;
  dianping_url?: string;
  dishes?: { name: string; price?: number }[];
  likes_count: number;
  reviews_count: number;
  ratings_count: number;
  rating_avg: number | null;
  user_liked: boolean;
  user_rating?: number | null;
}
export function atLeast(role: Role | undefined, required: Role) {
  return roleWeights[role ?? 'guest'] >= roleWeights[required];
}

export const hueLabels: Record<string, string> = {
  teal: '黛青',
  vermilion: '朱印',
  ochre: '赭石',
  bamboo: '竹青',
  wisteria: '紫藤',
  indigo: '靛蓝',
  rose: '绛红',
  stone: '石灰',
};

/** Strip common Markdown syntax into clean single-line plain text for list snippets and notifications. */
export function stripMarkdown(raw: unknown): string {
  const input = String(raw || '').replace(/\r\n?/g, '\n');
  if (!input.trim()) return '';
  return (
    input
      // Remove fenced code block delimiter lines while keeping the code content
      .replace(/^[ \t]*(?:```+|~~~+)[^\n]*$/gm, '')
      // Remove horizontal rule lines
      .replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, ' ')
      // Remove table alignment separator rows
      .replace(/^[ \t]*\|?(?:[ \t]*:?-{2,}:?[ \t]*\|)+[ \t]*:?-{2,}:?[ \t]*\|?[ \t]*$/gm, ' ')
      // Strip heading, blockquote, task-list, and list prefixes line by line
      .replace(/^[ \t]*>+[ \t]?/gm, '')
      .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
      .replace(/^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+/gm, '')
      .replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm, '')
      // Replace images and links with readable text
      .replace(/!\[([^\]]*)\]\([^)\n]+\)/g, (_m, alt: string) => alt.trim() || '[图片]')
      .replace(/\[([^\]]+)\]\([^)\n]+\)/g, '$1')
      // Unwrap inline code spans
      .replace(/`([^`\n]+)`/g, '$1')
      // Unwrap bold, italic, and strikethrough emphasis (avoiding word-internal underscores)
      .replace(/(\*\*|~~)([^\n]+?)\1/g, '$2')
      .replace(/(^|[^\w])__([^\n]+?)__(?!\w)/g, '$1$2')
      .replace(/\*([^*\n]+?)\*/g, '$1')
      .replace(/(^|[^\w])_([^_\n]+?)_(?!\w)/g, '$1$2')
      // Replace table cell pipes with spaces
      .replace(/\|/g, ' ')
      // Unescape common Markdown backslash escapes
      .replace(/\\([\\`*_{}[\]()#+\-.!~|>])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
  );
}
