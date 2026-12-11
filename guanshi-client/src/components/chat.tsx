import React from 'react'
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import {
  CalendarCheck,
  Camera,
  Check,
  Clock,
  Mic,
  Send,
  Sparkles,
  X,
} from 'lucide-react-native'
import {
  cancelSpeech,
  ensureMicPermission,
  isSpeechAvailable,
  isSpeechSupported,
  onSpeechPartial,
  startCloudSpeech,
  startSystemSpeech,
  stopSpeech,
} from '@/src/lib/native'
import { useApp } from '@/src/lib/store'
import type { Duty, Message } from '@/src/lib/types'
import { chatStamp, reminderText } from '@/src/lib/format'
import { usePalette } from '@/src/theme/tokens'
import { Badge, Button } from '@/src/ui'

export function MessageBubble({
  message,
  duty,
  todayDuties,
  highlight,
  onToggleDuty,
  onOpenDuty,
  onSnooze,
  onCompleteAll,
  onOpenToday,
}: {
  message: Message
  duty?: Duty
  todayDuties: Duty[]
  highlight?: boolean
  onToggleDuty: (duty: Duty) => void
  onOpenDuty: (duty: Duty) => void
  onSnooze: (duty: Duty) => void
  onCompleteAll: () => void
  onOpenToday: () => void
}) {
  const p = usePalette()
  if (message.role === 'me') {
    return (
      <View style={{ alignItems: 'flex-end', marginBottom: 12 }}>
        <View
          style={{
            maxWidth: '82%',
            backgroundColor: p.brand,
            paddingHorizontal: 13,
            paddingVertical: 9,
            borderRadius: 16,
            borderBottomRightRadius: 5,
          }}
        >
          <Text style={{ color: p.onBrand, fontSize: 13.5, lineHeight: 20 }}>{message.text}</Text>
        </View>
      </View>
    )
  }

  return (
    <View style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 5, marginLeft: 2 }}>
        <Text style={{ fontSize: 10.5, color: p.muted }}>AI管事</Text>
        <Text style={{ fontSize: 9.5, color: p.muted2 }}>{chatStamp(message.createdAt)}</Text>
      </View>
      <View
        style={{
          alignSelf: 'flex-start',
          maxWidth: '92%',
          backgroundColor: p.surface,
          borderWidth: highlight ? 1.5 : StyleSheet.hairlineWidth,
          borderColor: highlight ? p.brand : p.border,
          borderRadius: 16,
          borderBottomLeftRadius: 5,
          padding: 13,
          ...(highlight ? { shadowColor: p.brand, shadowOpacity: 0.25, shadowRadius: 10, elevation: 4 } : null),
        }}
      >
        {message.kind === 'briefing' ? (
          <BriefingCard
            text={message.text}
            duties={todayDuties}
            onToggleDuty={onToggleDuty}
            onCompleteAll={onCompleteAll}
            onOpenToday={onOpenToday}
          />
        ) : message.kind === 'review' ? (
          <ReviewCard
            text={message.text}
            duties={todayDuties}
            onSnooze={onSnooze}
            onOpenToday={onOpenToday}
          />
        ) : (
          <>
            <Text style={{ fontSize: 13.5, lineHeight: 21, color: p.fg }}>{message.text}</Text>
            {message.kind === 'duty' && duty ? (
              <DutyInline duty={duty} onOpen={onOpenDuty} onToggle={onToggleDuty} onSnooze={onSnooze} />
            ) : null}
          </>
        )}
      </View>
    </View>
  )
}

