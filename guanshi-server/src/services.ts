import { extractFromText } from './agent'
import { config } from './config'
import { db } from './db'
import {
  addMessage,
  addOutbox,
  createDuty,
  createTimer,
  dueTimers,
  fireTimer,
  getDuty,
  getUser,
  listDuties,
  listPushTokens,
  markOutboxSent,
  pendingOutbox,
  removePushToken,
  updateDuty,
} from './repos'
import type { Duty } from './types'
import { maskPushToken, sendHuaweiPush } from './huawei'
import { ensureFestivalDuties } from './holidays'
import { refreshRoutines } from './routines'
import { addDays, atLocal, localDate, localTime, now } from './util'

/* ---------------- 推送分发 ---------------- */

function inQuietHours(quietStart: string, quietEnd: string, time = localTime()): boolean {
  if (quietStart === quietEnd) return false
  if (quietStart < quietEnd) return time >= quietStart && time < quietEnd
  return time >= quietStart || time < quietEnd
}

/**
 * 厂商推送：目前只接了华为 Push Kit（自用设备是华为手机），实现见 huawei.ts。
 * 之后要加小米/OPPO/vivo 时，按 push_tokens.platform 在这里分流即可；
 * 前提仍然是客户端先拿到 token 并调 POST /api/push-token 上报。
 */
/** 没有 token 的告警做 10 分钟节流，避免每 30s 刷日志 */
const noTokenWarnedAt = new Map<string, number>()

async function deliver(userId: string, title: string, body: string, data: Record<string, unknown>): Promise<boolean> {
  const tokens = listPushTokens(userId)
  if (!tokens.length) {
    const lastWarn = noTokenWarnedAt.get(userId) ?? 0
    if (now() - lastWarn > 10 * 60_000) {
      console.warn(`[push] ${userId} 没有推送 token，outbox 保留等待重试`)
      noTokenWarnedAt.set(userId, now())
    }
    return false
  }
  noTokenWarnedAt.delete(userId)
  console.log(
    `[push] ${userId} 待下发 token 数=${tokens.length} [${tokens.map(maskPushToken).join(', ')}]`,
  )
  const messageId = typeof data.messageId === 'string' ? data.messageId : undefined
  let delivered = false
  for (const token of tokens) {
    const tokenTag = maskPushToken(token)
    const result = await sendHuaweiPush(token, { title, body, messageId })
    if (result.ok) {
      delivered = true
      console.log(
        `[push] ${userId} token=${tokenTag} 已受理${result.requestId ? ` req=${result.requestId}` : ''}`,
      )
      continue
    }
    if (result.invalidToken) {
      removePushToken(token)
      console.warn(`[push] ${userId} token=${tokenTag} 已失效，已从 push_tokens 删除`)
      continue
    }
    console.warn(
      `[push] ${userId} token=${tokenTag} 下发失败 code=${result.code ?? '-'} msg=${result.message ?? '-'}`,
    )
  }
  console.log(`[push] ${userId} 下发完成 delivered=${delivered} tokens=${tokens.length}`)
  return delivered
}

/** 防止上一轮还没发完、下一轮 tick 又把同一批 pending 再发一次 */
let dispatching = false

export async function dispatchOutbox(): Promise<void> {
  if (dispatching) {
    console.log('[push] 上一轮分发尚未结束，本轮跳过')
    return
  }
  const rows = pendingOutbox()
  if (!rows.length) return
  dispatching = true
  try {
    console.log(`[push] outbox 本轮待处理 ${rows.length} 条`)
    let sent = 0
    let kept = 0
    for (const row of rows) {
      const age = now() - Number(row.created_at)
      // 超过 24 小时还没送达就放弃，避免离线用户积压无限增长
      if (age > 24 * 3600_000) {
        console.warn(
          `[push] outbox #${row.id} user=${row.user_id} 已积压 ${Math.round(age / 3600_000)}h，放弃并标记 sent`,
        )
        markOutboxSent(row.id)
        sent += 1
        continue
      }
      console.log(`[push] outbox #${row.id} user=${row.user_id} title="${row.title}"`)
      const ok = await deliver(row.user_id, row.title, row.body, JSON.parse(row.data || '{}'))
      if (ok) {
        markOutboxSent(row.id)
        sent += 1
        console.log(`[push] outbox #${row.id} 已标记 sent`)
      } else {
        kept += 1
        console.warn(`[push] outbox #${row.id} 未送达，保留 pending`)
      }
    }
    console.log(`[push] outbox 本轮完成 sent=${sent} kept=${kept}`)
  } finally {
    dispatching = false
  }
}

/* ---------------- 晨报 / 复盘（纯模板，0 token） ---------------- */

function todayOpen(userId: string): Duty[] {
  const today = localDate()
  return listDuties(userId)
    .filter((d) => d.date === today && d.status !== 'done' && d.status !== 'dropped')
    .sort((a, b) => a.sort - b.sort)
}

