import { config } from './config'

/**
 * 华为推送（HMS Push）服务端通道。
 * 走「通知消息」而不是「透传消息」：消息由系统通知中心展示，
 * 应用被杀死也能收到，点通知通过 intent 直接回到对应消息。
 */

const OAUTH_URL = 'https://oauth-login.cloud.huawei.com/oauth2/v3/token'
const SEND_URL = 'https://push-api.cloud.huawei.com/v1'

/** 与 app.json 的 scheme、applicationId 保持一致 */
const DEEP_LINK_SCHEME = 'guanshi'
const APP_PACKAGE = 'com.guanshi.app'

interface CachedToken {
  value: string
  expiresAt: number
}

let cached: CachedToken | null = null

/** 日志里只展示前后几位，避免把完整 push token 打出来 */
export function maskPushToken(token: string): string {
  if (token.length <= 12) return `${token.slice(0, 4)}…`
  return `${token.slice(0, 8)}…${token.slice(-4)}`
}

export function huaweiConfigured(): boolean {
  return Boolean(config.huawei.clientId && config.huawei.clientSecret)
}

async function accessToken(force = false): Promise<string> {
  if (!force && cached && cached.expiresAt - 60_000 > Date.now()) return cached.value
  console.log(`[huawei] access token ${force ? '强制刷新' : '首次获取/已过期'}，请求 OAuth`)
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.huawei.clientId,
    client_secret: config.huawei.clientSecret,
  })
  const startedAt = Date.now()
  const response = await fetch(OAUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(10_000),
  })
  const json = (await response.json().catch(() => ({}))) as {
    access_token?: string
    expires_in?: number
    error?: number | string
    error_description?: string
  }
  if (!json.access_token) {
    console.warn(
      `[huawei] OAuth 失败 status=${response.status} error=${json.error ?? '-'} ${json.error_description ?? ''}`.trim(),
    )
    throw new Error(`华为鉴权失败：${json.error ?? response.status} ${json.error_description ?? ''}`.trim())
  }
  cached = { value: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 }
  console.log(
    `[huawei] OAuth 成功 status=${response.status} expires_in=${json.expires_in ?? 3600}s 耗时=${Date.now() - startedAt}ms`,
  )
  return cached.value
}

export interface HuaweiMessage {
  title: string
  body: string
  /** 点通知后回到的消息 id */
  messageId?: string
  /** 测试消息：豁免资讯营销类每日 2 条的频控 */
  test?: boolean
  /** 排查用：none 不带点击动作，legacy 用旧版带包名 host 的 intent */
  click?: 'message' | 'legacy' | 'none'
}

export interface HuaweiSendResult {
  ok: boolean
  /** 该 token 已失效，应从 push_tokens 里删掉 */
  invalidToken: boolean
  code?: string
  message?: string
  /** 华为侧的请求 id，排查未展示时可以用它找华为支持 */
  requestId?: string
}

function clickIntent(messageId?: string): string {
  // Expo Router 把 scheme 后的第一段当路径：guanshi://chat?messageId=xxx → /chat。
  // 不要把包名放在 host 位置，否则会被解析成 /com.guanshi.app/chat 导致页面找不到。
  const target = messageId ? `chat?messageId=${encodeURIComponent(messageId)}` : 'chat'
  return `intent://${target}#Intent;scheme=${DEEP_LINK_SCHEME};package=${APP_PACKAGE};launchFlags=0x10000000;end`
}

function legacyClickIntent(messageId?: string): string {
  const path = messageId ? `/chat?messageId=${encodeURIComponent(messageId)}` : '/chat'
  // 旧版可正常展示的写法，保留用于排查
  return `intent://${APP_PACKAGE}${path}#Intent;scheme=${DEEP_LINK_SCHEME};launchFlags=0x10000000;end`
}