function DutyInline({
  duty,
  onOpen,
  onToggle,
  onSnooze,
}: {
  duty: Duty
  onOpen: (duty: Duty) => void
  onToggle: (duty: Duty) => void
  onSnooze: (duty: Duty) => void
}) {
  const p = usePalette()
  const done = duty.status === 'done'
  return (
    <View
      style={{
        marginTop: 10,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: p.border,
        paddingTop: 10,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Sparkles size={14} color={p.brand} />
        <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '600', color: p.fg }}>{duty.title}</Text>
        <Badge tone={done ? 'ok' : 'brand'}>{done ? '已完成' : '待办'}</Badge>
      </View>
      <Text style={{ marginTop: 4, fontSize: 10.5, color: p.muted, lineHeight: 16 }}>
        {reminderText(duty.date, duty.timeLabel)} · 来源 {duty.source}
        {'\n'}
        {duty.rule}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        {done ? (
          <Button size="sm" variant="outline" onPress={() => onOpen(duty)}>
            看详情
          </Button>
        ) : (
          <>
            <Button size="sm" onPress={() => onToggle(duty)}>
              已完成
            </Button>
            <Button size="sm" variant="outline" onPress={() => onSnooze(duty)}>
              明天
            </Button>
            <Button size="sm" variant="ghost" onPress={() => onOpen(duty)}>
              详情
            </Button>
          </>
        )}
      </View>
    </View>
  )
}

function BriefingCard({
  text,
  duties,
  onToggleDuty,
  onCompleteAll,
  onOpenToday,
}: {
  text: string
  duties: Duty[]
  onToggleDuty: (duty: Duty) => void
  onCompleteAll: () => void
  onOpenToday: () => void
}) {
  const p = usePalette()
  const open = duties.filter((d) => d.status !== 'done')
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <CalendarCheck size={14} color={p.brand} />
        <Text style={{ fontSize: 12.5, fontWeight: '600', color: p.fg }}>{text.split('\n')[0]}</Text>
      </View>
      <View style={{ marginTop: 8 }}>
        {open.length ? (
          open.map((duty) => (
            <View
              key={duty.id}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}
            >
              <Pressable
                onPress={() => onToggleDuty(duty)}
                style={{
                  width: 18, height: 18, borderRadius: 9,
                  borderWidth: 1.5, borderColor: p.borderStrong,
                  alignItems: 'center', justifyContent: 'center',
                }}
              >
                <Check size={10} color="transparent" />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, color: p.fg }} numberOfLines={1}>{duty.title}</Text>
                <Text style={{ fontSize: 10, color: p.muted, marginTop: 1 }}>{reminderText(duty.date, duty.timeLabel)} · {duty.type}</Text>
              </View>
            </View>
          ))
        ) : (
          <Text style={{ fontSize: 12, color: p.muted, paddingVertical: 6 }}>今天都做完了。</Text>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        <Button size="sm" onPress={onCompleteAll} disabled={!open.length}>
          全部完成
        </Button>
        <Button size="sm" variant="outline" onPress={onOpenToday}>
          看今日清单
        </Button>
      </View>
    </View>
  )
}

function ReviewCard({
  text,
  duties,
  onSnooze,
  onOpenToday,
}: {
  text: string
  duties: Duty[]
  onSnooze: (duty: Duty) => void
  onOpenToday: () => void
}) {
  const p = usePalette()
  const done = duties.filter((d) => d.status === 'done').length
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Clock size={14} color={p.brand} />
        <Text style={{ fontSize: 12.5, fontWeight: '600', color: p.fg }}>
          {text.split('\n')[0] || `今天完成 ${done} / ${duties.length}`}
        </Text>
      </View>
      <View style={{ marginTop: 8 }}>
        {duties.map((duty) => {
          const isDone = duty.status === 'done'
          return (
            <View
              key={duty.id}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 }}
            >
              {isDone ? <Check size={13} color={p.ok} /> : <Clock size={13} color={p.muted2} />}
              <Text
                style={{
                  flex: 1, fontSize: 12,
                  color: isDone ? p.muted2 : p.fg,
                  textDecorationLine: isDone ? 'line-through' : 'none',
                }}
                numberOfLines={1}
              >
                {duty.title}
              </Text>
              {!isDone ? (
                <Pressable onPress={() => onSnooze(duty)} hitSlop={6}>
                  <Text style={{ fontSize: 11, color: p.brand }}>明天</Text>
                </Pressable>
              ) : null}
            </View>
          )
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        <Button size="sm" variant="outline" onPress={onOpenToday}>
          看今日清单
        </Button>
      </View>
    </View>
  )
}

