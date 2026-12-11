# 管事 GuanShi · 项目级 AI 协作铁律

> 本文件是本仓库的最高优先级规则。AI 打开本项目时**必须先读本文件**，再读 `docs/product-plan.md` / `docs/technical-design.md`。
> 这里是端云通用的铁律与速查；具体实现以代码为准，发现本文件与代码不一致时以代码为准，并回头修正本文件。

---

## 0. 开工前必读

1. **先读本文件**，涉及产品动线的改动再读 `docs/product-plan.md`，涉及端云契约的改动再读 `docs/technical-design.md`。
2. **明确改动落在哪一端**：这是「Android 客户端 + 云端服务」两端架构，任何触及待办数据、时间语义、推送文案的改动都要同时评估另一端。
3. **方案先对齐再动手**：
   - 架构 / 协议 / 新数据表 / 跨端数据流的改动 → 先给方案与验收标准，确认后执行。
   - 单点功能 / 修 bug / 文案与样式微调 → 可直接做，但先说清楚改哪些文件。
   - 禁止没对齐方案就大范围重构。
4. **先搜再写**：新增组件、工具函数、日期处理前，先搜 `src/ui/index.tsx`、`src/lib/format.ts` 是否已有可复用实现，遵循「统一封装、避免散落」。

---

## 1. 项目架构

| 目录 | 端 | 技术栈 | 职责 |
|---|---|---|---|
| `guanshi-client/` | Android 客户端 | Expo SDK 58 prebuild + React Native 0.88 + TypeScript + expo-router + zustand + Kotlin 原生模块 | 采集（短信/通知/语音/截图/分享）、待办展示与操作、助手对话、收藏、设置、本地兜底 |
| `guanshi-server/` | 云端服务 | Node 20+ / Express 4 / better-sqlite3(WAL) / tsx / lunar-javascript | Agent 推理、Duty 存储、定时调度、晨报/复盘、厂商推送、节日日历、记忆 |
| `docs/` | 方案 | Markdown + HTML 流程图 | 产品方案、技术设计、鉴权/推送/记忆流程图 |
| `demo/guanshi/` | 交互原型 | 纯静态 HTML/CSS/JS | 早期交互原型，可双击打开；方案变更需同步 |
| `assets/app-icon/` | 图标源文件 | Python 生成脚本 | 应用图标、启动器/自适应/通知栏各尺寸 |

- **云端是唯一真相源**：待办、消息、收藏、记忆都存在服务端 SQLite，客户端只做缓存与离线兜底。
- **云端单进程**：PM2 fork × 1（`ecosystem.config.js`），禁止 cluster —— SQLite 单写者。
- 服务端默认端口 `7777`（`~/.guanshi-app/config.json` 可改），时区固定 `Asia/Shanghai`，调度器每 30s 一轮。
- 客户端默认 API 地址 `http://10.0.2.2:7777/api`（模拟器）/ `http://<电脑局域网IP>:7777/api`（真机，在「我的 → 云端模型 → 服务端地址」填）。

---

## 2. 视觉与品牌铁律

- **主题色**：朱砂色 `#c9522a`（浅色）/ `#f18d5f`（暗色），全部通过 `src/theme/tokens.ts` 的 `usePalette()` 取色，**禁止在页面里写死品牌色**。
- **禁止写死颜色**：文案、边框、背景一律用 `p.fg` / `p.muted` / `p.surface` / `p.border` 等 token；`Text` 必须显式写 `color`，lucide 图标必须传 `color`，否则暗色模式不可读。
- **主题系统**：浅色 / 暗色 / 跟随系统，持久化在 `settings.theme`，新增 UI 必须两种主题都验证。
- **底部 Tab 选中态**：只改变图标与文字颜色，**不加背景高亮、不加胶囊底**。
- **应用图标**：白卡 + 朱砂对勾的简洁设计；源文件放 `assets/app-icon/`，由 `generate.py` 生成启动器 / 圆形 / 自适应 / 通知栏剪影全套尺寸，禁止手工维护多套图标。
- **冷启动页**：底色 `p.bg` + 以应用图标为圆心的朱砂径向暖光 + 圆角应用图标 + 「AI管事」+ slogan「你的事，我来管」+ 底部「CLOUD AGENT · 云端常驻」。渐变必须**贴在图标背后**，不要固定贴屏幕顶部；原生 Splash 尽早隐藏。
- **UI 必须对齐 demo**：新增/修改样式先看 `demo/guanshi/`，禁止凭感觉配色。

