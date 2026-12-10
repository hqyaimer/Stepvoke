# RobinDone → Stepvoke 改名与数据迁移（正身 spec）

> 状态：批 1（sweep）+ 批 2（数据迁移与读兼容）**已实施**（2026-12-07~08，含全部读兼容与
> 锁定/新增测试）；批 3（发布工程）的仓库内准备随批 1 落地，外部步骤（GitHub repo 改名 /
> tag / updates 分支）待用户执行。
> 前一次改名（RobinRun → RobinDone）的裁决、事故与方法论见
> `specs/rename-robindone-migration.md`（历史记录，**文件名与正文保持原样，不随本次 sweep**）。

## 0. 裁决记录（2026-12-07，与用户对齐）

- **改名裁决**：产品更名 `RobinDone` → `Stepvoke`。logo / 知更鸟吉祥物 / IP **不变**
  （用户原话「logo 先不变」）；对外定位口径不变（通用型常驻自动化 Harness）。
- **改名尺度沿用 2026-11-27 裁决及其勘误**：文档与代码**全改不留**；**数据文件必须保留**，
  任何情况下不删除。
- **安装器身份（用户裁决）**：全部跟品牌走——`appId` 改为 `dev.stepvoke.app`，**不钉住 NSIS
  安装器 GUID**。已知后果（用户知悉并接受）：Windows 上 Stepvoke 作为另一个应用并排安装，
  旧 RobinDone 不被覆盖，需用户手动卸载；旧版启动会持续提示强更。macOS / Linux 的 bundle
  id / 包名同样跟品牌走，旧版需手动移除。
- **首个 Stepvoke 版本**：v0.0.6（随未发版的第三十二～三十五批一同发布）。
- **品牌代际**：RobinRun（≤v0.0.3）→ RobinDone（v0.0.4 / v0.0.5）→ Stepvoke（v0.0.6+）。
  所有迁移与读兼容都按**代际链**设计：存量机器可能停在任意一代。

## 0.5 上次的坑与本批防线

上次改名的两轮真机卡死（冻结迁移 SQL 被 sweep 误伤）与本批盘点新发现的同类风险，
逐项对应如下。方法论：**凡是参与「派生落盘状态」的品牌字面量，都属于冻结区或读兼容区，
不得机械替换**——迁移 SQL 的 checksum 输入、密钥派生串、安装器 GUID、会话分区名同属此类。

| # | 风险点 | 机械 sweep 的后果 | 本批处理 |
| - | ------ | ---------------- | -------- |
| 1 | 调和候选集 `BRAND_RENAME_PAIRS`（runner.ts，写死 robinrun↔robindone） | v0.0.4/v0.0.5 存量会话库账本校验失配，卡 `preparing_session_storage` | 改为品牌代际链枚举（§4.1） |
| 2 | 0024 冻结 SQL + 身份表名 `robindone_database_identity` | 文本错位 + 结构错位（上次事故二原样重演） | **原样冻结**，不随 sweep（§2） |
| 3 | 0011 的 `NEW_PREFIX = "robindone-"` | 已发布迁移的语义被改写 | 冻结；新增 0014 做 `robindone-` → `stepvoke-`（§3.4） |
| 4 | 凭据兜底密钥派生串 `robindone-credential-fallback:<平台>:<home>:<用户>` | 所有 `enc:v1:` 密文解密失败（API key / 登录态 / 项目环境变量机密值 / LAN 配对码） | **派生串冻结**；env 名随 sweep + legacy 回退（§3.5） |
| 5 | 项目目录迁移 A2 仍保留「双目录并存→删旧」分支（上次勘误只改了 A1/A0） | 无关进程抢建 `.stepvoke` 占位后，项目内触发器注册表 / worker 编制被删 | A2 改为永不删除，与 A1/A0 同规（§3.3） |
| 6 | 安装器 GUID 由 appId 派生 | 并排安装（上次 `RobinRun 0.0.1` 至今残留在本机注册表） | 用户裁决接受；release notes 明示需手动卸载旧版（§5） |
| 7 | 测试 / 子进程在 sweep 中途触碰真实数据根 | 上次误删数据根事故 | sweep 期间不运行任何构建与测试；完成后所有验证命令显式注入隔离数据根 env（§7） |
| 8 | 陈旧 dist / lockfile / 清单哈希 | 上次 4 项跟进修复 | 全量重建后验证；lockfile 只经 `pnpm install` 重生 |

