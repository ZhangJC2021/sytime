import { useEffect, useState } from 'react';
import { distance, formatTime, money, safeUrl } from '../lib/api';
import { ImageViewer } from './Media';
import { SiteLink } from './SiteLink';
import { reviewLabels, type Submission } from './Submissions';
import { Avatar, Icon, Stars } from './ui';
import { WikiDiff, WikiMarkdown } from './WikiMarkdown';
import './AdminReviews.css';

export const kindMeta: Record<string, { icon: string; hue: string; short: string }> = {
  username: { icon: 'tag', hue: 'indigo', short: '拾光号' },
  avatar: { icon: 'image', hue: 'teal', short: '头像' },
  nickname: { icon: 'user', hue: 'indigo', short: '昵称' },
  signature: { icon: 'pencil', hue: 'stone', short: '个性签名' },
  dish_review: { icon: 'utensils', hue: 'ochre', short: '菜品评价' },
  shop: { icon: 'store', hue: 'bamboo', short: '店铺推荐' },
  shop_review: { icon: 'star', hue: 'teal', short: '店铺评价' },
  appeal: { icon: 'ban', hue: 'vermilion', short: '封禁申诉' },
  wiki_create: { icon: 'book', hue: 'wisteria', short: 'Wiki 新建' },
  wiki_edit: { icon: 'layers', hue: 'wisteria', short: 'Wiki 修改' },
};

export const detailFields: Record<string, string> = {
  extra_info: '补充信息',
  value: '申请内容',
  name: '名称',
  dish_id: '菜品编号',
  shop_id: '店铺编号',
  rating: '评分',
  comment: '评价内容',
  content: '评价内容',
  appeal_reason: '申诉理由',
  address: '地址',
  location_note: '位置说明',
  dianping_url: '点评链接',
  type: '店铺类型',
  lat: '纬度',
  lng: '经度',
  campus_distance_m: '距学校',
  campus_walk_min: '步行耗时',
  metro_station: '最近地铁站',
  metro_exit: '地铁出口',
  metro_distance_m: '距地铁站',
  metro_walk_min: '地铁步行',
  guests: '就餐人数',
  total_price: '消费总价',
};

export function isExternalHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\/[^\s]+$/i.test(value.trim());
}

export function formatDuration(start?: number, end?: number) {
  if (!start || !end || end < start) return '';
  const diff = end - start;
  if (diff < 60) return '1 分钟内处理';
  if (diff < 3600) return `耗时 ${Math.round(diff / 60)} 分钟`;
  if (diff < 86400) return `耗时 ${(diff / 3600).toFixed(1).replace(/\.0$/, '')} 小时`;
  return `耗时 ${Math.round(diff / 86400)} 天`;
}