---

## 3. 组件与交互规范

- **UI 组件统一在 `guanshi-client/src/ui/index.tsx`**：`Screen / PageHeader / BrandMark / IconButton / Card / Badge / Button / SectionHead / Chip / ChipRow / Seg / Toggle / Row / ListCard / Empty / Sheet / FormInput / Muted / ConfirmDialog / ToastView`。新增同类需求必须复用或扩展这里，禁止在页面里重复实现按钮、弹层、输入框。
- **业务组件**在 `src/components/`：`DutyRow/DutyList`、`SourceAvatar`、`chat.tsx`（消息气泡、待办内联卡、晨报卡、语音浮层）。
- **弹层**：统一用 `Sheet`（带遮罩）；确认框用 `confirm()`（`ConfirmDialog` 全局挂载）；轻提示用 `showToast()`。禁止用原生 `Alert` 做业务确认。
- **空状态**：统一用 `Empty`，文案简短、给出下一步动作。
- **列表**：待办列表统一走 `DutyList`，行内展示规则不要各页面各写一套。
- **可点击元素**：保证 `hitSlop` / 最小 44pt 触达；禁用态用 `disabled` + `opacity`，不要只改颜色。
- **五个主 Tab 固定**：今日 / 全部 / 助手 / 收藏 / 我的；新增页面走 Stack（`app/duty/[id]`、`app/collection/[id]`、`app/settings/[page]`），不要塞第 6 个 Tab。

---

## 4. 日期与时间语义（最容易出错的地方）

- **`duty.date`（YYYY-MM-DD）是唯一真相**；`duty.timeLabel` 只是展示文案，**不得当作时间来源**。
- `timeLabel` 里可能残留「明天 / 后天 / 周五」等相对词，**展示时必须用 `reminderText(duty.date, duty.timeLabel)`（`src/lib/format.ts`）按当天重算**，禁止直接渲染 `duty.timeLabel`。
- 相对日期统一走 `relativeDateLabel()`：今天 / 明天 / 后天 / 昨天 / 前天，3–7 天内显示周几，更远显示「M 月 D 日」。
- 新建/修改待办时：`sort` 用 `HHmm` 数字（如 `1830`），`date` 用本地时区的 ISO 日期；`todayISO()` / `addDaysISO()` 不要手写日期拼接。
- 服务端 `reminders.ts` 也从 `timeLabel` 里提取 HH:mm 排程；改时间字段格式时两端一起改。

---

## 5. 端云共享契约（改动必须两端同步评估）

### 5.1 身份与鉴权
- 首启生成 `deviceId`（AsyncStorage）→ `POST /api/auth/login` → `token = user.id`（SecureStore）→ 请求头 `Authorization: Bearer <token>`。没有账号密码，卸载重装即换身份。
- 401 时客户端自动重新 login 并重试一次，不要吞掉这个逻辑。

### 5.2 加密与隐私
- 敏感字段（模型 Key、讯飞 Key）**只在手机端填写并加密上送**，服务端只做内存解密、不落库；仓库里禁止出现任何真实 Key，不使用 `.env`。
- 传输加密：客户端 Kotlin 侧 RSA-OAEP(SHA-256) + 服务端 `oaepHash: 'sha256'`，两边必须对齐。
- 截图只上传 OCR 文本；图片、音频不落云端。

### 5.3 消息与推送同源
- 先写 `messages`，再写 `outbox`（带 `messageId`）；调度器每 30s 扫 outbox → 华为 Push Kit 下发。
- **点通知按 `messageId` 回到 `/chat` 并高亮同一条**，推送文案与助手消息必须一致。
- 免打扰只跳过投递，消息仍留在助手。
- 未送达的 outbox 保持 `pending`，**禁止提前标记已发送**（否则用户回前台收不到积压消息）。
- 新增推送类型时，客户端 `Notifications.setNotificationHandler` 与 `REMINDER_CHANNEL` 要一起评估。

### 5.4 离线兜底
- 客户端所有写操作都要有本地兜底（`store.ts` 的 catch 分支 + toast「已保存在本机 / 离线状态」）；离线对话兜底在 `localChatFallback()`。
- 服务端 agent 的自然语言时间解析与客户端兜底解析是两套实现，**改任一处都要检查另一处**。

