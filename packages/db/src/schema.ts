import {
  sqliteTable,
  text,
  integer,
  real,
  primaryKey,
  unique,
  uniqueIndex,
  index,
  check,
} from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const announcements = sqliteTable(
  'announcements',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    title: text('title').notNull(),
    content: text('content').notNull(),
    publish_date: text('publish_date')
      .notNull()
      .default(sql`(date('now'))`),
  },
  (table) => [index('idx_announcements_date').on(table.publish_date)],
);

export const banAppeals = sqliteTable(
  'ban_appeals',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    user_id: integer('user_id').notNull(),
    appeal_reason: text('appeal_reason').notNull(),
    appeal_image: text('appeal_image')
      .notNull()
      .default(sql`''`),
    status: text('status')
      .notNull()
      .default(sql`'pending'`),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
  },
  (table) => [
    index('idx_ban_appeals_user').on(table.user_id),
    index('idx_ban_appeals_status').on(table.status),
  ],
);

export const collectionItems = sqliteTable(
  'collection_items',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    collection_id: integer('collection_id').notNull(),
    item_type: text('item_type').notNull(),
    item_id: integer('item_id').notNull(),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
  },
  (table) => [
    index('idx_collection_items_item').on(table.item_type, table.item_id),
    index('idx_collection_items_collection').on(table.collection_id, table.created_at),
    unique('collection_items_collection_id_item_type_item_id_unique').on(
      table.collection_id,
      table.item_type,
      table.item_id,
    ),
    check('collection_items_type_check', sql`item_type IN ('shop')`),
  ],
);

export const collections = sqliteTable(
  'collections',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    user_id: integer('user_id').notNull(),
    section: text('section').notNull(),
    name: text('name').notNull(),
    is_public: integer('is_public')
      .notNull()
      .default(sql`0`),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
  },
  (table) => [
    index('idx_collections_user_section').on(table.user_id, table.section),
    check('collections_section_check', sql`section IN ('shops')`),
  ],
);

export const dishes = sqliteTable(
  'dishes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    name_key: text('name_key').notNull(),
    initial: text('initial').notNull(),
    pinyin: text('pinyin').notNull(),
    pinyin_initials: text('pinyin_initials').notNull(),
    sort_key: text('sort_key').notNull(),
    created_at: integer('created_at').notNull(),
  },
  (table) => [unique('dishes_name_key_unique').on(table.name_key)],
);

export const menuImportAudit = sqliteTable('menu_import_audit', {
  id: text('id').primaryKey(),
  source_id: text('source_id')
    .notNull()
    .references(() => menuSources.id),
  actor_id: integer('actor_id').notNull(),
  job_id: text('job_id'),
  created_at: integer('created_at').notNull(),
  records_count: integer('records_count').notNull(),
  records_json: text('records_json').notNull(),
  revision: integer('revision').notNull(),
});

export const menuJobItems = sqliteTable(
  'menu_job_items',
  {
    job_id: text('job_id').references(() => menuSyncJobs.id),
    source_id: text('source_id'),
    article_id: integer('article_id').notNull(),
    title: text('title').notNull(),
    status: text('status').notNull(),
    phase: text('phase')
      .notNull()
      .default(sql`'fetch'`),
    records_count: integer('records_count')
      .notNull()
      .default(sql`0`),
    error: text('error')
      .notNull()
      .default(sql`''`),
    artifact_path: text('artifact_path'),
  },
  (table) => [primaryKey({ columns: [table.job_id, table.source_id] })],
);

export const menuRecords = sqliteTable(
  'menu_records',
  {
    source_id: text('source_id').references(() => menuSources.id),
    record_key: text('record_key'),
    dish_id: integer('dish_id')
      .notNull()
      .references(() => dishes.id),
    date: text('date'),
    weekday: text('weekday'),
    time_json: text('time_json').notNull(),
    place: text('place'),
    group_name: text('group_name'),
    price: real('price'),
    spicy: integer('spicy'),
  },
  (table) => [
    primaryKey({ columns: [table.source_id, table.record_key] }),
    index('idx_menu_records_dish').on(table.dish_id),
  ],
);