真实数据只读扫描新发现的**静默丢失**类（上次未处理，本机有实证）与处理：

| 持久化内容 | 不处理的后果 | 本批处理 |
| ---------- | ------------ | -------- |
| 内置浏览器会话分区 `Partitions/robindone-embedded-browser` | 登录态 / Cookie 被遗弃（本机 `robinrun-embedded-browser` 即上次遗弃物） | A0 增加分 区目录链式改名（§3.2） |
| 插件启用状态键 `x@robindone-plugins-official` | 回落默认值；用户**手动停用**的 computer-use 被重新启用 | 插件 id 归一化泛化到全部官方市场 id（§4.3） |
| 插件清单目录 `.robindone-plugin/` | 存量第三方插件不被识别 | 加入清单候选（排在现行名之后） |
| 项目级用户文件 `robindone.json`、`.robindone/config.json`、`.robindoneignore` | 用户项目配置 / 搜索忽略规则被静默忽略 | 发现逻辑双认旧名（§4.4） |
| 触发器 python venv（`pyvenv.cfg` 指向旧数据根） | 数据根搬迁后 venv 解释器失效 | venv 指纹纳入解释器路径，失配即按既有「删旧建新 + 台账重放」重建（§4.6） |
| worker 会话身份反解（写死 `robindone-` 前缀） | 对上一代消息失效（上次已失效一代） | 前缀改代际列表（§4.5） |
| 渲染进程 localStorage 品牌前缀键 | 主题 / 布局 / 草稿 / 最近输入等界面偏好全部重置 | 渲染进程启动时一次性前缀迁移（只复制不删除，§4.7） |

实施期间（2026-12-07）复查源码与真机数据**新发现**的同类风险，追记如下：

| # | 风险点 | 机械 sweep 的后果 | 本批处理 |
| - | ------ | ---------------- | -------- |
| 9 | 附件引用回收扫描 `listArtifactReferrers` 的 SQL 预筛（手抄两个字面量：当前代 + RobinRun 代） | 只换掉了「当前代」那一个字面量，RobinDone 代（v0.0.4/v0.0.5 存量会话）的 `robindone-artifact://` 引用**整代漏筛**；彻底删除会话时被其他会话引用的附件被**误回收**（数据丢失级） | 预筛针与正则都从代际链常量派生（§4.2） |
| 10 | core 里七处裸 `startsWith("…-artifact://")` 读点、markdown 图片正则、会话分享的两处防泄漏闸门 | 上次只收口了六个读点；这次 sweep 后它们只认当前代——旧会话附件不渲染 / 图片裂图 / 旧代引用绕过闸门进入公开载荷 | scheme 代际常量下沉 `packages/shared`（单一事实源），全部读点与闸门改走它（§4.2） |
| 11 | 插件状态按 id 分目录落盘：`cache/<市场id>/`、`marketplaces/<市场id>/`、`data/<插件id>/`（真机 `~/.robindone/cli/plugins/` 实证） | 只做「读时归一化 id」保不住：新版按 `stepvoke-plugins-official` 找目录 → CDN 装的插件视为未安装、CDN 目录分片丢失、**插件自己的数据目录找不到**；`known_marketplaces.json` 残留 legacy 记录 → 与新 seed 并存出两个「官方」市场 | 新增 **A3 插件存储目录链式改名**（§3.6）+ 记录归一化（§4.3） |
| 12 | 随品牌改名的内置插件 `robindone-guide`（≤v0.0.3 叫 `robinrun-guide`） | 启停选择丢失；数据目录名对不上 | 插件名别名表（§4.3）+ A3 数据目录改名 |
| 13 | **仓库目录本身改名**（`RobinDone`→`Stepvoke`，sweep 完成后用户执行） | pnpm 在 Windows 为 workspace 包建的 junction 是**绝对路径**，目录改名后全部悬空 → 所有 `@stepvoke/*` 导入 TS2307，构建全断；且旧目录不存在还会让锚定它的会话 shell spawn ENOENT | 目录改名后在新路径重跑 `pnpm install`（pnpm 检测失效布局要清空 node_modules，无 TTY 需 `CI=true` 免确认）；lockfile 无依赖变化不会被动 |
| 14 | **AppSettings 持久化键名**（`robindoneProjects` / `robindoneInteractionBehavior` / `robindoneEndpointOrigin`） | 键名是落盘数据、不随代码 sweep：代码键换成 `stepvoke*` 后存量键被 zod 剥离，项目注册表静默清空、首建页回到「还没有项目」（§4.7 只做了 localStorage，漏了这条同类的宿主侧落盘键） | schema 入口品牌键双认（§4.9）；2026-12-08 真机首验发现并追补 |
| 15 | **gitignored 构建产物**（`packages/desktop/build/remote-frontend/`） | sweep 只动跟踪文件：staged LAN 远控前端停在改名前构建（`<title>RobinDone</title>` + 旧协议字面量），新桌面端继续服务它 → 手机页配对握手死等（同机 `127.0.0.1` 也复现，与网络无关） | 重跑 `pnpm build:web-remote-control:lan` 重建 stage；`pre-dev` 不刷新该目录（只准备 runtime assets），大改名/换分支后须手动重建 |