export function TypingBubble() {
  const p = usePalette()
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ fontSize: 10.5, color: p.muted, marginBottom: 5, marginLeft: 2 }}>AI管事</Text>
      <View
        style={{
          alignSelf: 'flex-start',
          backgroundColor: p.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: p.border,
          borderRadius: 16,
          borderBottomLeftRadius: 5,
          paddingHorizontal: 14,
          paddingVertical: 12,
        }}
      >
        <ActivityIndicator size="small" color={p.muted} />
      </View>
    </View>
  )
}

export function QuickChips({ onPick }: { onPick: (text: string) => void }) {
  const p = usePalette()
  const chips = [
    { label: '提醒我明天买花', text: '提醒我明天买一束花' },
    { label: '每周通勤', text: '我每周一都要去杭州上班' },
    { label: '本周回顾', text: '这周我漏了什么' },
  ]
  return (
    <View style={{ flexDirection: 'row', gap: 7, paddingHorizontal: 16, paddingVertical: 8 }}>
      {chips.map((chip) => (
        <Pressable
          key={chip.label}
          onPress={() => onPick(chip.text)}
          style={{
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: p.border,
            backgroundColor: p.surface,
            height: 28,
            borderRadius: 999,
            paddingHorizontal: 11,
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 11, color: p.muted }}>{chip.label}</Text>
        </Pressable>
      ))}
    </View>
  )
}

/* ---------------- 语音浮层 ---------------- */

function speechMessage(code?: string): string {
  switch (code) {
    case 'EPERM':
      return '没有麦克风权限，请到系统设置开启'
    case 'ENETWORK':
      return '语音识别需要网络，请检查连接'
    case 'ETIMEOUT':
      return '语音识别没有响应，请再试一次'
    case 'EAUDIO':
      return '麦克风被占用，请稍后再试'
    case 'ENORESULT':
      return '没有识别到语音，再试一次'
    case 'ESTART':
      return '语音识别启动失败，请再试一次'
    default:
      return '语音识别失败，请重试或手动输入'
  }
}

