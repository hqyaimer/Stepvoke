# agent-files

共享面文件登记表协议：合伙人制多管理节点下，把项目内规则/进度/知识库等共享面文件登记成
中央目录（manifest）的唯一事实源。设计正身 `specs/partner-agents.md` §6/§7（2026-12-13
定稿，同日批 5 首阶段落地），AGENTS.md 索引行是其概要投影。

定位红线：**登记表是目录不是存储**——只存文件相对路径与元数据，永不存文件内容（用户裁决）；
「登记表是目录不是门禁」，单盘世界的可见性只是提示词契约与读面过滤（防误触非安全边界），
将来「只允许下载已授权文件」的强制力在隔离环境分发服务层。与 `project_env_vars`（0013）
同构：中央库按项目分桶、内容在别处。

本模块提供：rel_path 归一化与唯一校验收口（范围 = 项目根 `AGENTS.md` + `.stepvoke/**`，
不扫全仓库）、类别按路径自动归类（`classifyAgentFileKind`）、条目与修改人 zod schema
（strict）、可见性并集口径（`computeVisiblePersons`：创建人 ∪ 全部历史修改人 ∪
allowed_users；字段空 = 默认全部修改人可见，回落不 fail-closed——用户裁决）、writer
词表（user / master / worker:<id> / partner:<personId>）与对账周期缺省 cron。

边界：services 侧（`packages/services/src/agent-files`）持有登记服务（0015 迁移两表、
可见性读面、对账机械步骤、水位文件）；contracts/core 工具面（ManageAgentFiles 六动作 +
AgentFilesRuntimePort 反向端口 + Write/Edit 落盘 hook 主路径）与 ui 设置页分管配置消费
本词表。对账轮触发器引擎侧归 trigger-system 模块；分管身份与路由归 multi-user principal
链。消费方不得绕过 `validateAgentFileRelPath` 自行处理路径（大小写/分隔符/逃逸判定只有
这一个收口），不得把登记表当存储读写文件内容。