## 1. 范围分层总表

| 层 | 内容 | 处理方式 |
| -- | ---- | -------- |
| A 代码标识符 | 包名 `@robindone/*`、目录 `apps/robindone-cli`、`robindone-agent/`、`robindone-protocol(-v4)/`、env 前缀 `ROBINDONE_*`、类型/变量名 | 全量机械 sweep + 冻结区豁免，编译绿为门槛 |
| B 产品身份 | productName（含 Dev/Preview）、`appId`、`desktop-product-identity.mjs`、安装器身份、GitHub repo、release.yml | sweep + 发布工程专项（§6） |
| C 数据持久化 | 数据根 `~/.robindone`、项目内 `.robindone/`、Electron userData / 会话分区、确定性 id 前缀、`robindone-artifact://`、凭据密文、插件状态 | **数据迁移设计（§3）+ 读兼容（§4）** |
| D 对外契约 | deep link `robindone://`、脚本 API `robindone.emit`、env 前缀、远端部署路径 | 断裂声明 + release notes（§5） |
| E 文档 | AGENTS.md、progress.md、正身 docs/specs、`.agents/skills/`、dev-docs | 随 sweep；历史记录保留原名（§2.3） |

替换变体：`RobinDone`→`Stepvoke`、`ROBINDONE`→`STEPVOKE`、`robindone`→`stepvoke`、
`Robindone`→`Stepvoke`。`RobinRun` 系字面量**不在本次替换范围**（它们要么是上一次改名的
读兼容常量，要么是历史叙述）。

## 2. 冻结区（sweep 豁免清单）

### 2.1 参与派生落盘状态的字面量（逐字保留）

| 文件 | 字面量 | 理由 |
| ---- | ------ | ---- |
| `packages/shared/src/sqlite-migrations/legacy.ts` | 0024 SQL 与收敛函数中的 `robindone_database_identity` | 0024 冻结文本即 v0.0.4/v0.0.5 发布文本；表名是**结构**不是文本，改动即结构错位 |
| `packages/services/src/session/sourceServerWorkspaceAliasRepo.ts` | `SESSION_IDENTITY_TABLE`、`INSERT INTO robindone_database_identity` | 同上（读写同一张表） |
| `apps/stepvoke-cli/packages/adapters/src/storage/session-store/migrations.ts` | `touchedTables: ["robindone_database_identity"]` | 同上 |
| `apps/stepvoke-cli/packages/adapters/src/storage/session-store/schema.baseline.sql` | `CREATE TABLE robindone_database_identity` | 同上（db:schema:check 基线） |
| `packages/services/src/task-groups/migration-v11.ts` | `NEW_PREFIX = "robindone-"` | 0011 已发布语义：`robinrun-` → `robindone-` |
| `packages/shared/src/credential-fallback-secret.ts` | `robindone-credential-fallback` | 密钥派生输入（§3.5）；CLI 与 services 两个 cipher 共用，公式只此一份 |
| `apps/stepvoke-cli/packages/adapters/src/config/schema.ts` | `LEGACY_CUA_PLUGIN_ID = "robinrun-cua@robinrun-plugins-official"` | 「被迁移的历史值」：≤v0.0.3 已装记录里的 CUA 旧 id（上次改名已恢复过一次） |
| `apps/stepvoke-cli/packages/contracts/src/plugins/index.ts` | `robindone-plugins-official`、`robinrun-plugins-official`、`robindone-guide`、`robinrun-guide`、`robinrun-cua` | 同上：历史代官方市场 id 与历史代内置插件名（§4.3 的别名表） |
| `packages/shared/src/artifact-uri.ts` | `robindone-artifact://`、`robinrun-artifact://` | 同上：历史代 scheme 前缀（§4.2 的代际链） |

