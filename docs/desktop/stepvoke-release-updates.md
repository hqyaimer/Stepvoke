# Stepvoke 发布工程与自动更新（静态 feed 方案）

> 状态：2026-11-23 设计与实现落地（发布工程第一批）。本文档是 Stepvoke 自有发布链的正身；
> 上游的服务端 manifest 方案见 `auto-update-service-manifest.md`（历史参考，Stepvoke 不使用）。

## 背景

客户端自动更新机制完整继承上游（electron-updater + 自定义 `ManifestUpdateProvider` + 现成更新 UI
状态机），但装配层有两处不适用于 Stepvoke：

1. 打包态更新源锁死为上游 SaaS 的 `GET https://zcode.z.ai/api/v1/releases/electron/manifest`——
   它返回的是 **ZCode 官方**的更新清单；Stepvoke 开着它等于把 ZCode 安装包推给 Stepvoke 用户。
2. 自动更新是构建期开关，默认关闭（`STEPVOKE_AUTO_UPDATE` 未注入时 fail-closed）。

Stepvoke 的方案：**静态 manifest（latest\*.yml）+ GitHub Release 附件**，零后端服务：

```text
客户端启动/轮询
  → GET https://raw.githubusercontent.com/<owner>/<repo>/updates/<releasePlatform>/latest.yml
  ← version/files/sha512（files[].url 为绝对 URL）
  → 版本比较 → 从 Release 附件下载安装包（sha512 校验 + blockmap 差分）
  → 现成更新 UI（标题栏入口 + 独立更新窗口 + 进度/稍后）原样工作
```

- `latest*.yml` 只有几 KB，提交到主仓库 **updates 分支**（每平台一个目录）；
- 安装包/blockmap 作为 GitHub Release 附件（自带 CDN，单文件上限 2GB）；
- 检测请求只打 raw.githubusercontent.com（GitHub API 不参与，无 60/h 限流问题）。

## 客户端改动（2026-11-23 落地）

| 文件                                                  | 改动                                                                                                                                                                                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `scripts/build-time-config.mjs`                       | 新增 `STEPVOKE_UPDATE_FEED_BASE`（静态 feed base）与 `STEPVOKE_MAC_AUTO_UPDATE`（mac 自动更新准入）两个构建期配置 → define                                                                                                   |
| `packages/shared/src/env.ts`                          | 新增 `STEPVOKE_UPDATE_FEED_BASE`、`STEPVOKE_MAC_AUTO_UPDATE_READY` 常量（define 缺省时空/false，历史流程不受影响）                                                                                                           |
| `packages/desktop/src/main/manifestUpdateProvider.ts` | 新增 `staticManifestBase` 选项：`buildElectronManifestUrl` 静态模式返回 `{base}/{releasePlatform}/latest.yml`（不带查询参数；`resolveStaticManifestBase` 保留路径段，不用会剥 pathname 的 `normalizeStepvokeEndpointOrigin`） |
| `packages/desktop/src/main/autoUpdater.ts`            | `applyManifestUpdateProvider` 打包态读构建期 base 传入 `staticManifestBase`。origin 锁定守卫**原样保留**——静态模式根本不走 endpointOrigin，无需旁路；调试态 `--update-feed-url` 仍只在非打包态生效                             |
| `packages/desktop/src/main/index.ts`                  | 启动门控追加：`!app.isPackaged \|\| darwin 之外 \|\| STEPVOKE_MAC_AUTO_UPDATE_READY`——未签名 mac 打包整体禁用自动更新（Squirrel.Mac 强制要求 Developer ID 签名，不关则用户点击安装必然失败）；开发态调试链路不受影响          |

信任模型：静态 base 与 `STEPVOKE_AUTO_UPDATE` 一样是**构建期钉死**的 define，随安装包发布，
运行期不可被启动参数/环境变量接管（`resolveUpdateFeedSourceFromStartupConfig` 在打包态照旧剥离
调试输入）。清单下载仍是 HTTPS + sha512 校验 + 签名校验链路不变。

## 发布流程（发布一个版本）

前置：仓库为公开（raw 与 Release 附件匿名可读）。

1. 确认 `packages/desktop/package.json` / 根 version 或以 tag 为准的构建元数据版本正确。
2. **填写更新说明（2026-11-26 起）**：新建 `docs/release-notes/<tag>.md`（如
   `docs/release-notes/v0.0.3.md`，中文；可选同名 `.en-US.md` 提供英文版）。这份文件是
   **唯一事实源**，发布流水线把它用在两处：①注入各平台 latest.yml 的 `releaseNotes`
   （及 `releaseNotesByLocale`）字段，随应用内更新弹窗展示；②作为 GitHub Release 页正文
   （缺失时 Release 页退回 `--generate-notes` 的 changelog 链接形态，弹窗无说明区块——
   都不是故障）。说明用 markdown，首个 `# ` 标题会成为弹窗说明区的标题——**标题行保留在
   文件首行**：2026-11-29 起客户端在 `payload.title` 取自该行时自动把它从正文剥离（更新弹窗 /
   入口 hover / 安装后说明三个展示面只渲染一次标题；Release 页仍用整份文件，不受影响）。
