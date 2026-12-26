# Stepvoke 事故说明与修复指引：worker 编制目录被品牌迁移「让路交换」

> 适用对象：macOS 用户，项目侧栏只剩「主智能体」和「用户代理」，所有 worker 消失；
> 项目根目录下同时存在 `.stepvoke` 和 `.stepvoke.conflict-179…` 两个文件夹。
> 修复由该机器上的 ZCode 或人工按本文逐步执行。**所有修改之前必须先完成第 2 步备份。**

---

## 0. 一句话结论

**worker 数据没有丢。** Stepvoke 的品牌目录迁移机制（RobinDone→Stepvoke 改名迁移 A2）在项目里同时发现新旧两代数据目录时，会把「现役目录」整个改名让路保留，把「旧目录」顶回正位。这位用户的项目里混入了一份陈旧的 `.robindone` 目录，某次重启时迁移触发，把他真实的 8 个 worker 目录（含 workers.json、触发器、计划）整体改名成了 `.stepvoke.conflict-179…`，把陈旧内容顶成了现役 `.stepvoke`——于是侧栏读到的编制是空的，worker 整段隐藏。

- **真实数据** = `.stepvoke.conflict-179…`（8 个 worker + workers.json + plans + triggers）
- **陈旧数据** = 现在的 `.stepvoke`（只有 1 个早期 worker 的残内容）
- **修复 = 把两者换回来**。会话、任务列表、组归属存在另一个数据库里，全程未受损，换回后自动挂接。

另外：当天早上的 `SQLite startup failed: startup_status_timeout` 报错是另一件独立的事（启动时存储准备 30 秒无响应，多为机器刚唤醒/磁盘忙导致的一次性卡顿），它本身没有损坏数据，只是诱发了「重启」，而重启触发了上面这次目录交换。

## 1. 背景机制（为什么会多出这个文件夹）

Stepvoke 前身叫 RobinDone（更早叫 RobinRun），项目内的数据目录随之经历 `.robinrun` → `.robindone` → `.stepvoke` 三代。软件启动时有一个兼容迁移：发现项目里有老一代目录（`.robindone` / `.robinrun`）就把它改名为 `.stepvoke` 接续使用。

当项目里**新旧两代目录并存**时（说明有老目录在升级后又被混了进来），软件无法判定谁是真的，按「数据永不删除」原则处理：

1. 现役 `.stepvoke` → 改名为 `.stepvoke.conflict-<毫秒时间戳>` 让路保留（**后缀数字 ÷ 1000 就是触发时刻**，可用 `date -r <数字÷1000>` 换算确认时间）；
2. 老目录 `.robindone` → 改名为 `.stepvoke` 顶成正位。

本次事故中第 2 步顶上来的是陈旧内容，所以看起来"worker 全没了"。

## 2. 修复前：先备份（必做）

**第 0 步：完全退出 Stepvoke。**
菜单栏 Stepvoke → 退出（⌘Q）。然后确认没有残留进程：

```bash
ps aux | grep -i stepvoke | grep -v grep
# 若有残留（如 stepvoke、Stepvoke Helper 等），逐个 kill：
# kill <PID>
```

**修复全程保持 Stepvoke 退出状态**，直到第 7 步。

**第 1 步：确认项目目录。**
即 Life Preview 项目所在的文件夹（可在 Stepvoke 里项目设置中看到主目录路径；下文用 `<项目目录>` 代替）。

**第 2 步：备份（必做，不要跳过）。**

```bash
cd "<项目目录>"
ls -lad .stepvoke* .robindone .robinrun 2>/dev/null   # 先看清楚现有条目，记录输出

BACKUP=~/Desktop/stepvoke-backup-$(date +%Y%m%d-%H%M%S)
mkdir -p "$BACKUP"
# 把项目根下所有 .stepvoke* 以及可能存在的 .robindone / .robinrun 全部备份
for d in .stepvoke .stepvoke.conflict-* .stepvoke.stale-* .robindone .robinrun; do
  [ -e "$d" ] && cp -R "$d" "$BACKUP/"
done
ls -la "$BACKUP"   # 确认备份完整
```

> 如果项目根下还发现了 `.robindone` 或 `.robinrun`，先**停止操作**，把上面 `ls` 的输出发回给 Stepvoke 方确认后再继续（说明存在会再次触发交换的源头，处理顺序需要调整）。

## 3. 核对：确认哪份是真数据（必做）

对两份目录分别执行，对比输出的 worker 数量和 id：

```bash
cd "<项目目录>"
for d in .stepvoke .stepvoke.conflict-*; do
  echo "=== $d ==="
  python3 -c "
import json,sys
d=json.load(open(sys.argv[1]))
print('version:', d.get('version'))
for w in d['workers']:
    print(w['id'], w['status'], w['name'])
" "$d/agents/workers.json" 2>&1
done
```

判定标准：**列出全部 8 个 worker（wkr-2c9e12d3、wkr-5133eeb7、wkr-59d894f8、wkr-701bbf2b、wkr-b9a2712b、wkr-d1c7447f、wkr-e226c09d、wkr-f6052bd5 等）的那一份就是真实数据**，应该位于 `.stepvoke.conflict-179…` 中；只列出 0~1 个 worker 的那份是陈旧数据。

