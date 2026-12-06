const { query } = require('../../../../../packages/db/src/client.ts');

const actions = {
  'role.changed': ['accounts', '调整账号角色'],
  'teacher.created': ['accounts', '创建教师账号'],
  'account.ban': ['accounts', '封禁账号'],
  'account.unban': ['accounts', '解封账号'],
  'operator.provisioned': ['accounts', '创建运营账号'],
  'operator.direct_publish': ['content', '运营者直接发布'],
  'submission.approved': ['reviews', '通过申请'],
  'submission.rejected': ['reviews', '拒绝申请'],
  'submission.invalidated': ['reviews', '关联申请失效'],
  'announcement.created': ['content', '发布公告'],
  'announcement.deleted': ['content', '删除公告'],
  'notification.sent': ['content', '发送站内通知'],
  'banner.updated': ['content', '修改站点横幅'],
  'wiki.folder.created': ['wiki', '新建 Wiki 文件夹'],
  'wiki.folder.updated': ['wiki', '修改 Wiki 文件夹'],
  'wiki.folder.deleted': ['wiki', '删除 Wiki 文件夹'],
  'wiki.entry.created': ['wiki', '直接创建 Wiki 词条'],
  'wiki.entry.published': ['wiki', '直接发布 Wiki 修改'],
  'wiki.entry.updated': ['wiki', '修改 Wiki 词条设置'],
  'wiki.entry.rolled_back': ['wiki', '回滚 Wiki 词条'],
  'wiki.entry.deleted': ['wiki', '删除 Wiki 词条'],
  'wiki.revision.hidden': ['wiki', '隐藏 Wiki 历史版本'],
  'title.created': ['titles', '创建头衔'],
  'title.updated': ['titles', '修改头衔'],
  'title.deleted': ['titles', '删除头衔'],
  'title.granted': ['titles', '授予头衔'],
  'title.revoked': ['titles', '撤销头衔'],
  'title.exclusive_created': ['titles', '创建并授予专属头衔'],
  'title.exclusive_updated': ['titles', '修改专属头衔'],
  'ticket.replied': ['tickets', '回复工单'],
  'ticket.note_added': ['tickets', '添加工单内部备注'],
  'ticket.status_changed': ['tickets', '变更工单状态'],
  'ticket.assigned': ['tickets', '调整工单负责人'],
  'ticket.updated': ['tickets', '更新工单属性'],
};
const legacyActions = [
  {
    path: /^\/api\/admin\/titles$/,
    glob: '/api/admin/titles',
    method: 'POST',
    category: 'titles',
    label: '创建头衔（历史）',
    object: '头衔',
  },
  {
    path: /^\/api\/admin\/titles\/\d+$/,
    glob: '/api/admin/titles/[0-9]*',
    method: 'PUT',
    category: 'titles',
    label: '修改头衔（历史）',
    object: '头衔',
  },
  {
    path: /^\/api\/admin\/titles\/\d+$/,
    glob: '/api/admin/titles/[0-9]*',
    method: 'DELETE',
    category: 'titles',
    label: '删除头衔（历史）',
    object: '头衔',
  },
  {
    path: /^\/api\/admin\/announcements$/,
    glob: '/api/admin/announcements',
    method: 'POST',
    category: 'content',
    label: '发布公告（历史）',
    object: '公告',
  },
  {
    path: /^\/api\/admin\/announcements\/\d+$/,
    glob: '/api/admin/announcements/[0-9]*',
    method: 'DELETE',
    category: 'content',
    label: '删除公告（历史）',
    object: '公告',
  },
  {
    path: /^\/api\/admin\/settings\/banner$/,
    glob: '/api/admin/settings/banner',
    method: 'PUT',
    category: 'content',
    label: '修改横幅（历史）',
    object: '站点横幅',
  },
  {
    path: /^\/api\/admin\/notifications$/,
    glob: '/api/admin/notifications',
    method: 'POST',
    category: 'content',
    label: '发送通知（历史）',
    object: '站内通知',
  },
];
const fields = {
  important: '重要通知',
  recipients: '接收账号数',
  unequipped: '已取消佩戴',
  reason: '处理说明',
  allow_appeal: '允许申诉',
  kind: '申请类型',
  published_id: '发布对象编号',
  entry_id: '关联词条编号',
  name: '名称',
  username: '拾光号',
  nickname: '昵称',
  role: '角色',
  title: '标题',
  hue: '颜色',
  description: '说明',
  source: '来源',
  rule: '规则',
  rule_target: '规则目标',
  folder_id: '文件夹编号',
  parent_id: '上级文件夹编号',
  position: '排序',
  manual_locked: '手动锁定',
  lock_reason: '锁定说明',
  revision_id: '版本编号',
  reply: '回复',
  note: '内部备注',
  status: '状态',
  priority: '优先级',
  category: '分类',
  visibility: '可见范围',
  assignees: '负责人',
  value: '横幅内容',
  test_accounts_reset: '已重置测试账号',
};
const values = {
  user: '普通用户',
  student: '学生',
  teacher: '教师',
  admin: '管理员',
  operator: '运营者',
  profile: '公开资料',
  username: '拾光号',
  display_id: '拾光号',
  avatar: '头像',
  nickname: '昵称',
  signature: '个性签名',
  dish_review: '菜品评价',
  shop: '店铺推荐',
  shop_review: '店铺评价',
  recipe: '菜品评价',
  appeal: '封禁申诉',
  wiki_create: 'Wiki 创建',
  wiki_edit: 'Wiki 修改',
  grant: '手动授予',
  auto: '自动发放',
  exclusive: '专属头衔',
  pending: '待处理',
  in_progress: '处理中',
  resolved: '已解决',
  closed: '已关闭',
  low: '低',
  normal: '普通',
  high: '高',
  urgent: '紧急',
  bug: '问题反馈',
  feature: '功能建议',
  account: '账号与权限',
  content: '内容纠错',
  other: '其他',
};
function parse(value) {
  try {
    const result = JSON.parse(value);
    return result && typeof result === 'object' ? result : {};
  } catch {
    return {};
  }
}
function display(value, key) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (['allow_appeal', 'manual_locked'].includes(key)) return value ? '是' : '否';
  return ['kind', 'role', 'source', 'status', 'priority', 'category', 'visibility'].includes(key)
    ? values[value] || String(value)
    : String(value);
}
function summary(detail) {
  const parts = [];
  for (const [key, label] of Object.entries(fields)) {
    if (['before', 'after'].some((k) => detail[k] && Object.hasOwn(detail[k], key))) {
      const before = detail.before?.[key],
        after = detail.after?.[key];
      if (before !== after)
        parts.push(`${label}：${display(before, key)} → ${display(after, key)}`);
    } else if (
      Object.hasOwn(detail, key) &&
      typeof detail[key] !== 'object' &&
      !(key === 'source' && typeof detail.source === 'number')
    ) {
      parts.push(`${label}：${display(detail[key], key)}`);
    }
  }
  if (detail.from !== undefined || detail.to !== undefined) {
    const key = detail.field || 'role';
    parts.push(`变更：${display(detail.from, key)} → ${display(detail.to, key)}`);
  }
  if (detail.source !== undefined && detail.revision_id !== undefined)
    parts.push(`回滚来源版本：#${detail.source}`);
  if (Array.isArray(detail.affected_users))
    parts.push(`受影响账号：${detail.affected_users.map((id) => `#${id}`).join('、') || '无'}`);
  return parts.join('；') || '未记录';
}
function present(row) {
  const detail = parse(row.detail);
  const legacy = legacyActions.find(
    (item) => item.path.test(detail.path || '') && item.method === detail.method,
  );
  const [category, actionLabel] = actions[row.action] || [
    legacy?.category || 'content',
    legacy?.label || '历史管理操作',
  ];
  const type =
    category === 'reviews'
      ? '申请'
      : category === 'titles'
        ? '头衔'
        : category === 'tickets'
          ? '工单'
          : row.action.includes('folder')
            ? 'Wiki 文件夹'
            : category === 'wiki'
              ? 'Wiki 词条'
              : row.action.startsWith('announcement.')
                ? '公告'
                : row.action === 'notification.sent'
                  ? '站内通知'
                  : row.action === 'banner.updated'
                    ? '站点横幅'
                    : row.action === 'management.changed'
                      ? legacy?.object || '管理对象'
                      : '账号';
  const actorId = detail._actor_id || row.actor_id;
  const targetId = detail._target_id || row.target_id;
  const objectId =
    detail.id ??
    (row.action === 'management.changed' ? detail.path?.match(/\/(\d+)$/)?.[1] : null) ??
    (type === '账号' ? targetId : null);
  const name = detail.title || detail.name || detail.before?.name || detail.after?.name;
  return {
    id: row.id,
    action: row.action,
    category,
    action_label: actionLabel,
    created_at: row.created_at,
    result: '已生效',
    actor_id: actorId,
    actor_name: detail._actor_name || row.actor_name || (actorId ? '已删除账号' : '系统'),
    actor_username: row.actor_username || null,
    target_id: targetId,
    target_name: detail._target_name || row.target_name || '',
    target_username: row.target_username || null,
    object_label: `${type}${objectId ? ` #${objectId}` : ''}${name ? `「${name}」` : ''}`,
    detail:
      row.action === 'management.changed'
        ? '历史记录仅保留了请求信息，具体变更未记录'
        : summary(detail),
  };
}
function list(db, { limit, offset, category }) {
  const selected = Object.keys(actions).filter((key) => !category || actions[key][0] === category);
  // Generic Wiki records duplicated domain events. Keep known legacy writes with honest detail gaps.
  const legacyPaths = legacyActions.filter((item) => !category || item.category === category);
  const legacy = legacyPaths.length
    ? ` OR (a.action='management.changed' AND (${legacyPaths.map(() => "(json_extract(CASE WHEN json_valid(a.detail) THEN a.detail ELSE '{}' END,'$.path') GLOB ? AND json_extract(CASE WHEN json_valid(a.detail) THEN a.detail ELSE '{}' END,'$.method')=?)").join(' OR ')}))`
    : '';
  const params = [...selected, ...legacyPaths.flatMap((item) => [item.glob, item.method])];
  const where = `(a.action IN (${selected.map(() => '?').join(',')})${legacy})`;
  return {
    events: query(
      db,
      `SELECT a.*,
        COALESCE(NULLIF(CASE WHEN u.sso_subject IS NOT NULL THEN u.real_name ELSE u.username END,''), NULLIF(u.username,''), NULLIF(u.nickname,''), CASE WHEN u.id IS NOT NULL THEN 'UID ' || u.id END) actor_name,
        u.username actor_username,
        COALESCE(NULLIF(CASE WHEN t.sso_subject IS NOT NULL THEN t.real_name ELSE t.username END,''), NULLIF(t.username,''), NULLIF(t.nickname,''), CASE WHEN t.id IS NOT NULL THEN 'UID ' || t.id END) target_name,
        t.username target_username
       FROM account_audit a LEFT JOIN users u ON u.id=a.actor_id LEFT JOIN users t ON t.id=a.target_id WHERE ${where} ORDER BY a.id DESC LIMIT ? OFFSET ?`,
    )
      .all(...params, limit, offset)
      .map(present),
    total: query(db, `SELECT count(*) n FROM account_audit a WHERE ${where}`).get(...params).n,
  };
}
module.exports = { list };