> 上表各处均加中文注释说明冻结依据，防止后续 sweep 再次误伤。**判别法**：字面量出现在
> 「历史代 / legacy / LEGACY」命名的常量或 `LEGACY_*` 队列里，就是被迁移的历史值，不是当前值。

### 2.2 手工改写的文件（不参与机械 sweep）

- `packages/shared/src/sqlite-migrations/runner.ts`（调和候选集）、
  `packages/shared/src/node/brand-data-root-migration.ts`（A1）、
  `packages/services/src/project-storage/brand-project-dirs.ts`（A2）、
  `packages/desktop/src/main/brandDataMigration.ts`（A0）、
  `apps/stepvoke-cli/packages/adapters/src/plugins/legacy-brand-storage.ts`（A3，新增）、
  `packages/services/src/task-groups/migration-v14.ts`（0014，新增）、
  `packages/shared/src/credential-fallback-secret.ts`（§3.5，新增）、
  `packages/shared/src/artifact-uri.ts`（§4.2，新增）。
- 锁定上述行为的测试：`sqliteMigrationsBrandReconcile.test.ts`、
  `brandDefaultWorkspaceCorrection.test.ts`、`brand-data-root-migration.test.ts`、
  `session-database-identity-migration.test.ts`（手工对齐，不机械替换）。

### 2.3 历史记录（保留原名）

- `specs/rename-robindone-migration.md`、`docs/release-notes/v0.0.4.md`（描述 RobinRun →
  RobinDone 那次发版）：文件名与正文原样保留。
- 文档与注释中的历史叙述短语（`RobinRun→RobinDone`、`robinrun→robindone` 等）原样保留：
  它们陈述的是**上一次**改名，改成新名会让历史失真。AGENTS.md 与 progress.md 的
  「第二十七批」两节同样保留原名，新增本次改名的记录。

### 2.4 不改名清单（沿用上次）

`wkr-<8hex>` worker id、`trigger:<id>` / `trigger-group:<gid>` 会话 key、webhook 端口 43110、
上游 CDN/endpoint URL 值、`.zcode-plugin/` 别名、`packages/services/src/zcode-agent/` 目录名、
`reference/ZCode/` 只读基线。

## 3. 数据迁移设计

### 3.0 状态所有者与时序

```
main 启动（desktop）
├─ A1 数据根搬迁 ~/.stepvoke（import 期最早；legacy env 链式回退）
├─ app.setName / setPath
├─ A0 userData 搬迁 + 会话分区目录链式改名
├─ prepareHostStorage（tasks-index.sqlite）
│   ├─ 迁移链 0001…0013（不动）
│   └─ 0014_brand_group_prefix_rename_2（新增）
├─ prepareSessionStorage（0024 调和 + 身份表收敛，逻辑不变）
├─ A2 逐项目工作区 .robindone/ → .stepvoke/（initializeServices 之前）
├─ initializeServices
└─ Agent CLI 启动（每个 agent 进程）
    └─ A3 插件存储目录链式改名（内置插件 seed 之前，幂等）
```

### 3.1 A1：数据根搬迁（链式）