### 5.5 收藏来源
- 剪贴板识别 `mp.weixin.qq.com` / `v.douyin.com` / `xhslink.cn|com`，标题从句式里解析。
- 「打开原链接」按来源分流：微信走系统浏览器、小红书拼 `xhsdiscover://item/<noteId>`、其余把原始分享文本写回剪贴板再拉起 App。

---

## 6. 客户端专属规则

- **原生工程是生成物**：`guanshi-client/android/` 与 `ios/` 被 gitignore；原生代码写在 `native/android/*.kt`，权限/Manifest/intent-filter/依赖注入全部写在 `plugins/withGuanshiNative.js`。**禁止手改 `android/` 下的文件**，改完必须 `expo prebuild` 才能生效。
- 原生模块清单：`GuanshiOcrModule`（ML Kit 中文 OCR）、`GuanshiAsrModule`（讯飞/系统语音）、`GuanshiShareModule`（ACTION_SEND）、`GuanshiSmsModule`、`GuanshiNotificationListener`、`GuanshiNotifyModule`、`GuanshiCryptoModule`、`GuanshiPushModule`（华为）、`GuanshiBootReceiver`、`GuanshiCollectWorker`；JS 侧统一从 `src/lib/native.ts` 调用，不要在页面里直接 `NativeModules`。
- **`native/agconnect-services.json` 含 AGC 秘钥，严禁入库**；缺文件时华为推送会静默失效。
- 状态全部在 `src/lib/store.ts`（zustand）：设置、缓存、离线兜底、Toast、Confirm 都在这里，页面不要自己造全局状态。
- 路由：expo-router 文件即路由；`app/_layout.tsx` 负责启动页、通知点击、深链、剪贴板识别与主题同步。
- 状态栏 / 导航栏颜色要跟随主题主动同步（`expo-system-ui` + `expo-navigation-bar`）。
- 版本号在 `app.json` 的 `expo.version`（页面底部展示），打包前与 `versionCode` 一起递增。

---

## 7. 云端专属规则

- 配置与数据都在 `~/.guanshi-app/`：`config.json`、`data/guanshi.db`、`keys/`（RSA）。仓库里不放配置与密钥。
- 数据表：`users / duties / events / timers / messages / outbox / memories / sessions / family / push_tokens / routines / collections`；改表必须同步 `repos.ts`、`types.ts`、`routes.ts` 与客户端 `src/lib/types.ts`。
- 调度与业务入口在 `services.ts`（每 30s tick），Agent 在 `agent.ts`（OpenAI 兼容 function calling，无 Key 时规则兜底），推送在 `huawei.ts`，节日在 `holidays.ts`。
- 华为推送：`AndroidManifest` 必须声明 `<queries>` 包可见性，否则 `getLaunchIntentForPackage` 返回 null；默认消息是资讯营销类（每日 2 条、静默），需要申请「工作事项提醒」自分类权益才有响铃与额度。
- 部署：`npm run build` 后 `pm2 start ecosystem.config.js`；接入新 RPC/接口时在 `routes.ts` 注册并同步 README 的接口表。

---

## 8. 开发与验证流程（用户强制要求）

1. **自己起服务，不等用户**：
   ```bash
   cd guanshi-server && npm run dev      # http://localhost:7777
   ```
   长驻进程必须用**受管后台任务**方式启动；不要 `nohup … &`（父 shell 结束后进程会被回收，表现为「端口突然 refused」）。
2. **先杀后启**：重启服务前先确认 7777 端口旧进程已退出，再启动并 `curl /api/health` 确认 `{"ok":true}`。
3. **改完必须验证，禁止只改代码**：客户端与云端都跑 `npm run typecheck`；客户端改动必须在模拟器上构建安装并截图实证。
4. **客户端验证路径**：
   ```bash
   cd guanshi-client
   npm run pack                                   # prebuild + assembleRelease，产物 dist/guanshi-<version>.apk
   adb install -r dist/guanshi-0.1.0.apk
   adb shell am force-stop com.guanshi.app && adb shell am start -n com.guanshi.app/.MainActivity
   adb exec-out screencap -p > /tmp/shot.png
   ```
   - 需要看启动页：启动后 0.8s / 1.3s 各截一张（启动页约 1.6s 后淡出）。
   - 需要验证相对日期：`adb shell settings put global auto_time 0 && adb shell date MMDDhhmmYYYY.ss` 改设备日期 → 冷启看标签 → **验证完恢复 `auto_time 1`**。
   - 原生代码没变时只重打 JS：`node scripts/build-apk.mjs`（脚本会先清 Gradle 的 JS bundle 缓存，避免旧包）。
