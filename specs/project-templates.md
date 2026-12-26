# 项目模板（0.0.8 批 3）

**状态**：设计定稿 + 实现落地（2026-12-18）。先 spec 后代码；本文件是正身。

## 0. 裁决记录

1. **模板 = 完整复制一个项目**（2026-12-18 用户裁决）：worker 编制（`.stepvoke/agents/workers.json` + `<id>/` 状态骨架）、触发器配置与脚本（`.stepvoke/triggers/`）、状态文件与知识库骨架、项目根 AGENTS.md 与项目文件全部随模板走；**只有会话不在**（会话在数据根 tasks-index.sqlite，天然不随目录复制）且**环境变量留待填写**。用户原话：「可以理解为完全复制了一个项目，只是没有会话且环境变量不同，用户使用时只需要补充环境变量就可以跑起来」。
2. **入口形态**（同日裁决）：新建项目时选模板（`ProjectEditor` 流程顶部「从模板创建」）；设置页「项目模板」分区承载模板的导入/删除管理。设置页模板**不**应用到已存在项目（导出/应用到存量项目后置）。
3. **来源三档**：系统内置（随包 zip）、zip 包导入、git 仓库拉取（`git clone --depth 1`；依赖系统 git，与 worktree 服务同依赖，§8.1 MinGit 随包方案落地前 Windows 需自备 git）。
4. **环境变量声明即契约兑现**（`specs/project-env-vars.md` §169 预留的对接）：模板清单只带声明（key/description/isSecret），**值全剥**——导入/实例化时把声明写入新项目的环境变量表（值空、启用），触发器 `envKeys` 命中缺值自动呈现现有「不可用/待填写」派生态，用户补值后引擎自动拉起。模板脚本可分发不漏密。

## 1. 模板包形态

```
<模板包根>/
  stepvoke.template.json        # 清单（必需；实例化时跳过不落盘）
  AGENTS.md                     # 项目根 AGENTS.md（建议）
  .stepvoke/
    agents/
      workers.json              # worker 编制（key = wkr-*）
      <wkr-id>/                 # 状态目录骨架（AGENTS.md/define.md/plan/knowledge…）
    triggers/
      registry.json             # 触发器注册表（可含 script/ 目录）
      <trg-id>/
        …
  <项目文件…>
```

**清单 schema**（shared `projectTemplatesManifestSchema`，strict）：

> **description 口径（2026-12-20 用户裁决）**：写「这个模板是做什么的、能用于哪些场景」，
> **不写编制/架构明细**——worker 编制已由列表卡片与创建项目选择器的 workers chip 行承载
> （§4），描述里再罗列编制属重复且不直观。

```jsonc
{
  "schemaVersion": 1,
  "id": "ops-starter",            // kebab-case，模板安装目录名；git 导入时缺省取仓库名
  "name": "通用运营模板",
  "description": "master + 开发 + 运营 编制与示例定时触发器",
  "version": "1.0.0",
  "builtIn": false,               // 内置模板由安装器覆写为 true（用户导入恒 false）
  "envVarDeclarations": [         // 可选；key 归一化复用 project-env 规则
    { "key": "API_KEY", "description": "平台 API 密钥", "isSecret": true }
  ]
}
```

**排除规则**（导入 git 源与 zip 校验时执行）：`stepvoke.template.json` 之外，`.git/`、`.stepvoke/triggers/*/log/`、`.stepvoke/triggers/*/state.json`、`.stepvoke/triggers/state/`〔引擎运行时状态整目录：python venv `python-env/`、sessions.json、浏览器运行时状态；2026-12-23 导出真机对比补——直接导出曾带 972 文件/12MB 的 venv，master 智能导出判对剥掉，两模式包体积差异即此〕、`.stepvoke/agents/*/tmp/`、`.stepvoke/worktrees/` 不进安装目录（运行时状态；模板只带骨架与配置）。

## 2. 存储

- 安装位置：`<品牌数据根>/templates/<id>/`（即 `<homedir>/.stepvoke/templates/`，paths.ts `getStepvokeDataRootDir()` 约定；随品牌代际迁移天然生效）。目录即模板内容 + 清单。
  - **坑（2026-12-20 真机首验）**：首版实现把缺省根拼成 `<homedir>/templates`——撞上 Windows 已知特殊文件夹 `%USERPROFILE%\Templates`（本机实测带 `Everyone:(DENY)(RD)` ACL，Node `opendir` 直接 `EPERM`），表现为导入成功（写不需要列目录）但列表永远静默为空。纪律：**凡 `<homedir>` 直拼一级目录的存储位置都必须走 `.stepvoke` 品牌根**，不得裸用 homedir 一级子目录；目录列举失败必须留痕，不得静默返回空。