export const menuSources = sqliteTable(
  'menu_sources',
  {
    id: text('id').primaryKey(),
    article_id: integer('article_id'),
    title: text('title').notNull(),
    url: text('url').notNull(),
    published_date: text('published_date'),
    content_hash: text('content_hash'),
    updated_at: integer('updated_at'),
    checked_at: integer('checked_at'),
    records_count: integer('records_count')
      .notNull()
      .default(sql`0`),
    last_error: text('last_error')
      .notNull()
      .default(sql`''`),
    kind: text('kind')
      .notNull()
      .default(sql`'school'`),
    publication_origin: text('publication_origin')
      .notNull()
      .default(sql`'automatic'`),
    revision: integer('revision')
      .notNull()
      .default(sql`0`),
  },
  (table) => [unique('menu_sources_article_id_unique').on(table.article_id)],
);

export const menuSyncJobs = sqliteTable(
  'menu_sync_jobs',
  {
    id: text('id').primaryKey(),
    trigger: text('trigger').notNull(),
    auto_day: text('auto_day'),
    status: text('status').notNull(),
    phase: text('phase')
      .notNull()
      .default(sql`'queued'`),
    created_at: integer('created_at').notNull(),
    started_at: integer('started_at'),
    finished_at: integer('finished_at'),
    config_revision: integer('config_revision').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    total: integer('total')
      .notNull()
      .default(sql`0`),
    processed: integer('processed')
      .notNull()
      .default(sql`0`),
    succeeded: integer('succeeded')
      .notNull()
      .default(sql`0`),
    failed: integer('failed')
      .notNull()
      .default(sql`0`),
    cancel_requested: integer('cancel_requested')
      .notNull()
      .default(sql`0`),
    error: text('error')
      .notNull()
      .default(sql`''`),
  },
  (table) => [unique('menu_sync_jobs_auto_day_unique').on(table.auto_day)],
);

export const menuSyncLease = sqliteTable(
  'menu_sync_lease',
  {
    id: integer('id').primaryKey(),
    owner: text('owner').notNull(),
    expires_at: integer('expires_at').notNull(),
  },
  (_table) => [check('menu_sync_lease_id_check', sql`id=1`)],
);

export const menuSyncState = sqliteTable('menu_sync_state', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const messages = sqliteTable(
  'messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    user_id: integer('user_id').notNull(),
    type: text('type').notNull(),
    actors: text('actors')
      .notNull()
      .default(sql`'[]'`),
    count: integer('count')
      .notNull()
      .default(sql`1`),
    target_kind: text('target_kind')
      .notNull()
      .default(sql`''`),
    target_id: integer('target_id'),
    title: text('title')
      .notNull()
      .default(sql`''`),
    body: text('body')
      .notNull()
      .default(sql`''`),
    snippet: text('snippet')
      .notNull()
      .default(sql`''`),
    important: integer('important')
      .notNull()
      .default(sql`0`),
    read_at: integer('read_at'),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
  },
  (table) => [
    index('idx_messages_created').on(table.user_id, table.created_at),
    index('idx_messages_user').on(table.user_id, table.read_at),
  ],
);

export const recipes = sqliteTable(
  'recipes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    user_id: integer('user_id').notNull(),
    username: text('username').notNull(),
    name: text('name').notNull(),
    rating: integer('rating')
      .notNull()
      .default(sql`0`),
    comment: text('comment'),
    image_url: text('image_url'),
    is_weekly: integer('is_weekly')
      .notNull()
      .default(sql`0`),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
    dish_id: integer('dish_id').references(() => dishes.id),
  },
  (table) => [
    index('idx_recipes_dish').on(
      table.dish_id,
      sql`${table.created_at} DESC`,
      sql`${table.id} DESC`,
    ),
    index('idx_recipes_weekly').on(table.is_weekly),
  ],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value'),
});

export const shopLikes = sqliteTable(
  'shop_likes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    shop_id: integer('shop_id').notNull(),
    user_id: integer('user_id').notNull(),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
  },
  (table) => [
    index('idx_shop_likes_shop').on(table.shop_id),
    unique('shop_likes_shop_id_user_id_unique').on(table.shop_id, table.user_id),
  ],
);

export const shopReviews = sqliteTable(
  'shop_reviews',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    shop_id: integer('shop_id').notNull(),
    user_id: integer('user_id').notNull(),
    rating: integer('rating').notNull(),
    content: text('content')
      .notNull()
      .default(sql`''`),
    guests: integer('guests'),
    total_price: real('total_price'),
    image_url: text('image_url')
      .notNull()
      .default(sql`''`),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
    updated_at: integer('updated_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
  },
  (table) => [
    index('idx_shop_reviews_shop').on(table.shop_id),
    unique('shop_reviews_shop_id_user_id_unique').on(table.shop_id, table.user_id),
    check('shop_reviews_rating_check', sql`rating BETWEEN 1 AND 5`),
  ],
);

