import React from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ChevronLeft, Clock, Pencil, Trash2 } from 'lucide-react-native'
import { addDaysISO, dateLabel, todayISO } from '@/src/lib/format'
import { useApp } from '@/src/lib/store'
import { usePalette } from '@/src/theme/tokens'
import { Badge, Button, Card, Chip, Empty, FormInput, Screen, Sheet } from '@/src/ui'

const TIME_PRESETS = ['09:00', '12:00', '18:00', '20:00']

function parseReminder(timeLabel: string): string {
  const hm = timeLabel.match(/(\d{1,2})[:：](\d{2})/)
  if (hm) return `${hm[1].padStart(2, '0')}:${hm[2]}`
  return timeLabel.includes('晚') ? '20:00' : '09:00'
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

function reminderLabel(date: string, time: string): string {
  if (date === todayISO()) return `今天 ${time}`
  if (date === addDaysISO(1)) return `明天 ${time}`
  if (date === addDaysISO(2)) return `后天 ${time}`
  return `${dateLabel(date)} ${time}`
}

export default function DutyDetailScreen() {
  const p = usePalette()
  const { id } = useLocalSearchParams<{ id: string }>()
  const duties = useApp((s) => s.duties)
  const toggleDuty = useApp((s) => s.toggleDuty)
  const snoozeDuty = useApp((s) => s.snoozeDuty)
  const dropDuty = useApp((s) => s.dropDuty)
  const purgeDuty = useApp((s) => s.purgeDuty)
  const updateDuty = useApp((s) => s.updateDuty)
  const showToast = useApp((s) => s.showToast)
  const confirm = useApp((s) => s.confirm)
  const duty = duties.find((d) => d.id === id)

  const [editOpen, setEditOpen] = React.useState(false)
  const [editTitle, setEditTitle] = React.useState('')
  const [editDate, setEditDate] = React.useState('')
  const [editTime, setEditTime] = React.useState('09:00')

  if (!duty) {
    return (
      <Screen>
        <DetailHeader title="待办详情" />
        <Empty title="这条待办不在了" desc="可能已经被删除或合并。" />
      </Screen>
    )
  }

  const done = duty.status === 'done'

  const openEdit = () => {
    setEditTitle(duty.title)
    setEditDate(duty.date)
    setEditTime(parseReminder(duty.timeLabel))
    setEditOpen(true)
  }

  const saveEdit = async () => {
    const title = editTitle.trim()
    if (!title) {
      showToast('先写一句要做什么')
      return
    }
    if (!validDate(editDate)) {
      showToast('日期格式用 YYYY-MM-DD')
      return
    }
    if (editDate < todayISO()) {
      showToast('提醒日期不能早于今天')
      return
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(editTime)) {
      showToast('时间格式用 HH:mm')
      return
    }
    await updateDuty(duty.id, {
      title,
      date: editDate,
      timeLabel: reminderLabel(editDate, editTime),
      sort: Number(editTime.replace(':', '')),
    })
    setEditOpen(false)
  }

  const onDrop = async () => {
    const ok = await confirm({
      title: '不再提醒',
      message: '这条待办会从清单里移除，历史记录仍可恢复。',
      confirmText: '不再提醒',
      tone: 'danger',
    })
    if (!ok) return
    await dropDuty(duty.id)
    router.back()
  }

  const onPurge = async () => {
    const ok = await confirm({
      title: '彻底删除',
      message: '删除后无法恢复，这条待办和它未触发的提醒都会被清除。',
      confirmText: '删除',
      tone: 'danger',
    })
    if (!ok) return
    await purgeDuty(duty.id)
    router.back()
  }

  return (
    <Screen>
      <DetailHeader
        title="待办详情"
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable onPress={openEdit} hitSlop={8} style={{ padding: 6 }}>
              <Pencil size={17} color={p.fg} />
            </Pressable>
            <Pressable onPress={onPurge} hitSlop={8} style={{ padding: 6 }}>
              <Trash2 size={18} color={p.danger} />
            </Pressable>
          </View>
        }
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <Card style={{ padding: 16 }}>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <Badge tone="brand">{duty.type}</Badge>
            <Badge>{duty.source}</Badge>
            {duty.status === 'pending' ? <Badge tone="warn">待确认</Badge> : null}
            {done ? <Badge tone="ok">已完成</Badge> : null}
          </View>
          <Text
            style={{
              marginTop: 12, fontSize: 20, fontWeight: '600', lineHeight: 28, color: p.fg,
              textDecorationLine: done ? 'line-through' : 'none',
            }}
          >
            {duty.title}
          </Text>
          <Pressable
            onPress={openEdit}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8,
              opacity: pressed ? 0.65 : 1,
            })}
          >
            <Clock size={13} color={p.brand} />
            <Text style={{ fontSize: 12, color: p.muted }}>
              {duty.timeLabel} · {duty.date}
            </Text>
            <View style={{ flex: 1 }} />
            <View
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 3,
                paddingHorizontal: 8, paddingVertical: 3,
                borderRadius: 999, backgroundColor: p.brandSoft,
              }}
            >
              <Pencil size={10} color={p.brand} />
              <Text style={{ fontSize: 10, fontWeight: '600', color: p.brand }}>修改</Text>
            </View>
          </Pressable>
        </Card>

        <SectionLabel>为什么会有这条</SectionLabel>
        <Card>
          <InfoLine label="来源" value={duty.origin} />
          {duty.quote ? <InfoLine label="原话" value={duty.quote} /> : null}
          <InfoLine label="提醒规则" value={duty.rule} last />
        </Card>

        <SectionLabel>处理记录</SectionLabel>
        <Card>
          {duty.history.length ? (
            duty.history.map((item, index) => (
              <View
                key={`${item.t}-${index}`}
                style={{
                  flexDirection: 'row', gap: 10, paddingVertical: 7,
                  borderBottomWidth: index === duty.history.length - 1 ? 0 : StyleSheet.hairlineWidth,
                  borderBottomColor: p.border,
                }}
              >
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: p.brand, marginTop: 6 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, color: p.fg }}>{item.s}</Text>
                  <Text style={{ marginTop: 2, fontSize: 10.5, color: p.muted }}>{item.t}</Text>
                </View>
              </View>
            ))
          ) : (
            <Text style={{ fontSize: 12, color: p.muted }}>还没有处理记录。</Text>
          )}
        </Card>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 20 }}>
          <Button style={{ flex: 1 }} onPress={() => void toggleDuty(duty.id)}>
            {done ? '恢复待办' : '标记完成'}
          </Button>
          {!done ? (
            <Button variant="outline" style={{ flex: 1 }} onPress={() => void snoozeDuty(duty.id)}>
              明天再说
            </Button>
          ) : null}
        </View>
        <Button variant="ghost" style={{ marginTop: 10 }} onPress={onDrop}>
          不再提醒
        </Button>
      </ScrollView>

      <Sheet visible={editOpen} onClose={() => setEditOpen(false)} title="编辑待办">
        <FieldLabel>要做什么</FieldLabel>
        <FormInput
          value={editTitle}
          onChangeText={setEditTitle}
          placeholder="比如「给妈妈买个护肩」"
          autoCapitalize="sentences"
        />

        <FieldLabel>提醒日期</FieldLabel>
        <View style={{ flexDirection: 'row', gap: 7, flexWrap: 'wrap', marginBottom: 8 }}>
          {[
            { label: '今天', value: todayISO() },
            { label: '明天', value: addDaysISO(1) },
            { label: '后天', value: addDaysISO(2) },
          ].map((option) => (
            <Chip
              key={option.label}
              label={option.label}
              active={editDate === option.value}
              onPress={() => setEditDate(option.value)}
            />
          ))}
        </View>
        <FormInput
          value={editDate}
          onChangeText={setEditDate}
          placeholder="YYYY-MM-DD"
          keyboardType="numbers-and-punctuation"
        />

        <FieldLabel>提醒时间</FieldLabel>
        <View style={{ flexDirection: 'row', gap: 7, flexWrap: 'wrap', marginBottom: 8 }}>
          {TIME_PRESETS.map((preset) => (
            <Chip
              key={preset}
              label={preset}
              active={editTime === preset}
              onPress={() => setEditTime(preset)}
            />
          ))}
        </View>
        <FormInput
          value={editTime}
          onChangeText={setEditTime}
          placeholder="HH:mm"
          keyboardType="numbers-and-punctuation"
        />

        <Button style={{ marginTop: 18 }} onPress={() => void saveEdit()}>
          保存
        </Button>
      </Sheet>
    </Screen>
  )
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  const p = usePalette()
  return (
    <Text style={{ marginTop: 16, marginBottom: 8, fontSize: 11, fontWeight: '600', color: p.muted2 }}>
      {children}
    </Text>
  )
}

function DetailHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  const p = usePalette()
  const insets = useSafeAreaInsets()
  return (
    <View
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 8,
        paddingHorizontal: 12, paddingTop: insets.top + 6, paddingBottom: 10,
      }}
    >
      <Pressable onPress={() => router.back()} hitSlop={8} style={{ padding: 6 }}>
        <ChevronLeft size={20} color={p.fg} />
      </Pressable>
      <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: p.fg }}>{title}</Text>
      {right}
    </View>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  const p = usePalette()
  return (
    <Text style={{ marginTop: 18, marginBottom: 8, marginLeft: 2, fontSize: 11, fontWeight: '600', color: p.muted2 }}>
      {children}
    </Text>
  )
}

function InfoLine({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const p = usePalette()
  return (
    <View
      style={{
        paddingVertical: 8,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: p.border,
      }}
    >
      <Text style={{ fontSize: 10.5, color: p.muted }}>{label}</Text>
      <Text style={{ marginTop: 3, fontSize: 12, lineHeight: 18, color: p.fg }}>{value}</Text>
    </View>
  )
}