- 内置模板：仓库 `resources/templates/<id>/`（源目录，直接维护，不走 zip）→ 构建期整树进 `resources/templates/`（electron-builder extraResources，同 config/default.json 模式）。运行时解析：desktop main 经 `resolveBuiltinTemplatesRoot()` 注入 host（生产 `process.resourcesPath/templates/`，dev 仓库 `resources/templates/`——dev 的 Electron utility 进程 `resourcesPath` 指向 electron dist，不能直读）；服务侧缺省解析按存在性择优兜底。内置只读（不可删除/覆盖；`builtIn: true`）。
- 用户导入：同目录 `builtIn: false`，可删除。同 id 再导入 = 覆盖（内置 id 拒绝覆盖）。

## 3. 服务面（host 新受管模块 `project-templates`）

`packages/services/src/project-templates/`：

- `listTemplates(): Promise<InstalledTemplate[]>`——内置 + 用户，读各目录清单；坏清单跳过并记日志（不让一个坏包毁掉列表）。每条随带 `workers` 预览：从模板目录 `.stepvoke/agents/workers.json` 派生（单一事实源，manifest 不重复声明防双源漂移；只取 active、fail-soft——缺失/坏 JSON 不带字段，UI 隐藏 workers 行）。
- `importFromZip({ zipPath }): Promise<InstalledTemplate>`——解包（yazl/yauzl 已在依赖树，反馈日志压缩链路引入过）→ 找清单 → 校验 schema → 排除规则清洗 → 落 `templates/<id>/`。缺清单/坏 schema 报错（不静默）。
- `importFromGit({ url, ref? }): Promise<InstalledTemplate>`——`git clone --depth 1 [<ref>] <url> <tmp>` → 同上校验清洗 → 落盘 → 删 tmp。清单缺省 id 取仓库名 kebab-case。clone 失败原样抛错（网络/认证问题如实呈现）。
- `removeTemplate({ id })`——用户模板删目录；内置 id 报错。
- `instantiateToDirectory({ templateId, targetDir }): Promise<TemplateManifest>`——把模板内容复制进目标目录（清单跳过；已存在文件跳过不覆盖——目标目录非空时由 UI 前置确认）→ 返回清单（UI 据此拿 envVarDeclarations 做下一步）。**不做项目注册**（saveProject 仍走 UI 既有链）与环境变量写入（UI 拿清单后经既有 `projectEnvService.setVar` 逐条写入值空声明）——职责分界：模板服务只管模板域。

UI 实例化全链（`ProjectEditor` 新建流程）：

1. 用户选模板 + 选目录；
2. `instantiateToDirectory`；
3. 既有 `saveProject`（roots=[targetDir]）；
4. `projectEnvService.setVar`（声明 → 值空、enabled、description/isSecret 随清单、`updatedBy: 'user'`）；
5. 打开项目。触发器由引擎 5s 轮询自动挂载（envKeys 缺值 → 「不可用」徽章 + 待填写行，现成行为零改动）。

worker 编制零特殊处理：`workers.json` 随目录复制，侧栏 worker 组是确定性 id 投影（`stepvoke-worker-<workerId>`），首次读取自动物化。

## 4. UI

- **设置页新分区「项目模板」**（`settingsPageConfig.ts` 注册 `templates` 分区，basics 组；桌面/本机可用）：列表卡（名称/描述/版本/来源徽章〔内置/导入〕/描述下方 worker 编制 chip 行〔Bot 图标 + 名，tooltip 出职责；2026-12-20 用户裁决加，master 恒有不列〕/env 声明数）+ 操作（导入 zip〔platform.selectFile〕/从 git 导入〔URL 弹窗〕/删除〔仅用户模板，确认弹窗〕）。
- **新建项目选模板**（`ProjectEditor` / `ProjectCreation` 顶部）：「空白项目」（缺省）+ 模板卡片单选（服务缺席/列表空时整块隐藏——零回归）。选中模板后下拉下方展示该模板描述 + worker 编制 chip 行（同上数据源；不再叠加通用 pickHint 文案——描述与编制已足够，2026-12-20 用户裁决）；空白项不展示附加信息。选中模板才允许提交（空白照旧）；目录选择复用既有 browse 链。