export function sendBriefing(userId: string): { title: string; messageId: string } {
  const user = getUser(userId)
  const list = todayOpen(userId)
  const date = localDate()
  const title = list.length ? `今天 ${list.length} 件事` : '今天没有待办，轻松一点'
  const body = list.length
    ? list.slice(0, 6).map((d) => `· ${d.timeLabel} ${d.title}`).join('\n')
    : '今天没有安排。想做点什么，对我说一句就行。'
  const message = addMessage(userId, 'ai', `${title}\n${body}`, { kind: 'briefing' })
  if (user && !inQuietHours(user.quietStart, user.quietEnd)) {
    addOutbox(userId, title, body, { type: 'briefing', messageId: message.id, date }, message.id)
    console.log(`[briefing] ${userId} 已写 outbox messageId=${message.id}`)
  } else if (user) {
    console.log(`[briefing] ${userId} 处于免打扰 ${user.quietStart}-${user.quietEnd}，跳过推送`)
  }
  console.log(`[briefing] ${userId} ${date}`)
  return { title, messageId: message.id }
}

export function sendReview(userId: string): { title: string; messageId: string } {
  const user = getUser(userId)
  const today = localDate()
  const list = listDuties(userId).filter((d) => d.date === today)
  const done = list.filter((d) => d.status === 'done')
  const open = list.filter((d) => d.status !== 'done' && d.status !== 'dropped')
  const title = `今天完成 ${done.length} / ${list.length}`
  const lines = [
    ...done.slice(0, 5).map((d) => `✓ ${d.title}`),
    ...open.slice(0, 5).map((d) => `○ ${d.title}`),
  ]
  const body = lines.length ? lines.join('\n') : '今天没有安排，也算好好休息。'
  const message = addMessage(userId, 'ai', `${title}\n${body}`, { kind: 'review' })
  if (user && !inQuietHours(user.quietStart, user.quietEnd)) {
    addOutbox(userId, title, body, { type: 'review', messageId: message.id, date: today }, message.id)
    console.log(`[review] ${userId} 已写 outbox messageId=${message.id}`)
  } else if (user) {
    console.log(`[review] ${userId} 处于免打扰 ${user.quietStart}-${user.quietEnd}，跳过推送`)
  }
  console.log(`[review] ${userId} ${today}`)
  return { title, messageId: message.id }
}

/* ---------------- 定时提醒 ---------------- */

export function armReminder(userId: string, dutyId: string, dueAt: number): void {
  createTimer(userId, dueAt, { dutyId })
}

function remindDuty(userId: string, dutyId: string | null): void {
  if (!dutyId) {
    console.log(`[reminder] user=${userId} 没有 dutyId，跳过`)
    return
  }
  const duty = getDuty(userId, dutyId)
  if (!duty) {
    console.warn(`[reminder] user=${userId} duty=${dutyId} 不存在，跳过`)
    return
  }
  if (duty.status === 'done' || duty.status === 'dropped') {
    console.log(`[reminder] user=${userId} duty=${duty.id} 状态=${duty.status}，跳过`)
    return
  }
  // 同一时刻可能有重复定时器（历史数据或重复排程），60 秒内只提醒一次
  if (duty.lastNotifiedAt && now() - duty.lastNotifiedAt < 60_000) {
    console.log(`[reminder] user=${userId} duty=${duty.id} 刚刚已提醒过，跳过重复触发`)
    return
  }
  const user = getUser(userId)
  const today = localDate()
  console.log(
    `[reminder] 触发 user=${userId} duty=${duty.id} title="${duty.title}" date=${duty.date} time=${duty.timeLabel}`,
  )
  // 提前提醒（比如节日提前 14 天）时 duty.date 还在未来，别说「到点了」
  const text = duty.date === today
    ? `${duty.timeLabel} 到点了：${duty.title}`
    : `${duty.title}｜${Number(duty.date.slice(5, 7))} 月 ${Number(duty.date.slice(8, 10))} 日，可以开始准备了`
  const message = addMessage(userId, 'ai', text, { kind: 'duty', dutyId: duty.id })
  updateDuty(userId, duty.id, { lastNotifiedAt: now() })
  if (user && !inQuietHours(user.quietStart, user.quietEnd)) {
    addOutbox(userId, '该做这件事了', text, { type: 'duty', dutyId: duty.id, messageId: message.id }, message.id)
    console.log(`[reminder] user=${userId} 已写 outbox messageId=${message.id}`)
  } else if (user) {
    console.log(`[reminder] user=${userId} 处于免打扰 ${user.quietStart}-${user.quietEnd}，跳过推送`)
  } else {
    console.warn(`[reminder] user=${userId} 不存在，消息已生成但不推送`)
  }
}

/* ---------------- 事件处理 ---------------- */