export const shops = sqliteTable(
  'shops',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    address: text('address').notNull(),
    location_note: text('location_note')
      .notNull()
      .default(sql`''`),
    dianping_url: text('dianping_url')
      .notNull()
      .default(sql`''`),
    type: text('type').notNull(),
    lat: real('lat').notNull(),
    lng: real('lng').notNull(),
    north_gate_distance_m: integer('north_gate_distance_m').notNull(),
    north_gate_walk_min: integer('north_gate_walk_min').notNull(),
    east_gate_distance_m: integer('east_gate_distance_m').notNull(),
    east_gate_walk_min: integer('east_gate_walk_min').notNull(),
    campus_distance_m: integer('campus_distance_m')
      .notNull()
      .default(sql`0`),
    campus_walk_min: integer('campus_walk_min')
      .notNull()
      .default(sql`0`),
    metro_station: text('metro_station')
      .notNull()
      .default(sql`''`),
    metro_exit: text('metro_exit')
      .notNull()
      .default(sql`''`),
    metro_distance_m: integer('metro_distance_m').notNull(),
    metro_walk_min: integer('metro_walk_min').notNull(),
    created_by: integer('created_by'),
    created_by_name: text('created_by_name')
      .notNull()
      .default(sql`''`),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
    updated_at: integer('updated_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
  },
  (table) => [
    index('idx_shops_campus').on(table.campus_distance_m),
    index('idx_shops_metro').on(table.metro_distance_m),
    index('idx_shops_east').on(table.east_gate_distance_m),
    index('idx_shops_north').on(table.north_gate_distance_m),
    uniqueIndex('idx_shops_name').on(table.name),
  ],
);

export const tickets = sqliteTable(
  'tickets',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    user_id: integer('user_id').notNull(),
    username: text('username')
      .notNull()
      .default(sql`''`),
    title: text('title').notNull(),
    content: text('content').notNull(),
    visibility: text('visibility')
      .notNull()
      .default(sql`'admin'`),
    category: text('category')
      .notNull()
      .default(sql`'other'`),
    priority: text('priority')
      .notNull()
      .default(sql`'normal'`),
    status: text('status')
      .notNull()
      .default(sql`'pending'`),
    reply_content: text('reply_content')
      .notNull()
      .default(sql`''`),
    reply_image: text('reply_image')
      .notNull()
      .default(sql`''`),
    reply_by: text('reply_by')
      .notNull()
      .default(sql`''`),
    replied_at: integer('replied_at'),
    updated_at: integer('updated_at').notNull().default(0),
    closed_at: integer('closed_at'),
    closed_by: integer('closed_by'),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
  },
  (table) => [
    index('idx_tickets_user').on(table.user_id),
    index('idx_tickets_status').on(table.status),
  ],
);

export const ticketMessages = sqliteTable(
  'ticket_messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ticket_id: integer('ticket_id').notNull(),
    user_id: integer('user_id'),
    username: text('username')
      .notNull()
      .default(sql`''`),
    kind: text('kind')
      .notNull()
      .default(sql`'reply'`),
    content: text('content')
      .notNull()
      .default(sql`''`),
    meta: text('meta')
      .notNull()
      .default(sql`'{}'`),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [index('idx_ticket_messages_ticket').on(table.ticket_id, table.id)],
);

export const ticketAssignees = sqliteTable(
  'ticket_assignees',
  {
    ticket_id: integer('ticket_id').notNull(),
    user_id: integer('user_id').notNull(),
    assigned_by: integer('assigned_by'),
    assigned_at: integer('assigned_at')
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    primaryKey({ columns: [table.ticket_id, table.user_id] }),
    index('idx_ticket_assignees_user').on(table.user_id),
  ],
);

