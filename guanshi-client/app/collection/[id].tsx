import React from 'react'
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ChevronLeft, ExternalLink, Trash2 } from 'lucide-react-native'
import { shortDate } from '@/src/lib/format'
import { openAppByPackage, writeClipboardText } from '@/src/lib/native'
import { useApp } from '@/src/lib/store'
import { usePalette } from '@/src/theme/tokens'
import { Badge, Button, Card, Empty, Screen } from '@/src/ui'

/** 剪贴板收藏：复制原内容后打开对应 App，让 App 自己识别剪贴板里的链接 */
const APP_TARGETS: Record<string, { package: string; scheme: string; name: string }> = {
  小红书: { package: 'com.xingin.xhs', scheme: 'xhsdiscover://', name: '小红书' },
  抖音: { package: 'com.ss.android.ugc.aweme', scheme: 'snssdk1128://', name: '抖音' },
  微信: { package: 'com.tencent.mm', scheme: 'weixin://', name: '微信' },
}

interface XhsNote {
  id: string
  token: string
}

/** 从笔记链接里取 24 位 noteId 和 xsec_token；分享短链要先跟一次跳转才有 */
function parseXhsNote(value: string): XhsNote | null {
  if (!value) return null
  const flat = value.replace(/\\\//g, '/')
  const id = flat.match(/(?:explore|discovery\/item|item)\/([0-9a-zA-Z]{24})/)?.[1]
  if (!id) return null
  const token = flat.match(/[?&]xsec_token=([^&#"'\\\s]+)/)?.[1] || ''
  return { id, token }
}

async function resolveXhsNote(url: string): Promise<XhsNote | null> {
  const direct = parseXhsNote(url)
  if (direct) return direct
  if (!url) return null
  const target = /^https?:\/\//i.test(url) ? url : `https://${url}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    // xhslink 短链 302 到 www.xiaohongshu.com/explore/<noteId>?xsec_token=…
    const response = await fetch(target, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36' },
    })
    return parseXhsNote(response.url || '') || parseXhsNote(await response.text())
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export default function CollectionDetailScreen() {
  const p = usePalette()
  const { id } = useLocalSearchParams<{ id: string }>()
  const collections = useApp((s) => s.collections)
  const reviewCollection = useApp((s) => s.reviewCollection)
  const removeCollection = useApp((s) => s.removeCollection)
  const addDuty = useApp((s) => s.addDuty)
  const showToast = useApp((s) => s.showToast)
  const confirm = useApp((s) => s.confirm)
  const item = collections.find((c) => c.id === id)

  if (!item) {
    return (
      <Screen>
        <DetailHeader title="收藏详情" />
        <Empty title="这条收藏不在了" desc="可能已经被删除。" />
      </Screen>
    )
  }

  const openUrl = () => {
    if (!item.url) return
    const url = item.url.startsWith('http') ? item.url : `https://${item.url}`
    void Linking.openURL(url).catch(() => showToast('打不开这个链接'))
  }

  const openInBrowser = (url: string): Promise<boolean> => {
    if (!url) return Promise.resolve(false)
    const target = url.startsWith('http') ? url : `https://${url}`
    return Linking.openURL(target).then(() => true).catch(() => false)
  }

  // 复制原文后按包名拉起 App；没装就退回浏览器看网页版
  const copyAndLaunch = async () => {
    const target = APP_TARGETS[item.source]
    if (!target) {
      openUrl()
      return
    }
    const copied = item.clip ? await writeClipboardText(item.clip) : false
    let opened = await openAppByPackage(target.package)
    if (!opened) {
      opened = await Linking.openURL(target.scheme).then(() => true).catch(() => false)
    }
    if (!opened) {
      if (await openInBrowser(item.url)) return
      showToast(copied ? `已复制原文，但没安装${target.name}` : `没安装${target.name}`)
      return
    }
    showToast(copied ? `已复制原文，去${target.name}粘贴打开` : `已打开${target.name}`)
  }

  const openOriginal = async () => {
    // 微信文章不认口令，微信 App 也定位不到具体文章，直接用系统浏览器看全文
    if (item.source === '微信') {
      if (await openInBrowser(item.url)) return
      showToast('打不开这个链接')
      return
    }
    // 小红书：短链还原成 noteId，用 xhsdiscover 直达具体笔记
    if (item.source === '小红书') {
      const note = await resolveXhsNote(item.url || item.clip || '')
      if (note) {
        const query = note.token
          ? `?xsec_token=${encodeURIComponent(note.token)}&xsec_source=pc_share`
          : ''
        const opened = await Linking.openURL(`xhsdiscover://item/${note.id}${query}`)
          .then(() => true)
          .catch(() => false)
        if (opened) return
      }
    }
    // 抖音等其他来源：复制原文再拉起 App，让它自己识别
    await copyAndLaunch()
  }

  const toDuty = async () => {
    const duty = await addDuty({
      title: item.title.slice(0, 40),
      type: '收藏',
      source: '收藏',
      date: new Date().toISOString().slice(0, 10),
      timeLabel: '今天',
      origin: `收藏 · ${item.source}`,
      quote: item.excerpt,
      rule: '从收藏转为待办，今天提醒一次',
    })
    if (duty) {
      await reviewCollection(item.id)
      showToast('已转成待办')
      router.push(`/duty/${duty.id}`)
    }
  }

  const onDelete = async () => {
    const ok = await confirm({
      title: '删除收藏',
      message: '删除后不可恢复。',
      confirmText: '删除',
      tone: 'danger',
    })
    if (!ok) return
    await removeCollection(item.id)
    router.back()
  }

  return (
    <Screen>
      <DetailHeader
        title="收藏详情"
        right={
          <Pressable onPress={onDelete} hitSlop={8} style={{ padding: 6 }}>
            <Trash2 size={18} color={p.danger} />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <Card style={{ padding: 16 }}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Badge tone="brand">{item.source}</Badge>
            <Badge>{item.meta}</Badge>
            <Badge tone={item.status === 'inbox' ? 'brand' : 'plain'}>
              {item.status === 'inbox' ? '待回顾' : '已回顾'}
            </Badge>
          </View>
          <Text style={{ marginTop: 12, fontSize: 19, fontWeight: '600', lineHeight: 27, color: p.fg }}>
            {item.title}
          </Text>
          <Text style={{ marginTop: 8, fontSize: 10.5, color: p.muted }}>
            {shortDate(item.createdAt)}
            {item.url ? ` · ${item.url}` : ''}
          </Text>
          {item.type === 'image' && item.imagePath ? (
            <Image
              source={{ uri: item.imagePath.startsWith('file://') ? item.imagePath : `file://${item.imagePath}` }}
              style={{ marginTop: 12, width: '100%', height: 180, borderRadius: 12, backgroundColor: p.surface2 }}
              resizeMode="cover"
            />
          ) : null}
          <Text style={{ marginTop: 14, fontSize: 13, lineHeight: 22, color: p.fg }} selectable>
            {item.excerpt || '（没有更多内容）'}
          </Text>
          {item.note ? (
            <View style={{ marginTop: 12, padding: 10, borderRadius: 10, backgroundColor: p.surface2 }}>
              <Text style={{ fontSize: 10.5, color: p.muted }}>备注</Text>
              <Text style={{ marginTop: 3, fontSize: 12, color: p.fg }}>{item.note}</Text>
            </View>
          ) : null}
        </Card>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 18 }}>
          {item.url ? (
            <Button variant="outline" style={{ flex: 1 }} onPress={() => void openOriginal()}>
              <ExternalLink size={14} color={p.fg} />
              打开原链接
            </Button>
          ) : null}
          {item.status === 'inbox' ? (
            <Button style={{ flex: 1 }} onPress={() => void reviewCollection(item.id).then(() => showToast('已标记回顾'))}>
              标记已回顾
            </Button>
          ) : null}
        </View>
        <Button variant="outline" style={{ marginTop: 10 }} onPress={() => void toDuty()}>
          转成待办
        </Button>
      </ScrollView>
    </Screen>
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
