import React from 'react'
import { router, useLocalSearchParams, usePathname } from 'expo-router'
import { Button, Empty, Screen } from '@/src/ui'

/** 兜底页：兼容旧版推送把包名写进 host 的链接 */
export default function NotFoundScreen() {
  const pathname = usePathname()
  const params = useLocalSearchParams<{ messageId?: string }>()
  const messageId = typeof params.messageId === 'string' ? params.messageId : ''
  // 旧链接形如 guanshi://com.guanshi.app/chat?messageId=m_xxx
  const legacyChat = Boolean(messageId) && pathname.endsWith('/chat')

  React.useEffect(() => {
    if (legacyChat) {
      router.replace({ pathname: '/chat', params: { messageId } })
    }
  }, [legacyChat, messageId])

  if (legacyChat) return null

  return (
    <Screen>
      <Empty title="页面不存在" desc="这条链接可能已经失效，回到今日继续吧。" />
      <Button style={{ marginHorizontal: 16 }} onPress={() => router.replace('/')}>
        回到今日
      </Button>
    </Screen>
  )
}
