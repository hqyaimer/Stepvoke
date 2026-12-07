# project-env — 模块契约（项目环境变量表）

## 不变量

1. **声明即契约**（specs/project-env-vars.md §4）：触发器脚本只消费注册表条目 `envKeys`
   声明的 key——未声明 = 不注入、不受变更扰动、不参与可用性判定；声明不要求变量已存在
   （先声明后填值是标准流）。
2. **key 唯一收口**：`validateProjectEnvKey`（trim + 大写归一 → pattern → `ROBINDONE_`
   前缀与保留名拒绝）。写入侧强制，工具面输入同源；调用方不得自行归一化。
3. **值不出系统**：变量值（明文或密文）不进日志、审计、广播 payload、快照投影；
   `onChanged` 只携带 key 名与工作区路径。
4. **机密加密在存储层**：isSecret 值以 `enc:v1:` cipher 字段级加密落列；服务列表/解析面
   一律返回明文（2026-12-03 裁决 2：机密值可读可写），UI 掩码是显示层行为。
5. **有效性判定**：行存在 ∧ enabled ∧ 值非空；不满足 → `missingKeys`（触发器「不可用」
   派生态）。解密失败按缺失收口（不可用可见优于日志刷屏）。
6. **存储分家**：中央库 `project_env_vars`（0013 迁移，按 project_id 分桶）——不落项目
   目录、不进模板包（不以文件存储裁决）；项目彻底删除清桶（purge 流程挂钩）。

## 消费面

- services/project-env：repo（懒连接）+ 服务（校验/加密/merge/onChanged）；统一以
  workspacePath 寻址（workspace→projectId 经注入解析器换算）
- robindone-protocol：CLI↔Host 反向端口（projectEnv/list|set|delete）
- robindone-cli contracts/core：ManageProjectEnv 工具（任意智能体可用；机密值可读可写）
- packages/ui：项目侧栏「环境变量」弹窗（掩码 + 眼睛切换 + 增删改/启停 + 删除确认）
- 触发器引擎（trigger-system 模块侧）：resolveProjectEnv 注入、envKeys 门控（spawn/双门）、
  快照 `missingEnvKeysByTrigger` 投影、变更防抖重启
