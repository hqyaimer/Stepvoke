# project-templates — 模块契约（项目模板）

## 不变量

1. **模板 = 完整复制一个项目**（specs/project-templates.md §0 裁决 1）：worker 编制、
   触发器与脚本、状态文件骨架、项目文件随模板走；会话不在（会话在数据根
   tasks-index.sqlite）、环境变量值不在（清单只带声明，值全剥——不漏密）。
2. **清单是唯一校验收口**：`projectTemplateManifestSchema`（strict，未知键拒绝）；
   id kebab-case 且同安装目录名；`schemaVersion` 只认 1。坏清单报错不静默
   （导入失败如实呈现），坏目录（无清单）在列表面跳过不毁整表。
3. **内置不可覆盖不可删**：`builtIn: true` 的模板 id 用户导入时拒绝覆盖；删除面双根
   查证（内置根命中拒绝；两根皆无报「未安装」——不静默成功）。
4. **zip 解包安全纪律**（对齐 cloud-content）：路径穿越/保留名/加密位拒绝、条目数与
   展开总量限额、单根目录展平。
5. **运行时状态不进模板**：`.git/`、`.stepvoke/worktrees/`、触发器 `log/`+`state.json`、
   worker `tmp/` 在导入清洗、实例化复制与导出复制时剥除（specs §1 排除规则，同一份代码
   `isRuntimeStateRelativePath`）；导出额外剥 `node_modules/`（specs §9.1）。
6. **导出产物是分发面，必须独立干净**（specs §9）：zip 带清单与顶层 `<id>/` 目录，可直接
   回流 `importFromZip`；直接导出不做敏感信息检查（智能导出走 master 会话
   `/project-export`，env 声明由 UI 从 project-env 表派生传入，值不出库）。
7. **职责分界**：模板服务只管模板域——项目注册（saveProject）与 env 声明写入
   （project-env 服务）由 UI 实例化链完成，模块互不越界（导出的 env 声明同理由 UI 派生传入）。

## 词表

`stepvoke.template.json`（清单文件名）、`schemaVersion/id/name/description/version/
builtIn/envVarDeclarations`、安装根 `<数据根>/templates/<id>/`、内置根
`<resourcesPath>/templates/`（dev 回退仓库 `resources/templates/`）。

## 消费方

模板服务（services）、设置页模板分区 + 新建项目选模板（ui）。触发器引擎消费实例化
产物的注册表（归 trigger-system）；env 声明落表归 project-env。
