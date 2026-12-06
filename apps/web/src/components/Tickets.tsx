import { stripMarkdown, userPrimaryName, type Role } from '@sytime/shared';
import { formatTime } from '../lib/api';
import { SiteLink } from './SiteLink';
import { Icon } from './ui';
import './Tickets.css';

export type TicketStatus = 'pending' | 'in_progress' | 'resolved' | 'closed';
export type TicketCategory = 'bug' | 'feature' | 'account' | 'content' | 'other';
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type TicketVisibility = 'admin' | 'operator';

export interface TicketPerson {
  id: number | null;
  auth_source?: 'local' | 'sso';
  real_name?: string;
  username?: string | null;
  nickname?: string;
  avatar_url?: string;
  role: Role;
  show_role?: number;
  status?: string;
  student_number?: string;
  class_name?: string;
  is_author?: boolean;
  is_staff?: boolean;
  assigned_at?: number;
}

export interface Ticket {
  id: number;
  user_id?: number;
  title: string;
  content: string;
  visibility: TicketVisibility | string;
  category?: TicketCategory | string;
  priority?: TicketPriority | string;
  status: TicketStatus | string;
  created_at: number;
  updated_at?: number;
  username: string;
  author?: TicketPerson;
  assignees?: TicketPerson[];
  participants?: TicketPerson[];
  reply_count?: number;
  note_count?: number;
  last_reply_at?: number | null;
  last_reply_by?: string;
  last_reply_excerpt?: string;
  reply_by?: string;
  replied_at?: number | null;
  reply_content?: string;
  reply_image?: string;
  closed_at?: number | null;
}

export interface TicketTimelineItem {
  id: number;
  kind: 'reply' | 'internal_note' | 'event';
  content: string;
  meta: Record<string, unknown>;
  created_at: number;
  author: TicketPerson;
}

export interface TicketDetailResponse {
  ticket: Ticket;
  timeline: TicketTimelineItem[];
  permissions: {
    is_author: boolean;
    can_staff: boolean;
    can_reply: boolean;
    can_note: boolean;
    can_change_status: boolean;
    can_assign: boolean;
    can_change_visibility: boolean;
  };
  eligible_staff?: TicketPerson[];
}

export const ticketVisibility: Record<string, string> = {
  admin: '管理员及以上',
  operator: '仅运营者',
};

export const ticketStatusMeta: Record<
  TicketStatus,
  { label: string; icon: string; tone: string; desc: string }
> = {
  pending: {
    label: '待处理',
    icon: 'clock',
    tone: 'pending',
    desc: '等待工作人员响应',
  },
  in_progress: {
    label: '处理中',
    icon: 'message',
    tone: 'progress',
    desc: '正在跟进沟通中',
  },
  resolved: {
    label: '已解决',
    icon: 'check-circle',
    tone: 'resolved',
    desc: '问题已处理完成',
  },
  closed: {
    label: '已关闭',
    icon: 'x-circle',
    tone: 'closed',
    desc: '工单已关闭归档',
  },
};

export const ticketCategoryLabels: Record<TicketCategory, string> = {
  bug: '问题反馈',
  feature: '功能建议',
  account: '账号与权限',
  content: '内容纠错',
  other: '其他',
};

export const ticketPriorityMeta: Record<TicketPriority, { label: string; tone: string }> = {
  low: { label: '低', tone: 'low' },
  normal: { label: '普通', tone: 'normal' },
  high: { label: '高', tone: 'high' },
  urgent: { label: '紧急', tone: 'urgent' },
};

export function avatarUser(
  person?: Partial<TicketPerson> | null,
  fallback?: { id?: number; username?: string },
) {
  return {
    id: person?.id ?? fallback?.id,
    auth_source: person?.auth_source,
    real_name: person?.real_name || '',
    username: person?.username ?? fallback?.username ?? null,
    nickname: person?.nickname || '',
    avatar_url: person?.avatar_url || '',
  };
}

export function personLabel(person?: Partial<TicketPerson> | null, fallback = '未知用户') {
  const name = userPrimaryName(person);
  if (name && name !== '?') return name;
  return fallback;
}

export function formatRelativeTime(timestamp?: number | null) {
  if (!timestamp) return '';
  const diff = Math.floor(Date.now() / 1000) - timestamp;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} 天前`;
  return formatTime(timestamp);
}

export function TicketStatusBadge({ status, size = 'sm' }: { status: string; size?: 'sm' | 'md' }) {
  const meta = ticketStatusMeta[(status as TicketStatus) || 'pending'] || ticketStatusMeta.pending;
  return (
    <span className={`ticket-status ticket-status--${meta.tone} ticket-status--${size}`}>
      <Icon name={meta.icon} />
      <span>{meta.label}</span>
    </span>
  );
}

export function TicketPriorityBadge({ priority }: { priority?: string }) {
  const key = (priority as TicketPriority) || 'normal';
  const meta = ticketPriorityMeta[key] || ticketPriorityMeta.normal;
  return <span className={`ticket-priority ticket-priority--${meta.tone}`}>{meta.label}</span>;
}

export function TicketCategoryBadge({ category }: { category?: string }) {
  const key = (category as TicketCategory) || 'other';
  const label = ticketCategoryLabels[key] || ticketCategoryLabels.other;
  return <span className="ticket-chip">{label}</span>;
}

export function TicketCard({ ticket: t }: { ticket: Ticket }) {
  const replyCount = t.reply_count ?? (t.reply_content ? 1 : 0);
  const updatedAt = t.updated_at || t.last_reply_at || t.replied_at || t.created_at;
  return (
    <article className="card ticket-card" data-ticket-id={t.id}>
      <div className="ticket-card__top">
        <div className="ticket-card__title-wrap">
          <TicketStatusBadge status={t.status} />
          <h3 className="ticket-card__title">
            <SiteLink className="ticket-card__link" href={`/ticket?id=${t.id}`}>
              {t.title}
            </SiteLink>
          </h3>
          <span className="ticket-card__num">#{t.id}</span>
        </div>
        <SiteLink className="btn btn--sm" href={`/ticket?id=${t.id}`}>
          查看详情
          <Icon name="arrow-right" />
        </SiteLink>
      </div>

      <p className="ticket-card__excerpt">{stripMarkdown(t.content)}</p>

      <div className="ticket-card__meta">
        <TicketCategoryBadge category={t.category} />
        <span className="ticket-chip ticket-chip--subtle">
          <Icon name={t.visibility === 'operator' ? 'lock' : 'shield'} />
          {ticketVisibility[t.visibility] || '管理员及以上'}
        </span>
        <span className="ticket-card__stat">
          <Icon name="message" />
          {replyCount} 条回复
        </span>
        {!!t.assignees?.length && (
          <span className="ticket-card__stat">
            <Icon name="users" />
            负责人：{t.assignees.map((a) => personLabel(a)).join('、')}
          </span>
        )}
        <span className="ticket-card__time" title={formatTime(updatedAt)}>
          {t.last_reply_by
            ? `${t.last_reply_by} 回复于 ${formatRelativeTime(t.last_reply_at || updatedAt)}`
            : `提交于 ${formatRelativeTime(t.created_at)}`}
        </span>
      </div>
    </article>
  );
}
