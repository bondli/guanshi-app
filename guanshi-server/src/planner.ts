import type { LlmConfig } from './agent'
import {
  createDuty,
  createTimer,
  deactivateMemoryRoutines,
  listDuties,
  listMemories,
  listRoutines,
  upsertRoutine,
} from './repos'
import { ensureRoutineDuties } from './routines'
import { addDays, atLocal, localDate } from './util'

const WEEKDAY_LABEL = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日']

export interface PlannedRoutine {
  title: string
  type: string
  weekday: number
  remindTime: string
  advanceDays: number
}

export interface PlannedDuty {
  title: string
  type: string
  date: string
  time: string
}

export interface PlanResult {
  ok: boolean
  routines: PlannedRoutine[]
  duties: PlannedDuty[]
  reason?: string
}

interface RawPlan {
  routines?: {
    title?: unknown
    type?: unknown
    weekday?: unknown
    remindTime?: unknown
    advanceDays?: unknown
  }[]
  duties?: { title?: unknown; type?: unknown; date?: unknown; time?: unknown }[]
}

function normalizeTitle(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
}

function normalizeTime(value: unknown): string {
  const text = String(value ?? '').trim()
  const match = text.match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return '09:00'
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return '09:00'
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

/**
 * 把长期记忆交给用户自己的模型（DeepSeek 等）规划：
 * - routines：每周重复的事项，比如每周通勤提前一周买票
 * - duties：记忆里有明确日期的近期一次性事项
 * 模型 Key 只在这次请求里使用，不落库。
 */
export async function planWithModel(userId: string, llm: LlmConfig): Promise<PlanResult> {
  const memories = listMemories(userId).slice(0, 50)
  if (!memories.length) return { ok: true, routines: [], duties: [] }

  const today = localDate()
  const routines = listRoutines(userId)
  const openDuties = listDuties(userId)
    .filter((duty) => duty.status !== 'done' && duty.status !== 'dropped')
    .slice(0, 30)

  const system = [
    '你是「管事」的规划器。只输出 JSON，不要解释、不要 Markdown。',
    `今天是 ${today}。`,
    '根据长期记忆，把需要反复提醒的事规划成每周规则 routines；把记忆里明确写了日期的近期事项规划成一次性待办 duties。',
    'JSON 结构：',
    '{"routines":[{"title":"买票：余姚北 → 杭州","type":"行程","weekday":1,"remindTime":"09:00","advanceDays":7}],"duties":[{"title":"给妈妈准备生日礼物","type":"家庭","date":"2026-12-03","time":"09:00"}]}',
    'weekday：1=周一 … 7=周日；remindTime 用 HH:mm；advanceDays 表示提前几天提醒，买票/通勤类默认 7，其他每周事项用 0。',
    '只规划记忆里明确存在的信息，不要编造日期或事项；没有可规划的返回 {"routines":[],"duties":[]}。',
  ].join('\n')

  const user = [
    '长期记忆：',
    memories.map((memory) => `- [${memory.kind}] ${memory.text}`).join('\n'),
    '',
    '已有周期规则：',
    routines.length
      ? routines.map((routine) => `- ${routine.title}｜${WEEKDAY_LABEL[routine.weekday]}｜提前 ${routine.advanceDays} 天`).join('\n')
      : '（无）',
    '',
    '当前未完成待办：',
    openDuties.length
      ? openDuties.map((duty) => `- ${duty.title}｜${duty.date} ${duty.timeLabel}`).join('\n')
      : '（无）',
  ].join('\n')

  const response = await fetch(`${llm.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${llm.apiKey}`,
    },
    body: JSON.stringify({
      model: llm.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.2,
      max_tokens: 900,
    }),
    signal: AbortSignal.timeout(40_000),
  })
  if (!response.ok) {
    throw new Error(`模型接口 ${response.status}: ${await response.text()}`)
  }
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] }
  const content = data.choices?.[0]?.message?.content || ''
  const start = content.indexOf('{')
  const end = content.lastIndexOf('}')
  if (start < 0 || end <= start) return { ok: false, routines: [], duties: [], reason: '模型没有返回 JSON' }

  let raw: RawPlan
  try {
    raw = JSON.parse(content.slice(start, end + 1)) as RawPlan
  } catch {
    return { ok: false, routines: [], duties: [], reason: '模型返回的 JSON 无法解析' }
  }

  const plannedRoutines: PlannedRoutine[] = []
  for (const item of (raw.routines || []).slice(0, 20)) {
    const title = normalizeTitle(item.title)
    const weekday = Number(item.weekday)
    if (!title || !Number.isInteger(weekday) || weekday < 1 || weekday > 7) continue
    const ticket = /买票|车票|通勤|高铁|火车/.test(`${title}${item.type ?? ''}`)
    const advance = Number(item.advanceDays)
    const advanceDays = Number.isFinite(advance) ? Math.min(30, Math.max(0, Math.round(advance))) : ticket ? 7 : 0
    const routine: PlannedRoutine = {
      title,
      type: normalizeTitle(item.type) || (ticket ? '行程' : '习惯'),
      weekday,
      remindTime: normalizeTime(item.remindTime),
      advanceDays,
    }
    upsertRoutine(userId, { ...routine, origin: 'model' })
    plannedRoutines.push(routine)
  }

  const plannedDuties: PlannedDuty[] = []
  const existing = listDuties(userId)
  for (const item of (raw.duties || []).slice(0, 10)) {
    const title = normalizeTitle(item.title)
    const date = item.date
    const time = normalizeTime(item.time)
    if (!title || !isDate(date)) continue
    if (date < today || date > addDays(today, 90)) continue
    if (atLocal(date, time) <= Date.now()) continue
    if (existing.some((duty) => duty.title === title && duty.date === date && duty.status !== 'dropped')) continue
    const duty = createDuty(userId, {
      title,
      type: normalizeTitle(item.type) || '其他',
      source: '记忆',
      status: 'open',
      date,
      timeLabel: time,
      sort: Number(time.replace(':', '')) || 900,
      origin: `长期记忆 · 模型规划`,
      quote: `模型根据长期记忆规划：${title}`,
      rule: '按规划时间提醒一次',
    })
    createTimer(userId, atLocal(date, time), { dutyId: duty.id })
    existing.push(duty)
    plannedDuties.push({ title, type: duty.type, date, time })
  }

  // 模型已经能规划时，正则兜底的旧规则让位，避免重复
  if (plannedRoutines.length) deactivateMemoryRoutines(userId)
  // 模型写入的周期规则立刻补出下一次待办与提醒
  ensureRoutineDuties(userId)
  console.log(
    `[plan] user=${userId} 模型规划 routines=${plannedRoutines.length} duties=${plannedDuties.length}`,
  )
  return { ok: true, routines: plannedRoutines, duties: plannedDuties }
}