5. **必须连上本地服务端再验证业务功能**：模拟器通过 `10.0.2.2:7777` 访问宿主机；先确认模拟器内可连通，否则只会看到本地 seed 兜底数据。
6. **两端日期要一致**：客户端按设备时间算相对日期，服务端按 `Asia/Shanghai` 算调度；验证跨天场景时注意两边时钟差。
7. **签名/构建环境**：JDK 17（默认 `/opt/homebrew/opt/openjdk@17`，可用 `JAVA_HOME` 覆盖），Android SDK minSdk 24 / targetSdk 36。
8. **文档同步**：产品方案（`docs/product-plan.md`）、技术方案（`docs/technical-design.md`）、交互原型（`demo/guanshi/`）、`README.md` 与功能改动保持一致。

---

## 9. 已知限制

- 厂商推送只接了华为；小米 / OPPO / vivo 需要按 `push_tokens.platform` 分流。
- 微信没有系统分享入口，只能「复制链接」回 App 靠剪贴板兜底；抖音、小红书同理。
- HarmonyOS NEXT 不能安装 APK；华为纯净模式「增强防护」会拦截侧载。
- 节日与调休数据来自 `lunar-javascript` 内置公告，跨年后需升级依赖。
- 单机单进程，无 Redis / 队列，适合个人或小范围使用。
- 构建只打 `arm64-v8a`（真机与 Apple Silicon 模拟器）；Intel Mac 的 x86 模拟器需要在 `plugins/withGuanshiNative.js` 的 `splits` 与 `reactNativeArchitectures` 里临时加 `x86_64`。

---

## 10. 反模式清单（这些坑已经踩过，禁止再犯）

- ❌ 直接渲染 `duty.timeLabel` → 隔天还显示「后天 6:30」。必须用 `reminderText(date, timeLabel)`。
- ❌ 把「明天/后天/周五」写进数据库当真相 → 展示层过期。相对词只允许出现在展示文案里。
- ❌ 手改 `guanshi-client/android/` → 下次 prebuild 被覆盖。改 `plugins/withGuanshiNative.js` + `native/android/`。
- ❌ 页面里写死颜色 / `Text` 不写 `color` → 暗色模式不可读。
- ❌ Tab 选中态加背景高亮 → 违反视觉铁律。
- ❌ 启动页渐变固定贴屏幕顶部 → 与图标错位。
- ❌ 提前把未送达的 outbox 标记已发送 → 用户回前台收不到积压消息。
- ❌ 漏掉 `AndroidManifest` 的 `<queries>` 包可见性 → 误报「未安装抖音/微信」。
- ❌ 打全 ABI 通用包 → 体积从 53 MB 涨到 146 MB。
- ❌ `nohup npm run dev &` 后直接宣布服务已启动 → 进程被回收，模拟器连接 refused。
- ❌ 用本地 seed 兜底数据当成「云端已连上」的验证结果。
- ❌ 只改代码不截图 / 不看日志就宣布完成。
- ❌ 重复实现已有 UI 组件或日期工具 → 违反「统一封装」。

---

## 11. 完成定义（Definition of Done）

任务宣布完成前必须全部满足：

- [ ] 方案已对齐（或属无需审批的微调）
- [ ] 两端 `npm run typecheck` 均通过
- [ ] 客户端改动已在模拟器构建安装，并用 `adb` 截图 / 日志实证（含暗色模式关键页面）
- [ ] 云端改动已重启服务并 `curl /api/health` 确认健康
- [ ] 相对日期 / 时间语义类改动已验证「跨天」表现
- [ ] 推送 / 消息类改动已验证消息与 outbox 同源，且文案一致
- [ ] 涉及端云契约的改动，两端已同步，`docs/` 与 README 已更新
- [ ] 无遗留 TODO / 占位代码 / 临时调试日志
