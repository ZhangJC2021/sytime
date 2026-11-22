'use strict';
const sharp = require('sharp');
const { structuralTables } = require('./images');
const { tablePrompt, reviewPrompt } = require('./prompts');
const { MenuError, TIMES, validateRecords } = require('./schema');

const text = { type: ['string', 'null'] };
const COMPACT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    complete: { type: 'boolean' },
    issues: { type: 'array', items: { type: 'string' } },
    groups: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          date: { type: 'string' },
          time: { type: 'array', items: { type: 'string', enum: TIMES } },
          places: { type: 'array', minItems: 1, items: text },
          group: text,
          items: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                name: { type: 'string' },
                price_text: { type: ['string', 'null'] },
                spicy: { type: ['boolean', 'null'] },
              },
              required: ['name', 'price_text', 'spicy'],
            },
          },
        },
        required: ['date', 'time', 'places', 'group', 'items'],
      },
    },
  },
  required: ['complete', 'issues', 'groups'],
};
const REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    groups: COMPACT_SCHEMA.properties.groups,
    problems: { type: 'array', items: { type: 'string' } },
  },
  required: ['groups', 'problems'],
};
function normalizeGroups(groups) {
  // School proper noun: vision frequently mistakes 泮 for 洋 in this typeface.
  const label = (value) =>
    typeof value === 'string' ? value.replaceAll('洋水居', '泮水居').trim() : value;
  return groups.map((group) => {
    const rawName = label(group.group);
    const brackets = [...(rawName || '').matchAll(/[（(]([^）)]+)[）)]/g)]
      .map((match) => match[1].trim())
      .filter((place) => /楼|厅|居|校区/.test(place));
    const name = /课间/.test(rawName || '')
      ? '大课间'
      : brackets.length
        ? rawName.replace(/[（(][^）)]+[）)]/g, '').trim()
        : rawName;
    const time = name === '大课间' ? [] : group.time;
    // Explicit stall labels override a table-wide campus list. Derive the same
    // locations on every date, instead of asking vision to reinterpret them.
    const local = [...(name || '').matchAll(/([^、&＆]+?)(?:风味|现煮)/g)]
      .map((match) => match[1].trim())
      .filter(
        (place) => /楼|厅|居|校区/.test(place) && !/^[一二三四五六七八九十0-9]+楼$/.test(place),
      );
    return {
      ...group,
      group: name,
      time,
      places: [
        ...new Set(
          local.length
            ? local
            : brackets.length
              ? brackets
              : group.places.map((place) =>
                  label(place)
                    .replace(/(?:风味|现煮)$/, '')
                    .trim(),
                ),
        ),
      ],
    };
  });
}
function expandGroups(groups) {
  const rows = [];
  for (const g of normalizeGroups(groups))
    for (const item of g.items)
      for (const place of g.places)
        rows.push({
          date: g.date,
          weekday: null,
          time: g.time,
          place,
          group: g.group,
          name: item.name,
          spicy: item.spicy,
          price: parsePrice(item.price_text),
        });
  return rows.length ? validateRecords(rows) : [];
}
const identity = (rows) => JSON.stringify(rows.map((row) => JSON.stringify(row)).sort());
function parsePrice(value) {
  if (value === null || !String(value).trim()) return null;
  const raw = String(value).replace(/\s/g, '');
  if (/^(免费|免|0元)$/.test(raw)) return 0;
  const amounts = [...raw.matchAll(/(\d+(?:\.\d+)?)元/g)].map((m) => Number(m[1]));
  if (amounts.length === 1) return amounts[0];
  if (!amounts.length && /^\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  return null;
}

// Keep complete table titles, headers and rows together. Two table pipelines
// can run concurrently; a failed table prevents publication of the whole image.
async function extractMenuImage(image, source, model, { onProgress, imageIndex = 0 } = {}) {
  onProgress?.('layout');
  const physical = await structuralTables(image);
  const regions = physical.length
    ? physical.map((table) => table.box)
    : [{ left: 0, top: 0, width: image.width, height: image.height }];
  const results = new Array(regions.length);
  let next = 0;
  let failure;
  async function readTable(region) {
    const data = await sharp(image.data).extract(region).png().toBuffer();
    onProgress?.('recognize');
    const images = [
      { data, label: '学校菜谱中的完整表格，包含原始标题和表头', detail: 'original' },
    ];
    let result;
    let checked;
    let feedback = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        result ||= await model.request({
          name: 'menu_table_v2',
          schema: COMPACT_SCHEMA,
          prompt: tablePrompt({ source, feedback }),
          images,
          validateResult(value) {
            if (!value.complete || value.issues.length)
              throw new MenuError('菜单有未读清的内容：' + value.issues.join('；').slice(0, 500));
          },
        });
        result.groups = normalizeGroups(result.groups);
        checked = expandGroups(result.groups);
        onProgress?.('audit');
        const audit = await model.request({
          // A cached A -> B -> A review cycle cannot converge on later jobs.
          // Re-read the image after a disagreement instead of replaying it.
          refresh: attempt > 0,
          name: 'menu_table_review_v2',
          schema: REVIEW_SCHEMA,
          prompt: reviewPrompt({ source, groups: result.groups }),
          images,
        });
        if (audit.problems.length)
          throw new MenuError('菜单复核未通过：' + audit.problems.join('；').slice(0, 600));
        const reviewed = expandGroups(audit.groups);
        const stable = identity(checked) === identity(reviewed);
        result = { complete: true, issues: [], groups: normalizeGroups(audit.groups) };
        checked = reviewed;
        if (stable) break;
        if (attempt === 2) throw new MenuError('菜单复核结果未收敛，原有菜单保留');
      } catch (error) {
        model.signal?.throwIfAborted();
        if (
          attempt === 2 ||
          ['model_rate_limit', 'model_budget', 'model_http'].includes(error.code)
        )
          throw error;
        feedback =
          '\n上次读取未通过：' +
          error.message +
          '\n上次候选数据（必须对照原图，不是事实依据）：' +
          JSON.stringify(result?.groups || []);
        result = undefined;
      }
    }
    return { records: checked, groups: result.groups };
  }
  await Promise.all(
    Array.from({ length: Math.min(2, regions.length) }, async () => {
      while (!failure && next < regions.length) {
        const index = next++;
        try {
          results[index] = await readTable(regions[index]);
        } catch (error) {
          failure ||= error;
        }
      }
    }),
  );
  const records = [],
    evidence = [],
    blocks = [];
  for (const [index, result] of results.entries()) {
    if (!result) continue;
    records.push(...result.records);
    evidence.push({
      image_index: imageIndex,
      table_index: index,
      bbox: regions[index],
      groups: result.groups,
    });
    blocks.push({
      id: String(index) + ':all',
      bbox: regions[index],
      records_count: result.records.length,
    });
  }
  if (failure) {
    failure.menu_diagnostic = {
      image_index: imageIndex,
      partial_records: records,
      evidence,
      blocks,
    };
    throw failure;
  }
  return { records: validateRecords(records), evidence, layout: { regions }, blocks };
}
module.exports = {
  extractMenuImage,
  extractGeminiImage: extractMenuImage,
  COMPACT_SCHEMA,
  parsePrice,
  normalizeGroups,
};