同时核对触发器目录也随真数据走：

```bash
ls ".stepvoke.conflict-179…/triggers"   # 应有注册表与脚本等真实内容
ls ".stepvoke/triggers"                  # 对比，应明显更旧/更少
```

**如果核对结果与上述预期不符**（例如 conflict 目录里 workers.json 反而是空的、或存在多个 conflict 代），停止操作，把两份输出发回来再定。

## 4. 执行换回

```bash
cd "<项目目录>"

# 1) 现役的陈旧目录改名留证（不删除）
mv .stepvoke .stepvoke.stale-legacy

# 2) 真实数据顶回正位（把目录名替换成第 3 步确认的那个 conflict 目录全名）
mv ".stepvoke.conflict-179…" .stepvoke

# 3) 终态检查：项目根下应当恰好有一个 .stepvoke（真实数据）+ 一个 .stepvoke.stale-legacy（留证）
ls -lad .stepvoke* .robindone .robinrun 2>/dev/null
```

注意：

- `agents/` 下除 `wkr-*` 外的目录（如 `master/`）不影响本次恢复，无需处理；
- **不要**删除 `.stepvoke.stale-legacy`，保留待甄别；
- **不要**手工编辑 workers.json（尤其不要改 worker 的 id）。

## 5. 检查用户主目录的数据根（只检查，勿自行改动）

同名机制也作用于 `~` 下的数据根。执行：

```bash
ls -ad ~/.stepvoke.conflict-* ~/.robindone ~/.robinrun 2>/dev/null
```

- **无输出** = 数据根正常，继续第 6 步；
- **有输出** = 先停止，把输出发回来再定（数据根涉及凭据与会话库，处理方式需要单独确认，不要照搬第 4 步）。

## 6. 重启 Stepvoke 并验收

启动 Stepvoke，进入 Life Preview 项目，逐项核对：

- [ ] 侧栏出现全部 8 个 worker（名字与第 3 步 workers.json 输出一致）
- [ ] 每个 worker 展开后历史会话都在（数量与事发前一致）
- [ ] 主智能体会话 37 条不变；用户代理不受影响
- [ ] 侧栏「触发器文件夹」内容恢复（真实触发器注册表回来了）
- [ ] 运营面板 / 环境变量 / 消息总览正常打开

原理：任务列表与会话归属存在另一个数据库中（组 id 为 `stepvoke-worker-<workerId>`），换回的目录里 worker id 与之一一对应，启动后自动重新挂接，历史会话一条不丢。

## 7. 禁止事项（修复期间及修复后）

1. **不要让主智能体用 ManageWorkers 重建 worker**——那会生成新的随机 id，与旧会话组对不上，旧 worker 的历史会话将永远不再显示。若已误做，停止并联系 Stepvoke 方；
2. 不要删除 `.stepvoke.conflict-*` 与 `.stepvoke.stale-legacy`；
3. 不要把别的项目文件夹（尤其是旧版 RobinDone 时期备份的项目）整目录拷进当前项目——**这正是本次事故最可能的源头**，老目录里的 `.robindone` 会再次触发交换；
4. 修复后如需清理，把 `.stepvoke.stale-legacy` 移出项目目录归档即可，不要留在项目根下以非标准名字之外的任何 `.robindone` / `.robinrun` 名字存在。

## 8. 若修复后仍有问题

收集以下信息发回 Stepvoke 方：

```bash
cd "<项目目录>"
ls -lad .stepvoke* .robindone .robinrun 2>/dev/null
python3 -m json.tool .stepvoke/agents/workers.json
ls .stepvoke/agents/
```

以及 Stepvoke 中的现象截图（侧栏、进入 worker 后的报错）。

---

## 附：给 Stepvoke 开发方的记录（Mac 侧人员可忽略）

- 机制正身：`packages/services/src/project-storage/brand-project-dirs.ts`（A2 conflict 让路分支，`<新>.conflict-${Date.now()}`）；调用点 `packages/desktop/src/host/database-startup/hostDatabaseStartup.ts:93`，每次启动、tasks-index 就绪后执行，无"已迁移"台账。
- 事故链：项目在 Stepvoke 时代运行并积累 8 worker 后，项目根重新出现 `.robindone`（来源待用户确认：旧备份恢复/整目录拷贝混入/回装老版本）→ 事发晨重启触发 conflict 分支 → 真数据让路、陈旧目录上位 → `useWorkers` 读陈旧注册表按空编制渲染 → 「停用即隐藏」整段隐藏 worker（数据保留，仅不渲染）。
- 加固建议（待排期）：① A2 首次迁移后落标记文件，之后对该 root 跳过，stray legacy 目录 inert；② conflict 分支比较两侧 workers.json/triggers 新鲜度后再定权威，不盲目尊 legacy；③ `conflicts>0` 时经通知中心/侧栏横幅向用户显式暴露，而非仅 console warn。