3. `git tag v0.x.y && git push origin v0.x.y` → 触发 `.github/workflows/release.yml`：
   - **build 矩阵**：`windows-latest`(win-x64)、`macos-latest`(mac-arm64)、`macos-15-intel`(mac-x64)、
     `ubuntu-latest`(linux-x64)；各跑 `pnpm bundle:desktop -- --os <os> --arch <arch>`。
     构建期 env：`STEPVOKE_AUTO_UPDATE=1`、`STEPVOKE_UPDATE_FEED_BASE=https://raw.githubusercontent.com/<repo>/updates`。
   - **release job**：收集产物 → `gh release create --generate-notes` 上传安装包 + blockmap +
     latest\*.yml（yml 带 artifact 目录前缀避免两台 mac 同名覆盖）→
     `scripts/release/rewrite-update-manifests.mjs` 把每平台清单改写为绝对 URL 并统一落位为
     `<releasePlatform>/latest.yml` → 推到 updates 分支。
4. 用户端已装旧版会在下个轮询窗口（15 分钟）或手动检查时看到更新提示。

平台目录命名 = 客户端 `getElectronReleasePlatform()`（`windows-x86_64` / `darwin-aarch64` /
`darwin-x86_64` / `linux-x86_64`），改名必须与代码同步。

### 重跑失败发布的守卫（2026-12-28，v0.0.8 发布事故）

对失败的 release run 用 **Re-run failed jobs** 部分重跑是危险的：只有失败的 job 会重建，
其余平台的构建产物一过 retention 就已被清理，release job 只拿到部分 artifact。v0.0.8 首发时
release job 因此在改写清单步骤 ENOENT，且此前已把一个只带 mac-arm64 资产的残缺 Release
发布了出去（feed 未受影响：manifests 推送在后续步骤，从未成功，updates 分支停留上一版本）。

落地两道防线（release.yml）：

- **产物完整性守卫**：release job 在动 Release 之前机械校验四平台 `latest*.yml` 与主安装包
  （exe / dmg×2 / zip×2 / AppImage）齐备，缺失即失败并指引 Re-run ALL jobs。
- **构建产物 retention 1 → 3 天**：给隔日重跑留窗口。

重发操作（同版本号，v0.0.5 有先例）：删远端 tag（已发布 Release 自动退回草稿）→ 把 tag 重打
到修复提交并推送 → 流水线整跑重发；Create release 步骤幂等（view→edit 转正 + `--clobber`
覆盖同名资产），残缺 Release 会被整跑补齐，无需手工删 Release。

### 自动更新启用矩阵（构建期 env）

| env                                                                 | 作用                                                            | 首版默认                          |
| ------------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------- |
| `STEPVOKE_AUTO_UPDATE=1`                                           | 打开自动更新（不设 = fail-closed）                              | 设                                |
| `STEPVOKE_UPDATE_FEED_BASE=<url>`                                  | 静态 feed base（不设 = 上游 manifest API 模式，Stepvoke 禁用） | 设                                |
| `STEPVOKE_MAC_AUTO_UPDATE=1`                                       | mac 自动更新准入（Squirrel.Mac 需 Developer ID 签名）           | **不设**（未签名 mac 禁自动更新） |
| `STEPVOKE_ENABLE_MAC_SIGN=1` + `APPLE_SIGNING_IDENTITY`/`CSC_NAME` | mac 签名（公证走独立阶段）                                      | 不设                              |

首版签名状态与用户感知：mac 未签名 = Gatekeeper 需右键打开 + 新版本走"提示 + 手动下载"；
Windows 未签名 = SmartScreen"更多信息 → 仍要运行"，自动更新可用；Linux AppImage 自动更新可用，
deb/rpm 以手动下载为主（系统包更新需提权）。

### Windows 安装门与签名准入（2026-11-26 修订，v0.0.2 实测勘误）

上文"Windows 未签名 = 自动更新可用"在 v0.0.2 实测中被推翻：`quitAndInstallUpdate`
（autoUpdater.ts）在 Windows 安装前对下载好的安装包做**无条件 Authenticode 强校验**，
未签名包必然失败——表现为"重启以更新"点击后 ready 被清、弹窗静默关闭、安装器从未启动，
且下载缓存命中让重试无限复现。与 electron-updater 自身下载期校验（app-update.yml 有
`publisherName` 才校验，未配置则跳过）不一致，就是缺口所在。

修订后的准入标准与 electron-updater 对齐：

- app-update.yml 配置了 `publisherName`（即正式签名发布）→ 安装前做 Authenticode 校验
  （`verifyWindowsAuthenticodeSignature`），失败拒绝安装；
- 未配置 `publisherName`（未签名发布，当前 CI 形态）→ 跳过签名门，以 HTTPS 更新源 +
  manifest sha512（下载器在 update-downloaded 前已强制校验，差分重组同样过校验）为完整性锚。
- renderer 对安装失败的 IPC reject 弹 toast（`updateDialog.installFailed`），不再静默吞错。

