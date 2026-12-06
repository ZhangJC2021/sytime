'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('./helpers/accounts-fixture.cjs');
const { query } = require('../packages/db/src/client.ts');

test('工单系统：独立详情、多轮回复、多人协办、内部备注、状态流转与权限隔离', async (t) => {
  const { api, db, account } = await fixture(t);
  const operator = await account('tk_operator', 'operator');
  const adminA = await account('tk_admin_a', 'admin');
  const adminB = await account('tk_admin_b', 'admin');
  const student = await account('tk_student', 'student');
  const outsider = await account('tk_outsider', 'user');

  // 1. Create ticket with category
  const created = await api('/api/tickets', {
    method: 'POST',
    token: student.token,
    body: {
      title: '食堂食谱同步延迟',
      content: '今天中午的食谱还没有刷新出来，麻烦看一下。',
      category: 'bug',
      visibility: 'admin',
    },
  });
  assert.equal(created.status, 201);
  const ticketId = created.data.ticket.id;
  assert.equal(created.data.ticket.status, 'pending');
  assert.equal(created.data.ticket.category, 'bug');

  // Outsider cannot view or reply
  assert.equal((await api(`/api/tickets/${ticketId}`, { token: outsider.token })).status, 403);
  assert.equal(
    (
      await api(`/api/tickets/${ticketId}/replies`, {
        method: 'POST',
        token: outsider.token,
        body: { content: '越权回复' },
      })
    ).status,
    403,
  );

  // Author can view detail & permissions
  const authorDetail = await api(`/api/tickets/${ticketId}`, { token: student.token });
  assert.equal(authorDetail.status, 200);
  assert.equal(authorDetail.data.ticket.title, '食堂食谱同步延迟');
  assert.equal(authorDetail.data.permissions.is_author, true);
  assert.equal(authorDetail.data.permissions.can_staff, false);
  assert.equal(authorDetail.data.permissions.can_note, false);
  assert.equal(authorDetail.data.eligible_staff, undefined);

  // Author cannot post internal note
  assert.equal(
    (
      await api(`/api/tickets/${ticketId}/replies`, {
        method: 'POST',
        token: student.token,
        body: { content: '尝试内部备注', kind: 'internal_note' },
      })
    ).status,
    403,
  );

  // 2. Multi-admin collaboration: adminA claims and assigns adminB
  const claim = await api(`/api/admin/tickets/${ticketId}/assignees`, {
    method: 'PUT',
    token: adminA.token,
    body: { action: 'add' },
  });
  assert.equal(claim.status, 200);
  assert.equal(claim.data.ticket.assignees.length, 1);
  assert.equal(claim.data.ticket.assignees[0].id, adminA.id);

  const assignB = await api(`/api/admin/tickets/${ticketId}/assignees`, {
    method: 'PUT',
    token: adminA.token,
    body: { action: 'add', user_id: adminB.id },
  });
  assert.equal(assignB.status, 200);
  assert.equal(assignB.data.ticket.assignees.length, 2);

  // adminB receives assignment notification pointing to dedicated ticket page
  const adminBMessages = (await api('/api/messages', { token: adminB.token })).data.messages;
  const assignMsg = adminBMessages.find((m) => m.title === '你被指派协助处理工单');
  assert.ok(assignMsg);
  assert.equal(assignMsg.target.url, `/ticket?id=${ticketId}`);

  // 3. Internal note by adminA: visible to adminB, invisible to student
  const note = await api(`/api/tickets/${ticketId}/replies`, {
    method: 'POST',
    token: adminA.token,
    body: {
      kind: 'internal_note',
      content: '内部排查：数据源缓存卡住，请 adminB 帮忙核对定时任务。',
    },
  });
  assert.equal(note.status, 201);
  assert.equal(note.data.ticket.status, 'pending'); // internal note does not alter status

  const adminBView = await api(`/api/tickets/${ticketId}`, { token: adminB.token });
  assert.equal(adminBView.status, 200);
  assert.equal(adminBView.data.ticket.note_count, 1);
  assert.ok(
    adminBView.data.timeline.some(
      (item) => item.kind === 'internal_note' && item.content.includes('内部排查'),
    ),
  );

  const studentViewAfterNote = await api(`/api/tickets/${ticketId}`, { token: student.token });
  assert.equal(studentViewAfterNote.data.ticket.note_count, 0);
  assert.equal(
    studentViewAfterNote.data.timeline.some((item) => item.kind === 'internal_note'),
    false,
  );

  // 4. Multi-turn replies: adminA replies (auto pending -> in_progress), student follows up, adminB replies & resolves
  const reply1 = await api(`/api/tickets/${ticketId}/replies`, {
    method: 'POST',
    token: adminA.token,
    body: { content: '收到，我们正在排查食谱缓存问题。' },
  });
  assert.equal(reply1.status, 201);
  assert.equal(reply1.data.status, 'in_progress');
  assert.equal(reply1.data.ticket.status, 'in_progress');

  const followUp = await api(`/api/tickets/${ticketId}/replies`, {
    method: 'POST',
    token: student.token,
    body: { content: '补充一下，我是在手机端和桌面端都看不到今日午餐。' },
  });
  assert.equal(followUp.status, 201);
  assert.equal(followUp.data.ticket.reply_count, 2);

  const reply2 = await api(`/api/tickets/${ticketId}/replies`, {
    method: 'POST',
    token: adminB.token,
    body: { content: '定时任务已经重启并完成同步，现在刷新即可看到。', next_status: 'resolved' },
  });
  assert.equal(reply2.status, 201);
  assert.equal(reply2.data.ticket.status, 'resolved');
  assert.equal(reply2.data.ticket.reply_count, 3);
  assert.equal(reply2.data.ticket.participants.length, 3); // student + adminA + adminB

  // Replies on resolved ticket fail unless reopening
  assert.equal(
    (
      await api(`/api/tickets/${ticketId}/replies`, {
        method: 'POST',
        token: student.token,
        body: { content: '已结束直接回复' },
      })
    ).status,
    409,
  );

  // 5. Author can reopen, staff can close
  const reopened = await api(`/api/tickets/${ticketId}/status`, {
    method: 'PATCH',
    token: student.token,
    body: { status: 'pending' },
  });
  assert.equal(reopened.status, 200);
  assert.equal(reopened.data.ticket.status, 'pending');

  // Update metadata (priority & category)
  const metaUpdate = await api(`/api/admin/tickets/${ticketId}`, {
    method: 'PATCH',
    token: adminA.token,
    body: { priority: 'high', category: 'content' },
  });
  assert.equal(metaUpdate.status, 200);
  assert.equal(metaUpdate.data.ticket.priority, 'high');
  assert.equal(metaUpdate.data.ticket.category, 'content');

  // Priority change event is hidden from submitter
  const studentAfterMeta = await api(`/api/tickets/${ticketId}`, { token: student.token });
  assert.equal(
    studentAfterMeta.data.timeline.some(
      (i) => i.kind === 'event' && i.meta?.event === 'priority_changed',
    ),
    false,
  );

  // Admin list filtering & counts
  const listOpen = await api('/api/admin/tickets?status=open&priority=high&assignee=me&q=食谱', {
    token: adminA.token,
  });
  assert.equal(listOpen.status, 200);
  assert.equal(listOpen.data.tickets.length, 1);
  assert.equal(listOpen.data.tickets[0].id, ticketId);
  assert.equal(listOpen.data.status_counts.open, 1);
  assert.equal(listOpen.data.status_counts.pending, 1);

  // Escalate visibility to operator-only removes admin assignees and restricts admin access
  const escalated = await api(`/api/admin/tickets/${ticketId}`, {
    method: 'PATCH',
    token: adminA.token,
    body: { visibility: 'operator' },
  });
  assert.equal(escalated.status, 200);
  assert.equal(escalated.data.escalated, true);
  assert.equal((await api(`/api/tickets/${ticketId}`, { token: adminA.token })).status, 403);
  assert.equal((await api(`/api/tickets/${ticketId}`, { token: adminB.token })).status, 403);

  // Operator still sees it, assignees were cleaned, and operator can close it
  const opView = await api(`/api/tickets/${ticketId}`, { token: operator.token });
  assert.equal(opView.status, 200);
  assert.equal(opView.data.ticket.assignees.length, 0);

  const closed = await api(`/api/tickets/${ticketId}/status`, {
    method: 'PATCH',
    token: operator.token,
    body: { status: 'closed' },
  });
  assert.equal(closed.status, 200);
  assert.equal(closed.data.ticket.status, 'closed');

  // Operator audit records include all ticket actions
  const auditRes = await api('/api/admin/audit?category=tickets&limit=50', {
    token: operator.token,
  });
  assert.equal(auditRes.status, 200);
  const actions = new Set(auditRes.data.events.map((e) => e.action));
  for (const expected of [
    'ticket.replied',
    'ticket.note_added',
    'ticket.status_changed',
    'ticket.assigned',
    'ticket.updated',
  ]) {
    assert.ok(actions.has(expected), `missing audit action ${expected}`);
  }

  // Legacy data backfill works idempotently
  const legacyId = Number(
    query(
      db,
      "INSERT INTO tickets(user_id,username,title,content,visibility,status,reply_content,reply_by,replied_at) VALUES(?,?,?,'旧内容','admin','resolved','旧批复',?,unixepoch())",
    ).run(student.id, student.username, '历史工单', operator.username).lastInsertRowid,
  );
  require('../apps/api/src/domain/tickets/store').migrate(db);
  const legacyDetail = await api(`/api/tickets/${legacyId}`, { token: student.token });
  assert.equal(legacyDetail.status, 200);
  assert.equal(legacyDetail.data.ticket.reply_count, 1);
  assert.ok(
    legacyDetail.data.timeline.some((m) => m.kind === 'reply' && m.content === '旧批复'),
  );

  // Markdown content is preserved verbatim while list excerpts and notifications strip syntax
  const mdTicket = await api('/api/tickets', {
    method: 'POST',
    token: student.token,
    body: {
      title: 'Markdown 工单测试',
      content: '## 复现步骤\n\n- [ ] 打开[校园地图](/map)\n- 查看 **北门** `marker-1`',
      category: 'bug',
      visibility: 'admin',
    },
  });
  assert.equal(mdTicket.status, 201);
  const mdId = mdTicket.data.ticket.id;
  const mdReply = await api(`/api/tickets/${mdId}/replies`, {
    method: 'POST',
    token: operator.token,
    body: {
      content: '### 排查结果\n\n已修复 **北门坐标**，详情见 [Wiki](/wiki?id=1)\n```json\n{"ok":true}\n```',
    },
  });
  assert.equal(mdReply.status, 201);
  assert.ok(mdReply.data.ticket.content.includes('## 复现步骤'));
  assert.ok(mdReply.data.timeline.some((m) => m.kind === 'reply' && m.content.includes('```json')));

  const mineAfterMd = await api('/api/tickets/mine', { token: student.token });
  const mdItem = mineAfterMd.data.tickets.find((item) => item.id === mdId);
  assert.ok(mdItem);
  assert.ok(mdItem.last_reply_excerpt.includes('排查结果'));
  assert.ok(mdItem.last_reply_excerpt.includes('北门坐标'));
  assert.equal(mdItem.last_reply_excerpt.includes('###'), false);
  assert.equal(mdItem.last_reply_excerpt.includes('**'), false);
  assert.equal(mdItem.last_reply_excerpt.includes('```'), false);

  const studentMsgs = (await api('/api/messages', { token: student.token })).data.messages;
  const mdNotify = studentMsgs.find((m) => m.body.includes('Markdown 工单测试'));
  assert.ok(mdNotify);
  assert.equal(mdNotify.body.includes('###'), false);
  assert.equal(mdNotify.body.includes('**'), false);
});
