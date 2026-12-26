# 触发器说明（模板预置）

- 示例采集（trg-example-heartbeat）：scheduled 定时执行，每 60 分钟一趟，采集结果
  直投主智能体（direct）。依赖 `EXAMPLE_API_KEY`（环境变量表填写后自动恢复运行）。
  脚本在 `trg-example-heartbeat/script/main.py`，替换 `collect()` 为真实采集逻辑。
- 新触发器一律经 ManageTriggers 创建（不要手改 triggers.json）。