export function formatRelative(timestamp?: number) {
  if (!timestamp) return '';
  const diff = Math.floor(Date.now() / 1000) - timestamp;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} 天前`;
  return formatTime(timestamp);
}

export function applicantOf(r?: Submission | null) {
  return {
    id: r?.user_id,
    auth_source: r?.auth_source,
    real_name: r?.real_name,
    username: r?.username,
    nickname: r?.nickname,
    avatar_url: r?.avatar_url,
  };
}

export function reviewerOf(r?: Submission | null) {
  return {
    id: r?.reviewer_id,
    auth_source: r?.reviewer_auth_source,
    real_name: r?.reviewer_real_name,
    username: r?.reviewer_username,
    nickname: r?.reviewer_nickname,
    avatar_url: r?.reviewer_avatar_url,
  };
}

export function resolveRequestImage(
  request: Submission,
): { src: string; caption: string; note?: string } | null {
  const payload = request.payload || {};
  const ctx = request.context || {};
  const raw =
    (typeof payload.image_data === 'string' && payload.image_data) ||
    (typeof payload.image_url === 'string' && payload.image_url) ||
    ctx.published_image_url ||
    '';
  const safe = safeUrl(raw);
  if (!safe) return null;
  const label =
    request.kind === 'avatar'
      ? request.status === 'approved'
        ? '已通过头像'
        : '待审核头像'
      : request.kind === 'appeal'
        ? '申诉附图'
        : request.status === 'approved'
          ? '已发布配图'
          : '待审核配图';
  return {
    src: safe,
    caption: label,
    note: ctx.image_from_current_profile ? '展示当前公开头像' : undefined,
  };
}

export function ReviewImageCard({
  src,
  caption,
  note,
  compact = false,
}: {
  src: string;
  caption: string;
  note?: string;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div className="review-media-error" role="status">
        <Icon name="image-off" />
        <div>
          <strong>{caption}加载失败</strong>
          <p>图片文件可能已损坏、格式不受支持或暂不可访问，不影响查看其余文字字段。</p>
        </div>
      </div>
    );
  }

  return (
    <figure className={`review-media-card${compact ? ' review-media-card--compact' : ''}`}>
      <button
        type="button"
        className="review-media-card__trigger"
        aria-label={`放大查看${caption}`}
        onClick={() => setZoomed(true)}
      >
        <img
          className="admin-review-image review-media-card__img"
          src={src}
          alt={caption}
          onError={() => setFailed(true)}
        />
        <span className="review-media-card__zoom" aria-hidden="true">
          <Icon name="fullscreen" />
          放大查看
        </span>
      </button>
      <figcaption className="review-media-card__cap">
        <span>{caption}</span>
        {note && <small>{note}</small>}
      </figcaption>
      {zoomed && <ImageViewer src={src} caption={caption} onClose={() => setZoomed(false)} />}
    </figure>
  );
}

export function ReviewContentShowcase({
  request,
  defaultWikiView = 'diff',
}: {
  request: Submission;
  defaultWikiView?: 'diff' | 'preview';
}) {
  const payload = request.payload || {};
  const ctx = request.context || {};
  const [wikiView, setWikiView] = useState<'diff' | 'preview'>(defaultWikiView);
  const resolvedImage = resolveRequestImage(request);

  useEffect(() => {
    setWikiView(defaultWikiView);
  }, [request.id, defaultWikiView]);

  if (typeof payload.markdown === 'string') {
    const aliases = Array.isArray(payload.aliases)
      ? payload.aliases.map(String).filter(Boolean)
      : typeof payload.aliases === 'string' && payload.aliases.trim()
        ? payload.aliases
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const sources = Array.isArray(payload.sources)
      ? payload.sources.map(String).filter(Boolean)
      : typeof payload.sources === 'string' && payload.sources.trim()
        ? [payload.sources.trim()]
        : [];
    const wikiImages = Array.isArray(payload.images) ? payload.images.map(String) : [];

    return (
      <div className="review-content-stack">
        <dl className="admin-detail review-detail-grid">
          <div>
            <dt>词条标题</dt>
            <dd className="review-detail-strong">{String(payload.title || '')}</dd>
          </div>
          <div>
            <dt>归属文件夹</dt>
            <dd>{String(payload.folder_path || '根目录')}</dd>
          </div>
          <div>
            <dt>编辑摘要</dt>
            <dd>{String(payload.summary || '未填写')}</dd>
          </div>
          {aliases.length > 0 && (
            <div>
              <dt>词条别名</dt>
              <dd className="review-chip-list">
                {aliases.map((alias) => (
                  <span key={alias} className="review-meta-chip">
                    {alias}
                  </span>
                ))}
              </dd>
            </div>
          )}
          {sources.length > 0 && (
            <div>
              <dt>参考来源</dt>
              <dd className="review-source-list">
                {sources.map((src, idx) =>
                  isExternalHttpUrl(src) ? (
                    <a key={idx} href={src} target="_blank" rel="noopener noreferrer">
                      {src}
                    </a>
                  ) : (
                    <span key={idx}>{src}</span>
                  ),
                )}
              </dd>
            </div>
          )}
        </dl>

        <div className="review-wiki-box">
          <div className="review-wiki-box__head">
            <span className="review-wiki-box__label">正文内容</span>
            <div
              className="segmented review-segmented-sm"
              role="tablist"
              aria-label="Wiki 预览模式"
            >
              <button
                type="button"
                role="tab"
                className="segmented__item"
                aria-selected={wikiView === 'diff'}
                onClick={() => setWikiView('diff')}
              >
                差异对比
              </button>
              <button
                type="button"
                role="tab"
                className="segmented__item"
                aria-selected={wikiView === 'preview'}
                onClick={() => setWikiView('preview')}
              >
                效果预览
              </button>
            </div>
          </div>
          {wikiView === 'diff' ? (
            <WikiDiff before={String(payload.before_markdown || '')} after={payload.markdown} />
          ) : (
            <div className="review-wiki-preview">
              <WikiMarkdown source={payload.markdown} />
            </div>
          )}
        </div>

        {wikiImages.length > 0 && (
          <div className="review-media-grid">
            {wikiImages.map((imgId, idx) => (
              <ReviewImageCard
                key={imgId}
                src={`/api/wiki/images/${imgId}`}
                caption={`Wiki 配图 ${idx + 1}`}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  const profileCompareKinds = ['username', 'nickname', 'signature'];
  const isProfileText = profileCompareKinds.includes(request.kind);
  const perPerson =
    payload.guests && payload.total_price != null && Number(payload.guests) > 0
      ? Number(payload.total_price) / Number(payload.guests)
      : null;

  const extraEntries = Object.entries(payload).filter(
    ([key, value]) =>
      !['image_data', 'image_url', 'before_markdown', 'source_submission_id'].includes(key) &&
      value != null &&
      String(value).trim() !== '',
  );

  return (
    <div className="review-content-stack">
      {isProfileText && (
        <div className="review-compare" aria-label="变更对照">
          <div className="review-compare__col">
            <span className="review-compare__label">当前账号生效值</span>
            <p className="review-compare__val">
              {ctx.current_value ? ctx.current_value : <span className="u-muted">（空）</span>}
            </p>
          </div>
          <span className="review-compare__arrow" aria-hidden="true">
            <Icon name="arrow-right" />
          </span>
          <div className="review-compare__col review-compare__col--next">
            <span className="review-compare__label">
              {request.status === 'approved'
                ? '已通过的申请内容'
                : request.status === 'pending'
                  ? '本次申请修改为'
                  : '原申请内容'}
            </span>
            <p className="review-compare__val">
              {String(payload.value || '').trim() ? (
                String(payload.value)
              ) : (
                <span className="u-muted">（清空）</span>
              )}
            </p>
          </div>
        </div>
      )}

      {request.kind === 'avatar' && (
        <div className="review-avatar-compare">
          <div className="review-avatar-compare__box">
            <span className="review-compare__label">当前账号头像</span>
            <div className="review-avatar-compare__stage">
              <Avatar user={applicantOf(request)} size="lg" />
            </div>
          </div>
          <span className="review-compare__arrow" aria-hidden="true">
            <Icon name="arrow-right" />
          </span>
          <div className="review-avatar-compare__box review-avatar-compare__box--next">
            <span className="review-compare__label">
              {request.status === 'approved' ? '本次通过的头像' : '本次申请的新头像'}
            </span>
            {resolvedImage ? (
              <ReviewImageCard
                src={resolvedImage.src}
                caption={resolvedImage.caption}
                note={resolvedImage.note}
                compact
              />
            ) : (
              <div className="review-media-cleared">
                <Icon name="image-off" />
                <span>
                  {request.status === 'pending'
                    ? '未检测到头像图片'
                    : '原待审核图片已按隐私规则清理'}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {request.kind === 'dish_review' && (
        <div className="review-highlight-card">
          <div className="review-highlight-card__top">
            <div>
              <span className="review-compare__label">评价菜品</span>
              <div className="review-highlight-card__title">
                <strong>
                  {ctx.dish_name || String(payload.name || `菜品 #${payload.dish_id}`)}
                </strong>
                {ctx.dish_exists !== false && Boolean(payload.dish_id) && (
                  <SiteLink
                    className="review-inline-link"
                    href={`/dish?id=${String(payload.dish_id)}`}
                  >
                    查看菜品页 <Icon name="external" />
                  </SiteLink>
                )}
              </div>
            </div>
            {payload.rating != null && (
              <div className="review-rating-pill">
                <Stars rating={Number(payload.rating)} />
                <strong>{Number(payload.rating).toFixed(1)}</strong>
              </div>
            )}
          </div>
          <div className="review-quote-box">
            {String(payload.comment || '').trim() || (
              <span className="u-muted">仅提交评分，未填写文字评价。</span>
            )}
          </div>
        </div>
      )}

      {request.kind === 'shop_review' && (
        <div className="review-highlight-card">
          <div className="review-highlight-card__top">
            <div>
              <span className="review-compare__label">评价店铺</span>
              <div className="review-highlight-card__title">
                <strong>{ctx.shop_name || `店铺 #${payload.shop_id}`}</strong>
                {ctx.shop_type && <span className="review-meta-chip">{ctx.shop_type}</span>}
                {ctx.shop_exists !== false && Boolean(payload.shop_id) && (
                  <SiteLink
                    className="review-inline-link"
                    href={`/shop?id=${String(payload.shop_id)}`}
                  >
                    查看店铺页 <Icon name="external" />
                  </SiteLink>
                )}
              </div>
              {ctx.shop_address && <p className="review-highlight-card__sub">{ctx.shop_address}</p>}
            </div>
            {payload.rating != null && (
              <div className="review-rating-pill">
                <Stars rating={Number(payload.rating)} />
                <strong>{Number(payload.rating).toFixed(1)}</strong>
              </div>
            )}
          </div>
          {(payload.guests || payload.total_price != null) && (
            <div className="review-chip-list">
              {payload.guests != null && (
                <span className="review-meta-chip">就餐 {String(payload.guests)} 人</span>
              )}
              {payload.total_price != null && (
                <span className="review-meta-chip">总价 {money(payload.total_price)}</span>
              )}
              {perPerson != null && (
                <span className="review-meta-chip">人均约 {money(perPerson)}</span>
              )}
            </div>
          )}
          <div className="review-quote-box">
            {String(payload.content || '').trim() || (
              <span className="u-muted">仅提交评分，未填写文字评价。</span>
            )}
          </div>
        </div>
      )}

      {request.kind === 'shop' && (
        <div className="review-highlight-card">
          <div className="review-highlight-card__top">
            <div>
              <span className="review-compare__label">推荐新店铺</span>
              <div className="review-highlight-card__title">
                <strong>{String(payload.name || '')}</strong>
                {payload.type != null && (
                  <span className="review-meta-chip">{String(payload.type)}</span>
                )}
              </div>
              {payload.address != null && (
                <p className="review-highlight-card__sub">{String(payload.address)}</p>
              )}
            </div>
          </div>
          <div className="review-chip-list">
            {payload.campus_distance_m != null && (
              <span className="review-meta-chip">
                <Icon name="walk" />
                距校 {distance(payload.campus_distance_m)}
                {payload.campus_walk_min != null ? ` · 约 ${payload.campus_walk_min} 分钟` : ''}
              </span>
            )}
            {payload.metro_station != null && String(payload.metro_station) && (
              <span className="review-meta-chip">
                <Icon name="map-pin" />
                {String(payload.metro_station)}
                {payload.metro_exit ? ` ${payload.metro_exit}` : ''}
                {payload.metro_distance_m != null ? ` · ${distance(payload.metro_distance_m)}` : ''}
              </span>
            )}
          </div>
        </div>
      )}

      {request.kind === 'appeal' && (
        <div className="review-appeal-stack">
          <div className="review-callout-warn">
            <span className="review-compare__label">封禁原因</span>
            <p>{ctx.ban_reason || '未记录封禁原因'}</p>
          </div>
          <div className="review-highlight-card">
            <span className="review-compare__label">申诉理由</span>
            <div className="review-quote-box">{String(payload.appeal_reason || '')}</div>
          </div>
        </div>
      )}

      {request.kind !== 'avatar' && resolvedImage && (
        <ReviewImageCard
          src={resolvedImage.src}
          caption={resolvedImage.caption}
          note={resolvedImage.note}
        />
      )}

      <dl className="admin-detail review-detail-grid">
        {extraEntries.length > 0 ? (
          extraEntries.map(([key, value]) => {
            let formatted: string =
              typeof value === 'object' ? JSON.stringify(value) : String(value);
            if (key === 'campus_distance_m' || key === 'metro_distance_m')
              formatted = distance(value);
            else if (key === 'campus_walk_min' || key === 'metro_walk_min')
              formatted = `${value} 分钟`;
            else if (key === 'total_price') formatted = money(value);
            else if (key === 'guests') formatted = `${value} 人`;
            else if (key === 'rating') formatted = `${value} / 5 分`;
            return (
              <div key={key}>
                <dt>{detailFields[key] || key}</dt>
                <dd>
                  {key === 'dianping_url' && isExternalHttpUrl(value) ? (
                    <a href={value} target="_blank" rel="noopener noreferrer">
                      {value}
                    </a>
                  ) : (
                    formatted
                  )}
                </dd>
              </div>
            );
          })
        ) : (
          <div>
            <dt>申请类型</dt>
            <dd>{reviewLabels[request.kind] || request.kind}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