export const titles = sqliteTable(
  'titles',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    key: text('key')
      .notNull()
      .default(sql`''`),
    name: text('name').notNull(),
    hue: text('hue')
      .notNull()
      .default(sql`'stone'`),
    source: text('source')
      .notNull()
      .default(sql`'grant'`),
    rule: text('rule')
      .notNull()
      .default(sql`''`),
    description: text('description')
      .notNull()
      .default(sql`''`),
    owner_user_id: integer('owner_user_id'),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
  },
  (table) => [
    index('idx_titles_owner').on(table.owner_user_id),
    uniqueIndex('idx_titles_owner_name')
      .on(table.owner_user_id, table.name)
      .where(sql`owner_user_id IS NOT NULL`),
    uniqueIndex('idx_titles_public_name')
      .on(table.name)
      .where(sql`owner_user_id IS NULL`),
    uniqueIndex('idx_titles_key')
      .on(table.key)
      .where(sql`key <> ''`),
  ],
);

export const userLoginDays = sqliteTable(
  'user_login_days',
  {
    user_id: integer('user_id'),
    day: text('day'),
  },
  (table) => [primaryKey({ columns: [table.user_id, table.day] })],
);

export const userTitles = sqliteTable(
  'user_titles',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    user_id: integer('user_id').notNull(),
    title_id: integer('title_id').notNull(),
    granted_by: integer('granted_by'),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
  },
  (table) => [
    index('idx_user_titles_title').on(table.title_id),
    index('idx_user_titles_user').on(table.user_id),
    unique('user_titles_user_id_title_id_unique').on(table.user_id, table.title_id),
  ],
);

export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    display_id: text('display_id'),
    email: text('email'),
    password_hash: text('password_hash'),
    sso_subject: text('sso_subject'),
    sso_issuer: text('sso_issuer'),
    student_number: text('student_number'),
    class_name: text('class_name'),
    sso_profile_synced_at: integer('sso_profile_synced_at'),
    session_version: integer('session_version').notNull().default(0),
    real_name: text('real_name')
      .notNull()
      .default(sql`''`),
    username: text('username'),
    nickname: text('nickname'),
    avatar_url: text('avatar_url')
      .notNull()
      .default(sql`''`),
    signature: text('signature'),
    role: text('role')
      .notNull()
      .default(sql`'user'`),
    default_page: text('default_page')
      .notNull()
      .default(sql`'index.html'`),
    default_floor: integer('default_floor')
      .notNull()
      .default(sql`1`),
    recipe_default_view: text('recipe_default_view')
      .notNull()
      .default(sql`'all'`),
    shop_default_sort: text('shop_default_sort')
      .notNull()
      .default(sql`'campus'`),
    shop_default_order: text('shop_default_order')
      .notNull()
      .default(sql`''`),
    shop_default_type: text('shop_default_type')
      .notNull()
      .default(sql`''`),
    shop_layout: text('shop_layout')
      .notNull()
      .default(sql`'stacked'`),
    shop_layout_mode: text('shop_layout_mode')
      .notNull()
      .default(sql`'manual'`),
    default_collection_shops: integer('default_collection_shops'),
    collection_default_public: integer('collection_default_public')
      .notNull()
      .default(sql`0`),
    status: text('status')
      .notNull()
      .default(sql`'active'`),
    ban_reason: text('ban_reason')
      .notNull()
      .default(sql`''`),
    ban_image: text('ban_image')
      .notNull()
      .default(sql`''`),
    allow_appeal: integer('allow_appeal')
      .notNull()
      .default(sql`1`),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(strftime('%s','now'))`),
    last_login_date: text('last_login_date')
      .notNull()
      .default(sql`''`),
    login_streak: integer('login_streak')
      .notNull()
      .default(sql`0`),
    first_login_at: integer('first_login_at'),
    last_login_at: integer('last_login_at'),
    show_role: integer('show_role')
      .notNull()
      .default(sql`1`),
    equipped_title_id: integer('equipped_title_id'),
  },
  (table) => [
    uniqueIndex('users_sso_subject').on(table.sso_issuer, table.sso_subject),
    unique('users_username_unique').on(table.username),
    unique('users_email_unique').on(table.email),
    unique('users_display_id_unique').on(table.display_id),
  ],
);

// Account v2 tables are upgraded transactionally after adoption of legacy databases.
export const accountSessions = sqliteTable('account_sessions', {
  id: text('id').primaryKey(),
  user_id: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  expires_at: integer('expires_at').notNull(),
  created_at: integer('created_at')
    .notNull()
    .default(sql`(unixepoch())`),
});
export const moderationRequests = sqliteTable(
  'moderation_requests',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    user_id: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    subject_key: text('subject_key').notNull(),
    payload: text('payload').notNull(),
    status: text('status').notNull().default('pending'),
    reason: text('reason').notNull().default(''),
    reviewer_id: integer('reviewer_id').references(() => users.id, { onDelete: 'set null' }),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(unixepoch())`),
    reviewed_at: integer('reviewed_at'),
    published_id: integer('published_id'),
  },
  (table) => [
    uniqueIndex('moderation_one_pending')
      .on(table.user_id, table.kind, table.subject_key)
      .where(sql`status='pending'`),
    uniqueIndex('wiki_pending_edit')
      .on(table.subject_key)
      .where(sql`kind='wiki_edit' AND status='pending'`),
  ],
);
export const accountAudit = sqliteTable('account_audit', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  actor_id: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  target_id: integer('target_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  detail: text('detail').notNull().default('{}'),
  created_at: integer('created_at')
    .notNull()
    .default(sql`(unixepoch())`),
});
export const authLimits = sqliteTable('auth_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  reset_at: integer('reset_at').notNull(),
});
export const accountMigrations = sqliteTable('account_migrations', {
  key: text('key').primaryKey(),
  applied_at: integer('applied_at').notNull(),
});