配套 UX 修正：差分（blockmap 增量）下载时 electron-updater 的进度 `total` 只是增量块大小
（v0.0.1→v0.0.2 实测 65MB vs 完整包 189.7MB），UI 现按 manifest 完整包大小补
"增量下载中，完整安装包 XXMB"提示（`updateDialog.downloadDeltaHint`）。

**存量用户注意**：本修订只进新版本代码。v0.0.1/v0.0.2 的安装门仍是旧强校验，点"重启以更新"
依然无反应——需走强更通道（`min-version.json` 设 `minimalVersion`，客户端弹"手动升级"按钮）
或官方公告引导浏览器下载安装。正式解法是为 Windows 出包配代码签名证书（未来批次）。

**发布卫生（2026-11-26 顺带修复）**：updates 分支首次播种用 `rm -rf -- *` 不匹配 dotfile，
把 `.env.development`、`.agents/` 等仓库文件带进了 updates 分支（内容经核对无泄密）。
release.yml 已改为 `find . -mindepth 1 -maxdepth 1 -exec rm -rf {} +` 全清；存量 updates
分支需一次性手工清理。

### 测试闭环（不等 CI）

本地静态源演练：任意目录放 `<releasePlatform>/latest.yml`（绝对 URL 指向本地文件或任意 http 地址）
→ `python -m http.server`；dev 态 `pnpm dev:desktop` 后用
`--stepvoke-update-feed-url http://127.0.0.1:8000/windows-x86_64/latest.yml`
（调试输入只在非打包态生效）把更新器指过去，把测试包版本调低一档即可完整走一遍检测 → 弹窗 →
下载 → 安装。`packages/desktop/dev-app-update.yml` 是 electron-updater dev 初始化的配套占位。

### 独立更新窗口高度与说明区（2026-11-29 修订）

更新提示是独立 `BrowserWindow`（`windowKind=update-status`），**高度由 main 按状态固定、宽度 512**：
`resolveUpdateStatusWindowHeight`（`packages/desktop/src/main/index.ts`）——下载中 224；发现新版本
205、已就绪 170 是上游"无说明"口径，状态携带 `releaseNotes` 时各追加
`UPDATE_STATUS_WINDOW_RELEASE_NOTES_EXTRA_HEIGHT`（330）。renderer 侧 `UpdateStatusDialog` 的
`edgeToEdge` 说明区填满中间网格行后内部滚动，高度数值与那边的手写样式一一对应（标签行 16 +
间距 6 + 面板 288 + 网格间距 20）——**改说明区样式必须同步改这个常量**，否则重现 v0.0.5 的
"说明被底部按钮盖住"。2026-11-29 实测教训：第二十六批加说明面板时只改了 UI，窗口高度与网格
行模板没跟（详见 progress.md 第三十二批）。

## 强制升级（最低可用版本）

启动前强更守卫（`forceUpdateGuard.ts`）与更新 feed 同源：打包态读 `updates` 分支根目录的
`min-version.json`，契约：

```json
{ "minimalVersion": "0.0.2", "downloadUrl": "https://github.com/<owner>/<repo>/releases/latest" }
```

- `minimalVersion` 缺省/空 = 不强制升级；文件 404 = 同样跳过（正常状态，不是故障）。
- `downloadUrl` 供"手动升级"按钮跳转；缺失时按钮不跳转。
- 发布流水线只在文件**不存在**时播种 `downloadUrl`（不覆盖人工策略值）；需要强制全量升级时
  人工改 `minimalVersion` 后直接提交到 updates 分支即可生效。
- 历史：2026-11-24 前守卫请求上游 SaaS 的 `/api/v1/client/configs`，会把 ZCode 的最低可用
  版本（v3.5.3）套在 Stepvoke 头上（0.0.1 启动即被强更拦截）——该链路已整体退役；
  未配置 `STEPVOKE_UPDATE_FEED_BASE` 的构建整体跳过强更检查，绝不退回上游 API。

## 已知边界与后续

- **未验证项**：release.yml 全链路需首 tag 实测（尤其 fpm 产 rpm 在 runner 上的依赖、
  macos-15-intel 标签可用性、updates 分支首建路径）；Windows 未签名 NSIS 的差分更新
  （blockmap）首版实测后再下结论。
- **Gitee 加速（后置）**：同一架构把 updates 清单镜像到 Gitee 仓库（raw 形态
  `gitee.com/<user>/<repo>/raw/updates/<platform>/latest.yml`），安装包附件指 Gitee Release；
  需实测 Gitee 附件体积上限与未登录下载流控。客户端 feed base 是构建期常量，可打双 feed 包。
- **灰度/通道**：静态清单无 device_mid 灰度与 stable/preview 双通道；v1 单 stable 通道
  （客户端 channel 语义保留，preview 用户读同一份清单）。
- 首个 release 的 README/release notes 需写明：mac 右键打开步骤、deb/rpm 手动更新、
  脚本触发器三方库能力边界（见 `docs/trigger-python-runtime.md`）。