legacy 目录按**由近及远**排列：`[".robindone", ".robinrun"]`，目标 `.stepvoke`。

1. 目标存在且任一 legacy 存在 → **不删除**：目标改名让路
   （`.stepvoke.conflict-<ts>`），**最近的** legacy 迁移为权威（conflict-old-restored）；
   更早的 legacy 原地保留并记 warn。让路失败 → 还原后硬失败。
2. 目标不存在 → 取最近的存在者 rename（migrated）；其余 legacy 原地保留并记 warn。
3. 均不存在 → fresh；仅目标存在 → settled。

legacy env 同理链式：`STEPVOKE_DATA_BASE_DIR` 缺席时依次看 `ROBINDONE_DATA_BASE_DIR`、
`ROBINRUN_DATA_BASE_DIR`；采纳后写入新 env 名（CLI 与 desktop main 双入口同一实现）。

### 3.2 A0：Electron userData 与会话分区（链式）

- userData：现名中的 `Stepvoke` 依次还原为 `RobinDone` / `RobinRun` 得到 legacy 名
  （Dev / Preview 变体 1:1 跟随），算法与 A1 相同（永不删除）。
- 会话分区（新增）：userData 就位后、任何 `session.fromPartition` 之前，对
  `<sessionData>/Partitions/` 下 `robindone-*`、`robinrun-*` 目录做同样的链式改名到
  `stepvoke-*`（目标存在即跳过，不删除）。内置浏览器登录态 / Cookie 随分区保留。
  显式 `STEPVOKE_DESKTOP_SESSION_DATA_DIR` 指向的目录同样适用；e2e 隔离模式不执行。

### 3.3 A2：项目工作区目录（链式，永不删除）

对 host 库中每个未删除本地项目的每个根目录，按 A1 同样的规则处理
`.robindone` / `.robinrun` → `.stepvoke`；单项目失败软失败（log 后继续）。
**删除分支移除**：双目录并存时目标让路、最近 legacy 迁移为权威。

### 3.4 迁移 0014：确定性分组 id 前缀二次改写

- 注册于 `session/tasksDatabase/migrations.ts`，`id: "0014_brand_group_prefix_rename_2"`，
  checksum 输入为中立字面量 `brand-group-prefix-rename-v2`（与 0011 同风格）。
- 改写范围与 0011 相同的三表（`task_groups.group_id`、`task_group_members.group_id`、
  `task_group_view_node_orders.node_key` 仅 group 型），前缀 `robindone-` → `stepvoke-`；
  `PRAGMA defer_foreign_keys` 规避 FK 逐条违约。≤v0.0.3 直升的机器先跑 0011 再跑 0014。
- 共享层派生前缀常量随 sweep 换新值；迁移先于 `TaskIndexRepo.initialize` 的自举对账。

### 3.5 凭据密文：派生串冻结 + env 回退

- 兜底密钥派生串**保持 `robindone-credential-fallback`**（§2.1），存量密文继续可解。
- env：`STEPVOKE_CREDENTIAL_SECRET` 缺席时回退读 `ROBINDONE_CREDENTIAL_SECRET`
  （再回退 `ROBINRUN_CREDENTIAL_SECRET`）。
- 派生公式与 env 名的单一事实源是 `packages/shared/src/credential-fallback-secret.ts`；
  CLI cipher（env 取值 trim）与 services cipher（不 trim）各自的历史行为保持不变，
  e2e 辅助 `live-bigmodel-profile.ts` 不再手抄公式。

### 3.6 A3：插件存储目录链式改名（新增，永不删除）

插件存储根（`<数据根>/cli/plugins`）下有三处**按 id 命名的目录**，id 随品牌走，读时归一化
救不了目录名。在 CLI 侧首次拿到插件存储根、**内置插件 seed 之前**执行（幂等；无 legacy 即 no-op）：