export function handleEvent(userId: string, kind: string, payload: Record<string, unknown>): Duty | null {
  const text = typeof payload.text === 'string' ? payload.text : ''
  if (!text) {
    console.log(`[event] user=${userId} kind=${kind} 没有文本，跳过`)
    return null
  }
  const extracted = extractFromText(text)
  if (!extracted) {
    console.log(`[event] user=${userId} kind=${kind} 未识别出待办，跳过`)
    return null
  }
  const today = localDate()
  const date = extracted.date || today
  // 同一条短信/通知可能被重复上报，已有同名同日期待办就不再生成，也不再推送
  const duplicate = listDuties(userId).some(
    (duty) => duty.title === extracted.title && duty.date === date && duty.status !== 'dropped',
  )
  if (duplicate) {
    console.log(`[event] user=${userId} kind=${kind} 已有相同待办「${extracted.title}」，跳过`)
    return null
  }
  const duty = createDuty(userId, {
    title: extracted.title,
    type: extracted.type,
    source: kind === 'sms' ? '短信' : kind === 'notification' ? '通知' : '其他',
    status: 'pending',
    confidence: extracted.confidence,
    date,
    timeLabel: extracted.timeLabel,
    quote: extracted.quote,
    origin: `${kind === 'sms' ? '短信' : '通知'} · ${localTime()} · 待确认`,
    rule: extracted.rule,
    sort: 1800,
  })
  const message = addMessage(userId, 'ai', `从${kind === 'sms' ? '短信' : '通知'}里发现一件事：${duty.title}。要我记下来吗？`, {
    kind: 'duty',
    dutyId: duty.id,
  })
  addOutbox(userId, '发现一件待办', message.text, { type: 'duty', dutyId: duty.id, messageId: message.id }, message.id)
  return duty
}

/* ---------------- 调度器 ---------------- */

let timer: NodeJS.Timeout | null = null
let festivalSyncedOn = ''
let routineSyncedOn = ''

/** 每天第一次 tick 时，给所有用户补齐未来一年的节日待办 */
function ensureFestivalDutiesDaily(): void {
  const today = localDate()
  if (festivalSyncedOn === today) return
  festivalSyncedOn = today
  const users = db.prepare('SELECT id FROM users').all() as { id: string }[]
  for (const user of users) {
    try {
      const created = ensureFestivalDuties(user.id)
      if (created) console.log(`[festival] ${user.id} 新增 ${created} 条节日待办`)
    } catch (error) {
      console.warn('[festival] 生成节日待办失败', error)
    }
  }
}

/** 每天从长期记忆同步一次周期事项，并补齐下一次待办与提醒 */
function ensureRoutinesDaily(): void {
  const today = localDate()
  if (routineSyncedOn === today) return
  routineSyncedOn = today
  const users = db.prepare('SELECT id FROM users').all() as { id: string }[]
  for (const user of users) {
    try {
      const created = refreshRoutines(user.id)
      if (created) console.log(`[routine] ${user.id} 本次新增 ${created} 条周期待办`)
    } catch (error) {
      console.warn('[routine] 同步周期事项失败', error)
    }
  }
}

function ensureDailyTimers(): void {
  const today = localDate()
  const tomorrow = addDays(today, 1)
  const users = db.prepare('SELECT id,briefing_time,review_time FROM users').all() as {
    id: string
    briefing_time: string
    review_time: string
  }[]
  for (const user of users) {
    for (const date of [today, tomorrow]) {
      createTimer(user.id, atLocal(date, user.briefing_time), {
        kind: 'briefing',
        id: `briefing_${user.id}_${date}`,
      })
      createTimer(user.id, atLocal(date, user.review_time), {
        kind: 'review',
        id: `review_${user.id}_${date}`,
      })
    }
  }
}

function tick(): void {
  try {
    ensureDailyTimers()
    ensureFestivalDutiesDaily()
    ensureRoutinesDaily()
    const timers = dueTimers(now())
    for (const item of timers) {
      console.log(`[scheduler] 到期 timer #${item.id} kind=${item.kind} user=${item.user_id}`)
      if (item.kind === 'briefing') sendBriefing(item.user_id)
      else if (item.kind === 'review') sendReview(item.user_id)
      else remindDuty(item.user_id, item.duty_id)
      fireTimer(item.id)
    }

    // 处理端侧上报的事件
    const events = db
      .prepare('SELECT * FROM events WHERE status = ? ORDER BY created_at LIMIT 20')
      .all('pending') as { id: number; user_id: string; kind: string; payload: string }[]
    if (events.length) console.log(`[event] 本轮待处理 ${events.length} 条`)
    for (const event of events) {
      try {
        console.log(`[event] 处理 #${event.id} user=${event.user_id} kind=${event.kind}`)
        handleEvent(event.user_id, event.kind, JSON.parse(event.payload || '{}'))
        db.prepare('UPDATE events SET status = ? WHERE id = ?').run('done', event.id)
        console.log(`[event] #${event.id} 已标记 done`)
      } catch (error) {
        console.warn(`[event] #${event.id} 处理失败`, error)
        db.prepare('UPDATE events SET status = ?, attempts = attempts + 1 WHERE id = ?').run('failed', event.id)
      }
    }

    void dispatchOutbox()
  } catch (error) {
    console.warn('[scheduler] tick failed', error)
  }
}

export function startScheduler(): void {
  if (timer) return
  tick()
  timer = setInterval(tick, 30_000)
  console.log(`[scheduler] 已启动，时区 ${config.timezone}，30s 一轮`)
}

export function stopScheduler(): void {
  if (timer) clearInterval(timer)
  timer = null
}
