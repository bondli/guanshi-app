export type DutyStatus = 'open' | 'pending' | 'done' | 'dropped'

export interface Duty {
  id: string
  userId: string
  title: string
  type: string
  source: string
  status: DutyStatus
  confidence?: number
  date: string
  timeLabel: string
  sort: number
  origin: string
  quote: string
  rule: string
  createdAt: number
  updatedAt: number
  lastNotifiedAt?: number
  doneAt?: number
  history: { t: string; s: string }[]
}

export interface Message {
  id: string
  userId: string
  role: 'me' | 'ai'
  text: string
  kind?: 'briefing' | 'review' | 'duty' | null
  dutyId?: string | null
  createdAt: number
  read: number
}

export interface Collection {
  id: string
  userId: string
  type: 'link' | 'image' | 'text'
  source: string
  status: 'inbox' | 'reviewed'
  title: string
  excerpt: string
  url: string
  note: string
  imagePath?: string | null
  meta: string
  /** 剪贴板读到的原始分享文本，用于「打开原链接」时复制回去 */
  clip: string
  createdAt: number
}

export interface Memory {
  id: string
  userId: string
  kind: string
  text: string
  createdAt: number
}

export interface Family {
  id: string
  userId: string
  name: string
  relation: string
  birthday: string
  note: string
}

/** 从长期记忆里识别出的周期事项，用来生成每周待办与提醒 */
export interface Routine {
  id: string
  userId: string
  title: string
  type: string
  /** 1=周一 … 7=周日 */
  weekday: number
  remindTime: string
  /** 提前几天提醒，买票类默认 7 天 */
  advanceDays: number
  /** memory=规则兜底解析，model=模型规划 */
  origin: 'memory' | 'model'
  active: boolean
}

export interface User {
  id: string
  deviceId: string
  name: string
  plan: string
  timezone: string
  briefingTime: string
  reviewTime: string
  quietStart: string
  quietEnd: string
  reminderStyle: 'quiet' | 'standard' | 'active'
  createdAt: number
}

export interface Timer {
  id: string
  userId: string
  dutyId?: string | null
  kind: 'remind' | 'briefing' | 'review'
  dueAt: number
  fired: number
}