| 目录 | 处理 |
| ---- | ---- |
| `cache/<legacy 官方市场id>/<插件名>/<版本>/` | 逐个移到 `cache/stepvoke-plugins-official/<插件名>/<版本>/`（目标已存在则跳过）；随品牌改名的内置插件旧目录（`robindone-guide` 等）**不搬**——新版按新名重新 seed，旧目录原地保留 |
| `marketplaces/<legacy 官方市场id>/cdn-marketplace.json` | 目标分片不存在时移到 `marketplaces/stepvoke-plugins-official/`（保住 CDN 目录，离线首启不丢）；合并目录 `marketplace.json` 由随后的 seed 重建 |
| `data/<历史代插件id>/` | 移到 `data/<规范插件id>/`（插件名与市场 id 都归一化；目标已存在则跳过）——这是**插件自己的持久数据**，不搬即「数据还在但插件找不到」 |

- legacy 代按由近及远处理（`robindone-plugins-official` → `robinrun-plugins-official`），
  先到先得；只改名不删除，任何一步失败只记日志不阻断启动。
- legacy 残留目录（内置插件的旧版本缓存、合并目录、锁文件等）原地保留占磁盘（§9）。
- 只处理真实目录（`lstat` 排除符号链接 / junction），避免把链接目标外的目录搬走。

## 4. 存量引用读兼容（不迁数据，读路径双认）

### 4.1 迁移账本调和：品牌代际链

`brandMigrationChecksumVariants(sql)` = 当前 checksum ∪ 「把 SQL 中出现的任一品牌代际字面量
替换为其他代际」得到的全部变体 checksum。对现行冻结文本，候选集是旧实现的**超集**：
- 0006（文本为 `robinrun`）：接受 robinrun / robindone / stepvoke 三代账本；
- 0024（文本为 `robindone`）：接受 robindone（v0.0.4+）/ robinrun（≤v0.0.3）账本。
其余 mismatch 仍拒绝；heal 只在事务内 `migrate()` 做（既有三条路径不变）。

### 4.2 artifact URI

- **单一事实源** `packages/shared/src/artifact-uri.ts`：`ARTIFACT_URI_PREFIX`（当前写入）+
  `LEGACY_ARTIFACT_URI_PREFIXES`（历史代，由近及远）→ `ARTIFACT_URI_PREFIXES`、
  `isArtifactUri`、`artifactUriBelongsToSession`、`looksLikeArtifactUri`（scheme 大小写不敏感，
  供防泄漏闸门）。CLI contracts 原地 re-export，既有 import 路径不变。再改名只在队首插一代。
- 读路径全部认三代 scheme `stepvoke-artifact://` / `robindone-artifact://` / `robinrun-artifact://`
  （会话文件是 JSON 存储，不做改写）；写入只产当前代。覆盖的读点：
  - CLI core 七处附件 / 媒体 / 可观测性判定、adapters `parseArtifactUri`、bootstrap 快照回填；
  - **附件引用回收扫描** `listArtifactReferrers`：SQL `instr` 预筛针与会话提取正则都从代际链
    派生（漏代的后果是彻底删除会话时误回收仍被引用的附件）；
  - renderer 侧 markdown 图片改写 / 解码（`markdown-artifact-images.ts`）；
  - 会话分享的两处防泄漏闸门（`assertSafeString`、`hasUnsupportedArtifactReference`）。
- 不改的：分享**公开 ref**（`…-artifact://share/<id>`）的形状校验只认当前代——公开投影行
  每次由本地会话行在进程内现建、不落盘回读，不存在跨代读取；放宽反而会让旧代 ref 进公开载荷。

### 4.3 插件体系

- 清单目录候选：`.stepvoke-plugin` → `.robindone-plugin` → `.robinrun-plugin` → `.claude-plugin`
  → `.codex-plugin` → `.zcode-plugin`（上游别名）；发现、市场校验、zip 源三处同一顺序。
- 官方市场 id（contracts `plugins/index.ts`）：`LEGACY_OFFICIAL_PLUGIN_MARKETPLACE_IDS`
  代际链（由近及远）；`isOfficialMarketplaceId` 认全部代；`canonicalizeOfficialMarketplaceId`
  把 legacy 归到 `stepvoke-plugins-official`。