export function VoiceOverlay({
  visible,
  credentials,
  onClose,
  onFinish,
}: {
  visible: boolean
  credentials: { appId: string; apiKey: string; apiSecret: string }
  onClose: () => void
  onFinish: (text: string) => void
}) {
  const showToast = useApp((s) => s.showToast)
  const insets = useSafeAreaInsets()
  const pulse = React.useRef(new Animated.Value(0)).current
  const [partial, setPartial] = React.useState('')
  const [notice, setNotice] = React.useState('')
  // 麦克风权限被拒时停在浮层上引导授权，不直接收起
  const [micBlocked, setMicBlocked] = React.useState(false)
  // 结束按钮兜底时读取，避免 setTimeout 闭包拿到旧值
  const partialRef = React.useRef('')
  // 授权返回后重新开始录音
  const listenRef = React.useRef<() => void>(() => {})
  const activeRef = React.useRef(false)
  const onCloseRef = React.useRef(onClose)
  const onFinishRef = React.useRef(onFinish)
  const credentialsRef = React.useRef(credentials)
  onCloseRef.current = onClose
  onFinishRef.current = onFinish
  credentialsRef.current = credentials

  React.useEffect(() => {
    if (!visible) return undefined

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true, easing: Easing.out(Easing.quad) }),
        Animated.timing(pulse, { toValue: 0, duration: 700, useNativeDriver: true, easing: Easing.in(Easing.quad) }),
      ]),
    )
    loop.start()

    let active = true
    activeRef.current = true
    let off: (() => void) | null = null
    setPartial('')
    setNotice('')
    setMicBlocked(false)
    partialRef.current = ''

    const closeSoon = (message: string) => {
      setNotice(message)
      setTimeout(() => {
        if (active) onCloseRef.current()
      }, 1500)
    }

    void (async () => {
      if (!isSpeechSupported()) {
        if (!active) return
        showToast('当前版本不支持语音识别，请手动输入')
        closeSoon('设备不支持语音识别')
        return
      }

      const listen = async () => {
        // 先拿麦克风权限，再判断用云端还是系统识别
        const granted = await ensureMicPermission()
        if (!active) return
        if (!granted) {
          // 停在浮层上给出引导：点按钮去系统设置，授权返回后自动继续
          setMicBlocked(true)
          setNotice('在系统设置中允许麦克风后返回，会自动继续')
          return
        }
        setMicBlocked(false)
        setNotice('')
        // 配置了讯飞凭证优先云端识别，否则退回系统识别
        const cloud = credentialsRef.current
        const hasCloud = Boolean(cloud.appId && cloud.apiKey && cloud.apiSecret)
        if (!hasCloud && !(await isSpeechAvailable())) {
          if (!active) return
          showToast('系统语音识别不可用，请先配置讯飞凭证')
          closeSoon('请先配置云端语音识别')
          return
        }
        off = onSpeechPartial((payload) => {
          if (!active || payload.error) return
          if (payload.text) {
            partialRef.current = payload.text
            setPartial(payload.text)
          }
        })
        try {
          const text = hasCloud
            ? await startCloudSpeech(cloud)
            : await startSystemSpeech()
          if (!active) return
          if (!text) {
            setNotice('没有识别到语音，再试一次')
            setTimeout(() => {
              if (active) onCloseRef.current()
            }, 2000)
            return
          }
          onFinishRef.current(text)
        } catch (error) {
          if (!active) return
          const failure = error as { code?: string; message?: string }
          setNotice(speechMessage(failure.code) || failure.message || '语音识别失败')
          // 识别失败后自动收起，避免停在无反馈的画面
          setTimeout(() => {
            if (active) onCloseRef.current()
          }, 2000)
        }
      }

      listenRef.current = () => {
        void listen()
      }
      await listen()
    })()

    return () => {
      active = false
      activeRef.current = false
      loop.stop()
      off?.()
      cancelSpeech()
    }
  }, [pulse, showToast, visible])

  // 用户去系统设置授权后返回应用，自动重新开始录音
  React.useEffect(() => {
    if (!visible || !micBlocked) return undefined
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      void ensureMicPermission().then((ok) => {
        if (!ok || !activeRef.current) return
        setMicBlocked(false)
        setNotice('')
        listenRef.current()
      })
    })
    return () => sub.remove()
  }, [micBlocked, visible])

  function finishByUser() {
    stopSpeech()
    // 结束语上送后给云端一点收尾时间；仍无结果就用已转写内容兜底，保证点了一定有反馈
    setTimeout(() => {
      if (!activeRef.current) return
      const text = partialRef.current.trim()
      cancelSpeech()
      if (text) {
        onFinishRef.current(text)
      } else {
        showToast('没有听到内容，请再试一次')
        onCloseRef.current()
      }
    }, 1500)
  }

  if (!visible) return null

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] })
  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.08] })

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {
      cancelSpeech()
      onCloseRef.current()
    }}>
      <StatusBar style="light" />
      <View style={voiceStyles.root}>
        <View style={voiceStyles.glow} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="取消语音"
          onPress={() => {
            cancelSpeech()
            onCloseRef.current()
          }}
          style={[voiceStyles.cancel, { top: insets.top + 12 }]}
        >
          <X size={18} color="rgba(255,255,255,0.7)" />
        </Pressable>

        <View style={voiceStyles.center}>
          <View style={voiceStyles.orbWrap}>
            <Animated.View style={[voiceStyles.orbRing, { transform: [{ scale }], opacity }]} />
            <View style={voiceStyles.orb}>
              <Mic size={30} color="#c9522a" strokeWidth={1.8} />
            </View>
          </View>
          <Text style={voiceStyles.title}>
            {micBlocked ? '需要麦克风权限' : partial ? '已听到' : '正在聆听…'}
          </Text>
          {partial ? (
            <Text style={voiceStyles.partial} numberOfLines={3}>
              {partial}
            </Text>
          ) : micBlocked ? null : (
            <Text style={voiceStyles.hint}>说一句，比如「提醒我明天买花」</Text>
          )}
          {notice ? <Text style={voiceStyles.notice}>{notice}</Text> : null}
          {micBlocked ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void Linking.openSettings()}
              style={({ pressed }) => [voiceStyles.permBtn, pressed && { opacity: 0.8 }]}
            >
              <Text style={voiceStyles.permBtnText}>去系统设置开启</Text>
            </Pressable>
          ) : null}
          {micBlocked ? null : (
            <View style={voiceStyles.wave}>
              {[14, 26, 38, 22, 44, 30, 18].map((height, index) => (
                <View key={index} style={[voiceStyles.waveBar, { height }]} />
              ))}
            </View>
          )}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={finishByUser}
          style={({ pressed }) => [voiceStyles.footer, { bottom: insets.bottom + 30 }, pressed && { opacity: 0.7 }]}
        >
          <Text style={voiceStyles.footerText}>点击结束 · 转写后可编辑</Text>
        </Pressable>
      </View>
    </Modal>
  )
}