## 5. 通道与装配

- `ServiceChannels.ProjectTemplates = "project-templates"`；`accessor.ts`/`remoteServiceAccess.ts` 可选条目（旧 wire 缺席时 UI 隐藏入口，同 project-env 先例）；`node.ts` 注册。
- `builtinTemplatesRoot` 由 desktop main 解析并经 `HostInitMessage` 注入 host → `createLocalServices`（同 `stepvokeBuiltinProviderConfigFilePath` 的「Main 独知物理路径」注入模式）；host/services 不感知 Electron 安装布局。
- **手机远控不进 allowlist**（`windowHostAttachmentRpcPolicy.ts` 不加）：模板管理是本机管理面，fail-closed 即设计行为。
- architecture-policy.yaml 新模块 `project-templates`（roots：shared/services/ui 三段 + 工件三件套）。

## 6. 内置模板

随包 2 个（内容实现时起草，后续可增）：

1. **最小骨架**（`minimal`）：AGENTS.md 骨架 + 空 workers.json + 空触发器注册表。用于「只想要目录约定」的用户。
2. **通用运营**（`ops-starter`）：master/开发/运营 三编制（define.md 齐备）+ 状态目录骨架 + 一个示例 scheduled 触发器（cron 采集占位脚本，envKeys 声明示例 `EXAMPLE_API_KEY`）。

## 7. 验收场景

1. 设置页列表显示 2 个内置模板；zip 导入后出现在列表（来源=导入）。
2. git URL 导入：合法仓库落盘；坏 URL/无清单仓库报错文案可读。
3. 新建项目选「通用运营」模板 → 项目创建 → 侧栏出现三 worker 组；环境变量表出现「待填写」行（EXAMPLE_API_KEY）；触发器文件夹出现示例触发器（不可用徽章）；补值后触发器拉起。
4. 删除用户模板成功；内置模板删除按钮缺席/服务层拒绝。
5. 从模板创建的项目不含任何会话（新项目自然无会话）。
6. 手机远控：模板分区入口不出现（fail-closed）。

## 8. 后置（不在本批）

- ~~从现有项目**导出**模板（含 env 声明清单生成——导出剥值）~~（**已转正 §9**，2026-12-22；`specs/project-env-vars.md` §171 的另一半就此兑现）。
- 模板市场 / 在线分发（依赖 StepvokeCloud）。
- 模板更新（版本比对 + 增量覆盖）。
- Windows MinGit 随包（`specs/multi-user.md` §8.1 同一依赖，届时统一解决 git 缺失引导）。

## 9. 导出为模板（2026-12-22）

从现有项目导出模板 zip——§8 第一条与 `specs/project-env-vars.md` §171 的正式对接。**两模式分工**（用户裁决）：直接导出程序化、智能导出才动用 master。

### 9.0 裁决

1. **直接导出**：host 服务纯程序化——复制 + 排除规则剔除 + 清单生成 + zip，秒级零 token；**不做任何敏感信息检查**（UI 文案明示）。适合自己换机复用、快速备份成模板。
2. **智能导出**：创建 master 会话执行内置命令 `/project-export`（也可在 master 会话手动触发）：master 用 shell 复制 → 指挥**一个** subagent 裁剪敏感信息 → 生成清单 → zip → 向用户报告路径与裁剪清单。慢、烧 token，适合分享给他人。
3. **UI 单入口**：项目行/智能体页头部菜单「导出为模板…」→ 弹窗两张选项卡（直接导出=推荐/快，注明「不检查敏感信息」；智能导出=master 裁剪，适合分享）。产物统一落 `<数据根>/exports/`，完成后报路径。
4. **建议时序：zip 先出、建议后给**——master 打包完成即报告路径，环境变量转换建议随报告附送（用户采纳后改的是原项目，需要时重导）；打包不阻塞等用户确认（避免会话挂待回复义务中断后产物未落盘）。
5. **裁剪纪律**：只裁剪明确敏感信息（API key/token/password/cookie/登录态/内嵌凭据的 URL），不确定的不动、报告待 master 汇总——**不揣测用户想法**；subagent 向 master 只报「文件 + 位置 + 类别/用途」，**不回传密钥原文**（防密钥进会话 transcript 落库）；二进制/媒体文件跳过。
6. **worker 组 id 补项目维度**（2026-12-23 真机目验追加裁决）：旧形状 `stepvoke-worker-<workerId>` 无项目维度，建立在「wkr-id 全局唯一」假设上——模板按设计原样带过 worker id，实例项目物化时撞源项目同 id 组被「结构已有同 id 同名 → 跳过写」守卫静默吞掉（真机：rdtest 只有主智能体组）。组 id 改 `stepvoke-worker-<projectId>-<workerId>`（mainAgent/partner 组既有模式对齐），0017 迁移改写存量三表；**worker 本体 id 不变**——模板脚本里 wkr-id 寻址引用不受影响。反解 `workerIdFromWorkerGroupId` 用尾段 `wkr-` 锚点兼容新旧形状；头像染色等只有 workerId 的面经 `workerGroupColorKey` 别名键查色表。