- `known_marketplaces.json`：**读取时归一化**——legacy 官方 id 记录改写为规范 id、与规范记录
  去重（规范记录优先），name / description 换成当前 seed 文案（旧文案带上一代品牌词）；
  归一化结果与磁盘不一致时在 `ensureDefaultPluginMarketplaces` 回写。否则 seed 会追加一条
  规范记录，与 legacy 记录并存出两个「官方」市场。
- 插件 id 归一化（泛化自 CUA 特例，单一实现 `canonicalizeOfficialPluginId`）：
  `<name>@<legacy 官方市场>` → `<规范名>@stepvoke-plugins-official`；历史代插件名别名表
  `robinrun-cua` → `computer-use`、`robinrun-guide` / `robindone-guide` → `stepvoke-guide`。
  作用于 config 的 `enabledPlugins` / `options` / `suppressedBuiltins`（解析时归一化、
  文件迁移、patch 时的别名读写三处同规）——保住用户的启停选择与已填选项。
- 按目录落盘的插件状态不归一化、直接改名，见 §3.6 A3。

### 4.4 项目级用户文件

- 配置发现：`stepvoke.json`、`.stepvoke/config.json` 之外，兼容发现
  `robindone.json`、`.robindone/config.json`（上一代）；hook 信任记录的 `configFileKind` 同步接受旧名。
- 搜索忽略规则文件：`.stepvokeignore` 不存在而 `.robindoneignore` 存在时，沿用旧文件（读与写同一路径）。

### 4.5 worker 会话身份反解

`deriveLegacyChildAgentType` 接受 `stepvoke-` / `robindone-` / `robinrun-` 三代前缀。

### 4.6 触发器 python venv

venv 指纹除解释器标签外纳入**解释器绝对路径**；数据根搬迁或随包运行时换位后指纹失配，
走既有「删旧建新 + 按台账重放安装」。

### 4.7 渲染进程 localStorage

渲染进程启动最早时点，把 `robindone-` / `robindone:` 前缀键的值复制到对应的
`stepvoke-` / `stepvoke:` 键（目标已存在则不覆盖；旧键不删除）。

### 4.8 gen-UI / 插件沙箱

存量会话里的 gen-UI 产物引用 `/__robindone__/vendor/*` 路径与 `window.robindone` /
`robindone/*` 宿主上下文键：沙箱协议与预加载桥按别名继续提供，保证旧会话里的卡片可渲染。

### 4.9 AppSettings 持久化键名（2026-12-08 真机首验追补）

`setting.json` 里已落盘的键名是**数据、不随代码 sweep**：批 1 把代码键换成
`stepvokeProjects` / `stepvokeInteractionBehavior` / `stepvokeEndpointOrigin` 后，存量
`robindone*` 键被 zod 当未知键剥离，项目注册表静默清空（首建页回到「还没有项目」，
自动打开最近项目失效；真机首验实锤，tasks-index 库里的项目/分组/任务不受影响）。
处理沿用 §4.7 同款「读双认、只复制不删除、当前键优先」：`validationAppSettings.ts`
的完整 schema 与 patch schema 入口各加一层品牌键迁移（`migrateLegacyBrandSettingKeys`，
键序表 `LEGACY_BRAND_APP_SETTINGS_KEYS`）；旧键留在原对象由 zod 剥离出解析结果，下次
全量写盘自然消失。历史仅 RobinDone 一代带这些键（RobinRun 代无同名键）。

## 5. 对外契约断裂清单（写入 v0.0.6 release notes）

| 项 | 旧 | 新 | 缓解 |
| -- | -- | -- | -- |
| 安装 | RobinDone（`dev.robindone.app`） | Stepvoke（`dev.stepvoke.app`），并排安装 | 手动卸载旧版；数据首启自动迁移 |
| env 前缀 | `ROBINDONE_*` | `STEPVOKE_*` | 仅 `DATA_BASE_DIR`、`CREDENTIAL_SECRET` 做 legacy 回退 |
| deep link | `robindone://` | `stepvoke://` | 随新安装器注册 |
| 脚本 API | `import robindone`（`robindone.emit` 等） | `import stepvoke` | 无别名（沿用上次裁决） |
| 远端部署 | `~/.robindone/server` | `~/.stepvoke/server` | 重新部署；旧目录保留 |
| 项目配置 | `robindone.json` 等 | `stepvoke.json` 等 | 读兼容旧名 |
| 回滚 | v0.0.6 → ≤v0.0.5 | — | 旧版视数据为不存在（不丢） |