export const wikiFolders = sqliteTable('wiki_folders', {
  id: integer('id').primaryKey(),
  parent_id: integer('parent_id').references(
    (): import('drizzle-orm/sqlite-core').AnySQLiteColumn => wikiFolders.id,
  ),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
  deleted_at: integer('deleted_at'),
});
export const wikiEntries = sqliteTable(
  'wiki_entries',
  {
    id: integer('id').primaryKey(),
    folder_id: integer('folder_id').references(() => wikiFolders.id),
    position: integer('position').notNull().default(0),
    current_revision_id: integer('current_revision_id'),
    manual_locked: integer('manual_locked').notNull().default(0),
    lock_reason: text('lock_reason').notNull().default(''),
    deleted_at: integer('deleted_at'),
  },
  (table) => [index('wiki_entries_folder').on(table.folder_id, table.position, table.id)],
);
export const wikiRevisions = sqliteTable(
  'wiki_revisions',
  {
    id: integer('id').primaryKey(),
    entry_id: integer('entry_id')
      .notNull()
      .references(() => wikiEntries.id),
    title: text('title').notNull(),
    aliases: text('aliases').notNull().default('[]'),
    markdown: text('markdown').notNull(),
    sources: text('sources').notNull().default('[]'),
    images: text('images').notNull().default('[]'),
    summary: text('summary').notNull(),
    user_id: integer('user_id').notNull(),
    reviewer_id: integer('reviewer_id').notNull(),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(unixepoch())`),
    hidden: integer('hidden').notNull().default(0),
    search_text: text('search_text').notNull().default(''),
  },
  (table) => [index('wiki_revisions_entry').on(table.entry_id, table.id)],
);
export const wikiImages = sqliteTable('wiki_images', {
  id: text('id').primaryKey(),
  user_id: integer('user_id').notNull(),
  data: text('data').notNull(),
  created_at: integer('created_at')
    .notNull()
    .default(sql`(unixepoch())`),
});

export const oidcFlows = sqliteTable(
  'oidc_flows',
  {
    id: text('id').primaryKey(),
    payload: text('payload').notNull(),
    expires_at: integer('expires_at').notNull(),
  },
  (table) => [index('oidc_flows_expiry').on(table.expires_at)],
);

export const analyticsEvents = sqliteTable(
  'analytics_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    visitor_key: text('visitor_key').notNull(),
    user_id: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    event_type: text('event_type').notNull().default('pageview'),
    page: text('page').notNull().default(''),
    os: text('os').notNull().default('其他'),
    device_type: text('device_type').notNull().default('other'),
    browser: text('browser').notNull().default('其他'),
    client_type: text('client_type').notNull().default('web'),
    day: text('day').notNull(),
    hour: integer('hour').notNull(),
    created_at: integer('created_at')
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index('idx_analytics_day').on(table.day, table.event_type),
    index('idx_analytics_created').on(table.created_at),
    index('idx_analytics_visitor_day').on(table.day, table.visitor_key),
    index('idx_analytics_user_day').on(table.day, table.user_id),
  ],
);
