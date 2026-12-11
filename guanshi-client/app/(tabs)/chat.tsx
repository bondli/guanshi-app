import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Trash2 } from 'lucide-react-native'
import {
  Composer,
  MessageBubble,
  QuickChips,
  TypingBubble,
  VoiceOverlay,
} from '@/src/components/chat'
import { pickImage, recognizeImage } from '@/src/lib/native'
import { todayISO } from '@/src/lib/format'
import { useApp } from '@/src/lib/store'
import type { Duty } from '@/src/lib/types'
import { usePalette } from '@/src/theme/tokens'
import { BrandMark, IconButton, Screen } from '@/src/ui'

export default function ChatScreen() {
  const p = usePalette()
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ messageId?: string; voice?: string }>()
  const messages = useApp((s) => s.messages)
  const duties = useApp((s) => s.duties)
  const settings = useApp((s) => s.settings)
  const chatLoading = useApp((s) => s.chatLoading)
  const highlight = useApp((s) => s.highlight)
  const sendChat = useApp((s) => s.sendChat)
  const toggleDuty = useApp((s) => s.toggleDuty)
  const snoozeDuty = useApp((s) => s.snoozeDuty)
  const markRead = useApp((s) => s.markRead)
  const refresh = useApp((s) => s.refresh)
  const setHighlight = useApp((s) => s.setHighlight)
  const clearChat = useApp((s) => s.clearChat)
  const showToast = useApp((s) => s.showToast)
  const confirm = useApp((s) => s.confirm)

  const [input, setInput] = useState('')
  const [voiceOpen, setVoiceOpen] = useState(false)
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null)
  const messageOffsets = useRef<Record<string, number>>({})
  const lastVoiceParam = useRef('')

  const todayDuties = duties.filter((d) => d.date === todayISO() && d.status !== 'dropped')
  const dutyMap = new Map(duties.map((d) => [d.id, d]))

  useFocusEffect(
    useCallback(() => {
      if (params.messageId) setHighlight(String(params.messageId))
      // 没有 WebSocket 后，进入助手时主动拉一次，补上离线期间的新消息
      void refresh().then(() => markRead())
    }, [markRead, params.messageId, refresh, setHighlight]),
  )

  useEffect(() => {
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80)
    return () => clearTimeout(timer)
  }, [messages.length, chatLoading])

  // 从推送点进来时滚到对应消息，而不是停在最新一条
  useEffect(() => {
    const target = typeof params.messageId === 'string' ? params.messageId : ''
    if (!target) return undefined
    const timers = [150, 500].map((delay) =>
      setTimeout(() => {
        const y = messageOffsets.current[target]
        if (typeof y === 'number') {
          scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true })
        }
      }, delay),
    )
    return () => timers.forEach((timer) => clearTimeout(timer))
  }, [params.messageId, messages.length])

  useEffect(() => {
    // 首页「说一句」每次带新的时间戳，回到助手页就能重新拉起语音浮层
    if (!params.voice || params.voice === lastVoiceParam.current) return
    lastVoiceParam.current = params.voice
    setVoiceOpen(true)
  }, [params.voice])

  const handleSend = (text?: string) => {
    const value = (text ?? input).trim()
    if (!value) return
    setInput('')
    void sendChat(value)
  }

  const handleCamera = async () => {
    const shot = await pickImage()
    if (!shot || shot.kind !== 'image' || !shot.path) return
    showToast('正在识别截图…')
    const ocr = await recognizeImage(shot.path)
    if (!ocr?.text) {
      showToast('图里没有识别到文字')
      return
    }
    void sendChat(`我发了一张截图，上面写着：${ocr.text.slice(0, 300)}`)
  }

  const onClear = async () => {
    const ok = await confirm({
      title: '清空对话',
      message: '会清掉云端和本机的对话记录，已创建的待办不受影响。',
      confirmText: '清空',
      tone: 'danger',
    })
    if (ok) await clearChat()
  }

  const onCompleteAll = async () => {
    const list = todayDuties.filter((d) => d.status !== 'done')
    for (const duty of list) {
      await toggleDuty(duty.id)
    }
  }

  const onOpenDuty = (duty: Duty) => router.push(`/duty/${duty.id}`)

  return (
    <Screen>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 16,
          paddingTop: insets.top + 10,
          paddingBottom: 10,
          backgroundColor: p.bg,
        }}
      >
        <BrandMark />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: p.fg }}>AI管事</Text>
          <Text style={{ marginTop: 1, fontSize: 10.5, color: p.muted }} numberOfLines={1}>
            记得亲朋的生日，也记得每周五下班赶车回家
          </Text>
        </View>
        <IconButton icon={<Trash2 size={19} color={p.fg} />} onPress={onClear} label="清空对话" />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
      >
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 }}
          keyboardShouldPersistTaps="handled"
        >
          {messages.map((message) => (
            <View
              key={message.id}
              onLayout={(event) => {
                messageOffsets.current[message.id] = event.nativeEvent.layout.y
              }}
            >
              <MessageBubble
                message={message}
                duty={message.dutyId ? dutyMap.get(message.dutyId) : undefined}
                todayDuties={todayDuties}
                highlight={highlight === message.id}
                onToggleDuty={(duty) => void toggleDuty(duty.id)}
                onSnooze={(duty) => void snoozeDuty(duty.id)}
                onOpenDuty={onOpenDuty}
                onCompleteAll={() => void onCompleteAll()}
                onOpenToday={() => router.push('/')}
              />
            </View>
          ))}
          {chatLoading ? <TypingBubble /> : null}
          {!messages.length ? (
            <View style={{ paddingVertical: 40, alignItems: 'center', gap: 8 }}>
              <BrandMark size={56} />
              <Text style={{ fontSize: 14, fontWeight: '600', color: p.fg }}>今天想做点什么？</Text>
              <Text style={{ fontSize: 12, color: p.muted, textAlign: 'center', lineHeight: 18 }}>
                随口说一句就行。{'把事情交给我，到点我会提醒你。'}
              </Text>
            </View>
          ) : null}
        </ScrollView>

        <QuickChips onPick={handleSend} />
        <Composer
          value={input}
          onChangeText={setInput}
          onSend={() => handleSend()}
          onMic={() => setVoiceOpen(true)}
          onCamera={() => void handleCamera()}
          sending={chatLoading}
        />
      </KeyboardAvoidingView>
      <VoiceOverlay
        visible={voiceOpen}
        credentials={settings.iflytek}
        onClose={() => setVoiceOpen(false)}
        onFinish={(text) => {
          setVoiceOpen(false)
          setInput((prev) => (prev ? `${prev} ${text}` : text))
        }}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({})