## 6. 发布工程衔接（批 3）

1. 根 version 抬 0.0.6（根 `package.json` + `package-lock.json` 同步）；
   `docs/release-notes/v0.0.6.md` 预填（必含 §5）。
2. 用户在 GitHub 把 repo `hqyaimer/RobinDone` 改名为 `Stepvoke`；本地
   `git remote set-url origin git@github.com:hqyaimer/Stepvoke.git`。
3. tag `v0.0.6` 触发 release.yml；`min-version` 抬 0.0.6。
4. release.yml / rewrite-update-manifests / desktop-product-identity 随 sweep（feed base 动态适配改名）。

## 7. 验证纪律

- sweep 进行中**不运行**任何构建、测试、应用（上次误删数据根事故）。
- sweep 完成后的每条验证命令都显式注入隔离数据根：
  `STEPVOKE_DATA_BASE_DIR`、`STEPVOKE_DESKTOP_HOME_DIR`、`HOME`/`USERPROFILE` 指向临时目录，
  并清空三代 `*_DATA_BASE_DIR` 的真实取值——即使某条测试拉起未隔离的子进程也碰不到真实数据根。
- 门禁：根 typecheck、CLI 包 build + typecheck、lint、architecture:check、
  迁移 / 读兼容定向测试。全量工程套件不重跑（上次结论：存量环境问题且会触发杀软）。

## 8. 验收场景

1. **v0.0.5 存量升级**：首启 A1/A0/A2/0014/A3 全部执行 → 项目、智能体树、触发器、会话历史、
   内置浏览器登录态、已配置的 API key 全部保留；computer-use 的手动停用状态保留；
   **CDN 装的插件缓存/数据目录迁到规范市场 id**（A3），商店页只有一个「官方」市场。
2. **≤v0.0.3 直升**：`.robinrun` 数据根、`robinrun_database_identity`、`robinrun-*` 分组、
   `robinrun-embedded-browser` 分区、`robinrun.json` 项目配置经代际链一步到位。
3. **全新安装**：无迁移动作。
4. **幂等**：多次启动全部 skip（A1/A0/A2/A3 二次执行零动作）。
5. **双目录并存**：A1/A0/A2 均不删除，目标让路；A3 目标已存在跳过。
6. **冻结区零回归**：v0.0.4/v0.0.5 账本（host 链与会话链）原样通过；
   `enc:v1:` 凭据密文继续可解（派生串冻结）。
7. **python 触发器**：迁移后首个触发重建 venv（解释器路径换位 → 指纹失配）并按台账重放依赖。
8. **旧会话渲染**：artifact 附件、文件快照、gen-UI 卡片可正常显示
   （`robindone-artifact://` 引用识别 + `window.robindone` 别名）；
   删除仍被其他会话引用的旧会话时，附件不误回收（引用回收扫描认三代 scheme）。
9. **界面偏好**：上一代 localStorage 键的偏好（主题/布局/草稿/MCP 启停）在新版首启后生效。
10. **项目级配置**：用户项目里的 `robindone.json` / `.robindone/config.json` / `.robindoneignore`
    继续生效（hooks 信任记录不失效）。

## 9. 已知限制

- 存量会话内容里的历史文本（工具输出、环境快照中的 `~/.robindone/...` 路径）不改写。
- 进度账本等处指向项目 `.robindone/` 目录的绝对路径链接在 A2 后悬空，由 master 原位维护时更新。
- 旧代缓存目录（内置插件的旧版本缓存、日志、`robinrun-*` 分区）原地保留占磁盘，可手动清理；
  A3 只搬「新版还会读」的部分（CDN 装的插件缓存、CDN 目录分片、插件数据目录）。
- `claude-plugins-official` 市场的记录与缓存不含品牌词，不受影响。
- 用户自建项目目录名里的品牌词（如 `RobinDoneOps`）不属于本次改名范围。