function buildPayload(pushToken: string, message: HuaweiMessage): Record<string, unknown> {
  const notification: Record<string, unknown> = {
    title: message.title,
    body: message.body,
    importance: 'NORMAL',
    // 华为桌面图标角标：每来一条通知数字 +1，点开/清掉通知后由系统递减
    badge: {
      add_num: 1,
      class: `${APP_PACKAGE}.MainActivity`,
    },
  }
  const click = message.click ?? 'message'
  if (click === 'message') {
    notification.click_action = { type: 1, intent: clickIntent(message.messageId) }
  } else if (click === 'legacy') {
    notification.click_action = { type: 1, intent: legacyClickIntent(message.messageId) }
  }
  const android: Record<string, unknown> = {
    ttl: '86400s',
    notification,
  }
  // 自分类权益通过后 category=WORK 才是「锁屏+铃声+振动」，未通过时带上也会被归为资讯营销
  if (config.huawei.category) android.category = config.huawei.category
  // 调测阶段用测试消息，豁免每日单设备 2 条的资讯营销频控
  if (config.huawei.testMessage || message.test) android.target_user_type = 1

  return {
    validate_only: false,
    message: {
      token: [pushToken],
      notification: { title: message.title, body: message.body },
      android,
    },
  }
}

export async function sendHuaweiPush(pushToken: string, message: HuaweiMessage): Promise<HuaweiSendResult> {
  if (!huaweiConfigured()) {
    console.warn('[huawei] clientId / clientSecret 未配置，跳过发送')
    return { ok: false, invalidToken: false, message: '未配置华为推送凭据' }
  }
  const tokenTag = maskPushToken(pushToken)
  const test = Boolean(config.huawei.testMessage || message.test)
  const click = message.click ?? 'message'
  console.log(
    `[huawei] 准备发送 token=${tokenTag} title="${message.title}" messageId=${message.messageId ?? '-'} ` +
      `category=${config.huawei.category || '(未设置)'} test=${test} click=${click}`,
  )
  const payload = JSON.stringify(buildPayload(pushToken, message))
  // 完整报文里只把 token 换成脱敏形式，方便对照华为文档排查频控/点击动作
  console.log(`[huawei] 报文 token=${tokenTag} ${payload.replace(pushToken, tokenTag)}`)
  let last: HuaweiSendResult = { ok: false, invalidToken: false, message: '未知错误' }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) console.warn(`[huawei] token=${tokenTag} 鉴权失效，重新获取 token 后重试`)
    let auth: string
    try {
      auth = await accessToken(attempt > 0)
    } catch (error) {
      console.error(`[huawei] token=${tokenTag} 获取 access token 失败：${(error as Error).message}`)
      return { ok: false, invalidToken: false, message: (error as Error).message }
    }
    const startedAt = Date.now()
    try {
      console.log(`[huawei] POST messages:send token=${tokenTag} attempt=${attempt + 1}/2`)
      const response = await fetch(`${SEND_URL}/${config.huawei.clientId}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json;charset=utf-8' },
        body: payload,
        signal: AbortSignal.timeout(10_000),
      })
      const json = (await response.json().catch(() => ({}))) as {
        code?: string
        msg?: string
        request_id?: string
      }
      console.log(
        `[huawei] 响应 token=${tokenTag} status=${response.status} code=${json.code ?? '-'} ` +
          `msg=${json.msg ?? '-'} requestId=${json.request_id ?? '-'} 耗时=${Date.now() - startedAt}ms`,
      )
      if (json.code === '80000000') {
        console.log(`[huawei] token=${tokenTag} 受理成功 requestId=${json.request_id ?? '-'}`)
        return { ok: true, invalidToken: false, requestId: json.request_id }
      }
      last = {
        ok: false,
        invalidToken: json.code === '80300007',
        code: json.code ?? String(response.status),
        message: json.msg,
      }
      // 鉴权失效时强制换一次 token 再试
      if (json.code === '80200001' && attempt === 0) continue
      console.warn(
        `[huawei] token=${tokenTag} 受理失败 code=${last.code} msg=${last.message ?? '-'} invalidToken=${last.invalidToken}`,
      )
      return last
    } catch (error) {
      last = { ok: false, invalidToken: false, message: (error as Error).message }
      console.error(`[huawei] token=${tokenTag} 请求异常：${last.message}`)
    }
  }
  console.warn(`[huawei] token=${tokenTag} 最终发送失败 code=${last.code ?? '-'} msg=${last.message ?? '-'}`)
  return last
}
