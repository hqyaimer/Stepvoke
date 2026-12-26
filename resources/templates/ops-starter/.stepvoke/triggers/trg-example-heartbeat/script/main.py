"""示例采集脚本（scheduled 定时执行模式）。

引擎每趟到点 spawn 本脚本：采集 → `stepvoke.emit(...)` → exit 0（状态保持 active）。
依赖 EXAMPLE_API_KEY 已在注册表 config.envKeys 声明——「声明即契约」：只有声明的 key
会注入本进程 env；未填写时触发器呈「不可用」，补值后引擎自动恢复。

把下面的占位逻辑替换成真实采集（HTTP 拉取/页面抓取），上报结构保持
{"summary": str, "collectedAt": str, ...} 以满足注册表 contract.requiredFields。
"""

from datetime import datetime, timezone

import stepvoke


def collect() -> dict:
    # 占位采集：真实场景在此请求目标平台/接口（API key 从环境变量读取，不写死）。
    return {
        "summary": "示例采集完成（占位数据，请替换 collect() 为真实采集逻辑）",
        "items": [],
    }


def main() -> None:
    data = collect()
    stepvoke.emit(
        "collection.completed",
        {
            **data,
            "collectedAt": datetime.now(timezone.utc).isoformat(),
        },
    )


main()
