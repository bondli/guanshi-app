import {
  createDuty,
  createTimer,
  listDuties,
  listMemories,
  listRoutines,
  upsertRoutine,
} from './repos'
import { addDays, atLocal, localDate, weekdayCN } from './util'

const WEEKDAY_BY_CN: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  日: 7,
  天: 7,
}

const WEEKDAY_LABEL = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日']

function weekdayIndex(date: string): number {
  return WEEKDAY_BY_CN[weekdayCN(date).slice(-1)] ?? 1
}

/** 记忆里写了具体时间就用具体时间，否则默认早上 9 点提醒 */
function parseRemindTime(text: string): string {
  const hm = text.match(/(\d{1,2})[:：](\d{2})/)
  if (hm) return `${String(Number(hm[1])).padStart(2, '0')}:${hm[2]}`
  const hour = text.match(/(?:早上|上午|中午|下午|晚上)?\s*(\d{1,2})\s*点/)
  if (!hour) return '09:00'
  let value = Number(hour[1])
  if (/下午|晚上/.test(text) && value < 12) value += 12
  return `${String(Math.min(23, value)).padStart(2, '0')}:00`
}

/** 通勤、出行、车票类记忆要提前一周买票；其他每周事项当天提醒 */
function isTravel(text: string): boolean {
  return /→|->|去|到|回|上班|下班|通勤|高铁|火车|车票/.test(text)
}

/**
 * 从长期记忆里识别「每周X …」的周期事项。
 * 例如「每周一 余姚北 → 杭州，每周五 杭州 → 余姚北」会生成两条买票提醒。
 */
export function syncRoutinesFromMemories(userId: string): number {
  // 已经有模型规划出的规则时，不再用正则兜底，避免两套规则重复排程
  if (listRoutines(userId).some((routine) => routine.origin === 'model')) return 0
  let added = 0
  for (const memory of listMemories(userId)) {
    for (const match of memory.text.matchAll(/每(?:周|礼拜)\s*([一二三四五六日天])\s*([^，,；;。\n]*)/g)) {
      const weekday = WEEKDAY_BY_CN[match[1]]
      const detail = match[2].trim().replace(/[。；;，,]+$/, '')
      if (!weekday || !detail) continue
      const travel = isTravel(detail)
      const advance = Number(match[0].match(/提前\s*(\d+)\s*天/)?.[1] ?? (travel ? 7 : 0))
      const title = (travel ? `买票：${detail}` : detail).slice(0, 40)
      if (
        upsertRoutine(userId, {
          title,
          type: travel ? '行程' : '习惯',
          weekday,
          remindTime: parseRemindTime(detail),
          advanceDays: advance,
        })
      ) {
        added += 1
        console.log(
          `[routine] user=${userId} 从记忆新增周期提醒「${title}」 ${WEEKDAY_LABEL[weekday]} 提前 ${advance} 天`,
        )
      }
    }
  }
  return added
}

/**
 * 给周期事项生成具体待办：
 * 出行日按 weekday 推算，提醒日 = 出行日 - advanceDays。
 * 同名同日期已存在就不重复创建，下一轮只补下一次。
 */
export function ensureRoutineDuties(userId: string, horizonDays = 30): number {
  const today = localDate()
  const duties = listDuties(userId)
  let created = 0
  for (const routine of listRoutines(userId)) {
    let target: { travelDate: string; remindDate: string } | null = null
    for (let offset = 0; offset <= horizonDays; offset += 1) {
      const travelDate = addDays(today, offset)
      if (weekdayIndex(travelDate) !== routine.weekday) continue
      const remindDate = addDays(travelDate, -routine.advanceDays)
      if (remindDate < today) continue
      target = { travelDate, remindDate }
      break
    }
    if (!target) continue
    const exists = duties.some(
      (duty) => duty.title === routine.title && duty.date === target!.remindDate && duty.status !== 'dropped',
    )
    if (exists) continue

    const weekLabel = WEEKDAY_LABEL[routine.weekday]
    const duty = createDuty(userId, {
      title: routine.title,
      type: routine.type,
      source: '记忆',
      status: 'open',
      date: target.remindDate,
      timeLabel: `${weekLabel} ${routine.remindTime}`,
      sort: Number(routine.remindTime.replace(':', '')) || 900,
      origin: `长期记忆 · 每${weekLabel}`,
      quote: `从记忆发现：${routine.title}。出行日 ${target.travelDate}，提前 ${routine.advanceDays} 天提醒。`,
      rule: routine.advanceDays
        ? `每${weekLabel}出行，提前 ${routine.advanceDays} 天提醒买票`
        : `每${weekLabel}提醒一次`,
    })
    createTimer(userId, atLocal(target.remindDate, routine.remindTime), { dutyId: duty.id })
    duties.push(duty)
    created += 1
    console.log(
      `[routine] user=${userId} 新增周期待办「${routine.title}」 提醒日=${target.remindDate} 出行日=${target.travelDate}`,
    )
  }
  return created
}

/** 记忆新增后立即尝试生成周期事项，不必等第二天的调度 */
export function refreshRoutines(userId: string): number {
  syncRoutinesFromMemories(userId)
  return ensureRoutineDuties(userId)
}
