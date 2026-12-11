import type { Duty } from './types'

export function todayISO(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDaysISO(offset: number, base = new Date()): string {
  const d = new Date(base)
  d.setDate(d.getDate() + offset)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function weekdayCN(isoStr: string): string {
  const [y, m, d] = isoStr.split('-').map(Number)
  const index = new Date(y, m - 1, d).getDay()
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][index]
}

export function dateLabel(isoStr: string): string {
  const [, m, d] = isoStr.split('-')
  return `${Number(m)} 月 ${Number(d)} 日`
}

export function shortDate(ts: number): string {
  const d = new Date(ts)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

/** 助手消息时间：当天只显示时间，昨天加「昨天」，更早显示日期 */
export function chatStamp(ts: number): string {
  const d = new Date(ts)
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const day = localDateOf(ts)
  if (day === todayISO()) return time
  if (day === addDaysISO(-1)) return `昨天 ${time}`
  if (d.getFullYear() === new Date().getFullYear()) {
    return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${time}`
  }
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 ${time}`
}

export function timeAgo(ts: number): string {
  const diff = Date.now() - ts
  if (diff < 60_000) return '刚刚'
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小时前`
  return shortDate(ts)
}

export function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 11) return '早上好'
  if (hour < 14) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

export type Bucket = '今天' | '明天' | '本周' | '以后' | '昨天' | '更早'

export function bucketOf(date: string, today = todayISO()): Bucket {
  if (date === today) return '今天'
  if (date === addDaysISO(-1)) return '昨天'
  if (date < today) return '更早'
  if (date === addDaysISO(1)) return '明天'
  if (date <= addDaysISO(7)) return '本周'
  return '以后'
}

export function isToday(date: string): boolean {
  return date === todayISO()
}

function dayDiff(date: string, base: string): number {
  const [y1, m1, d1] = date.split('-').map(Number)
  const [y2, m2, d2] = base.split('-').map(Number)
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86_400_000)
}

/** 相对日期：今天 / 明天 / 后天 / 昨天 / 前天，更远用周几或具体日期 */
export function relativeDateLabel(date: string, today = todayISO()): string {
  const diff = dayDiff(date, today)
  if (diff === 0) return '今天'
  if (diff === 1) return '明天'
  if (diff === 2) return '后天'
  if (diff === -1) return '昨天'
  if (diff === -2) return '前天'
  if (diff > 2 && diff <= 7) return weekdayCN(date)
  return dateLabel(date)
}

/**
 * 待办提醒时间的展示文案。库里存的 timeLabel 可能写着「后天 6:30」，
 * 隔天就过期了，所以展示时按 duty.date 相对今天重新算日期部分。
 */
export function reminderText(date: string, timeLabel: string): string {
  const rest = timeLabel
    .replace(/^(今天|明天|后天|前天|昨天|今晚|明晚)\s*/, '')
    .replace(/^(周[一二三四五六日天]|星期[一二三四五六日天])\s*/, '')
    .replace(/^\d{1,2}\s*月\s*\d{1,2}\s*日\s*/, '')
    .trim()
  const day = relativeDateLabel(date)
  return rest ? `${day} ${rest}` : day
}

export function sortDuties(list: Duty[]): Duty[] {
  return [...list].sort((a, b) => (a.date === b.date ? a.sort - b.sort : a.date.localeCompare(b.date)))
}

export function localDateOf(ts: number): string {
  const d = new Date(ts)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function firstLine(text: string): string {
  return text.split('\n').map((line) => line.trim()).filter(Boolean)[0] || text
}