const voiceStyles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: 'rgba(16,15,12,0.96)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glow: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(201,82,42,0.14)',
  },
  cancel: {
    position: 'absolute',
    right: 22,
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { alignItems: 'center' },
  orbWrap: { width: 150, height: 150, alignItems: 'center', justifyContent: 'center' },
  orbRing: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(201,82,42,0.32)',
  },
  orb: {
    width: 94,
    height: 94,
    borderRadius: 47,
    backgroundColor: '#2a1b15',
    borderWidth: 1,
    borderColor: 'rgba(201,82,42,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { marginTop: 18, fontSize: 20, color: '#f6f1e4', fontWeight: '600' },
  hint: { marginTop: 8, fontSize: 12, color: 'rgba(255,255,255,0.45)' },
  partial: {
    marginTop: 10,
    marginHorizontal: 35,
    fontSize: 15,
    lineHeight: 23,
    textAlign: 'center',
    color: '#f6f1e4',
  },
  notice: { marginTop: 10, fontSize: 11.5, color: '#f0b44c', textAlign: 'center' },
  permBtn: {
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#c9522a',
  },
  permBtnText: { fontSize: 12.5, fontWeight: '600', color: '#fffcf8' },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 22, height: 46 },
  waveBar: { width: 4, borderRadius: 2, backgroundColor: 'rgba(201,82,42,0.65)' },
  footer: {
    position: 'absolute',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  footerText: { fontSize: 11, letterSpacing: 0.4, color: 'rgba(255,255,255,0.55)' },
})

export function Composer({
  value,
  onChangeText,
  onSend,
  onMic,
  onCamera,
  sending,
}: {
  value: string
  onChangeText: (text: string) => void
  onSend: () => void
  onMic: () => void
  onCamera: () => void
  sending: boolean
}) {
  const p = usePalette()
  const disabled = sending || !value.trim()
  return (
    <View
      style={{
        paddingHorizontal: 18,
        paddingTop: 10,
        paddingBottom: 10,
        backgroundColor: p.bg,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: p.border,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 7,
          backgroundColor: p.surface,
          borderWidth: 1,
          borderColor: p.border,
          borderRadius: 18,
          paddingLeft: 8,
          paddingRight: 7,
          paddingVertical: 7,
        }}
      >
        <Pressable
          onPress={onMic}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="语音输入"
          style={({ pressed }) => ({
            width: 30,
            height: 30,
            borderRadius: 15,
            backgroundColor: p.brandSoft,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <Mic size={15} color={p.brand} strokeWidth={2} />
        </Pressable>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder="说一句，比如「提醒我明天买花」"
          placeholderTextColor={p.muted2}
          style={{
            flex: 1,
            fontSize: 13,
            color: p.fg,
            paddingVertical: 4,
            maxHeight: 76,
          }}
          onSubmitEditing={onSend}
          returnKeyType="send"
          blurOnSubmit={false}
        />
        <Pressable
          onPress={onCamera}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="发截图"
          style={({ pressed }) => ({
            width: 28,
            height: 30,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <Camera size={17} color={p.muted} />
        </Pressable>
        <Pressable
          onPress={onSend}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="发送"
          style={({ pressed }) => ({
            width: 34,
            height: 34,
            borderRadius: 17,
            backgroundColor: p.brand,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: disabled ? 0.45 : pressed ? 0.65 : 1,
          })}
        >
          <Send size={14} color={p.onBrand} strokeWidth={2.2} />
        </Pressable>
      </View>
    </View>
  )
}