### 9.1 直接导出（服务面 `exportProjectToZip`）

- 复制复用 `copyTreeFiltered`（排除规则与导入**同一份代码**，§1：`.git/`、`.stepvoke/worktrees/`、触发器 `log/`+`state.json`、worker `tmp/`），额外跳过 `node_modules/`（导出特有——导入侧无此规则，模板不会带装依赖）。
- 清单由参数生成：id = 源目录名 kebab 化、name = projectName；**不带 `description`**（机械复制无归纳语义，模板卡简介归智能导出，§9.2）；`envVarDeclarations` 由 UI 从 `projectEnvService.listVars` 派生**只含 key/description/isSecret** 的声明传入（值不出库，职责分界同实例化链）。
- zip 条目带顶层 `<id>/` 目录（用户解压体验；导入侧单根展平天然兼容）→ `<数据根>/exports/<id>-<YYYYMMDD-HHmmss>.zip`，staging 用完即删。产物可直回流 `importFromZip`。

### 9.2 智能导出（/project-export 命令契约）

内置提示命令（`bootstrap/src/builtin-prompt-command.ts`，与 /init、/sync 同机制，master 会话内手动输入同链路）。命令正文**内嵌排除清单**（静态文本无法引用 services 常量——**改 services 排除规则须同步改命令正文**，防漂移注记入两处）。流程固定：复制（shell，排除清单）→ subagent 裁剪（grep 模式定位、占位符替换、**触发器脚本裁剪同步补 registry `envKeys`**）→ 清单生成（ManageProjectEnv list → 声明剥值 + 裁剪新增；**清单必带 `description` 简介**——1-2 句模板卡介绍〔模板做什么 + 自带什么编制/触发器/env 声明待填〕，取材项目 AGENTS.md/README 自述、不含敏感值。2026-12-24 真机目验补：首版命令漏简介，master 导出的模板卡无简介行）→ zip（顶层 `<id>/` 目录）→ 清理 staging → 报告（路径 + 裁剪清单 + env 建议 + 「模板不含会话与 env 值」提醒）。简介只归智能导出：直接导出是机械复制无归纳语义，清单不带 description（§9.1）。

### 9.3 入口与门控

菜单项仅**机主 + 桌面 + 本地项目**（hostId=local）可见（导出读的是本机目录，远程项目无产物语义；成员远控 fail-closed 同模板分区先例）。智能导出经既有 `onCreateTask` 链携 `initialPrompt="/project-export"` + `targetWorkspace={workspacePath: 项目主 root}` **预填草稿不自动发送**（全应用新建入口同一语义，用户确认后发送）；taskGroupId 缺省落主智能体组（`startDraftInWorkspace` 既有行为）。

### 9.4 验收场景

1. 直接导出：zip 生成于 `<数据根>/exports/`、路径报出；排除项（`.git`/`node_modules`/运行时状态）不在包内；清单声明与项目 env 表一致且无值。
2. 导出包回流：`importFromZip` 导入成功 → 新建项目选该模板 → env「待填写」行出现 → 补值可跑。
3. 智能导出：按钮 → 主智能体草稿预填 `/project-export` → 发送后 master 走固定流程 → 报告含路径 + 裁剪清单（无明文）+ env 建议；清单带 `description` 简介（模板卡有简介行）；master 会话手动输入 `/project-export` 同链路。
4. 门控：成员远控侧菜单无此项；远程项目无此项。
