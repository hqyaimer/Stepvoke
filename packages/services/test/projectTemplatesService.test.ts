import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createProjectTemplatesService } from "#src/project-templates/projectTemplatesService.js";
import { setDataBaseDir } from "#src/paths.js";

/**
 * 项目模板服务测试（0.0.8 批 3，specs/project-templates.md）：
 * 列表/zip 导入/删除/实例化/直接导出（§9）的核心语义与排除规则。
 */

const MANIFEST = {
  schemaVersion: 1 as const,
  id: "test-tpl",
  name: "测试模板",
  description: "测试用",
  version: "1.0.0",
};

/** 本文件全部测试的临时目录清理链（模块级——makeZip 也要登记）。 */
const cleanup: string[] = [];

async function makeZip(): Promise<string> {
  // 用 yauzl 同族的 yazl（依赖树已有）打最小 zip；单文件 + 目录结构。
  const yazl = await import("yazl");
  const zipfile = new yazl.ZipFile();
  zipfile.addBuffer(
    Buffer.from(JSON.stringify(MANIFEST)),
    "tpl/stepvoke.template.json",
  );
  zipfile.addBuffer(Buffer.from("# 项目\n"), "tpl/AGENTS.md");
  zipfile.addBuffer(
    Buffer.from(
      JSON.stringify({
        version: 1,
        workers: [
          {
            id: "wkr-demo",
            name: "演示 worker",
            description: "模板预览用的示例编制（含一段较长的职责说明文本）",
            status: "active",
            createdAt: "2026-12-20T00:00:00.000Z",
            updatedAt: "2026-12-20T00:00:00.000Z",
          },
          {
            id: "wkr-retired",
            name: "已停用",
            description: "停用条目不出现在预览里",
            status: "deactivated",
            createdAt: "2026-12-20T00:00:00.000Z",
            updatedAt: "2026-12-20T00:00:00.000Z",
          },
        ],
      }),
    ),
    "tpl/.stepvoke/agents/workers.json",
  );
  // 运行时状态：必须被导入清洗剥掉。
  zipfile.addBuffer(Buffer.from("log"), "tpl/.stepvoke/triggers/trg-x/log/audit.jsonl");
  zipfile.addBuffer(Buffer.from("{}"), "tpl/.stepvoke/triggers/trg-x/state.json");
  zipfile.addBuffer(Buffer.from("tmp"), "tpl/.stepvoke/agents/wkr-x/tmp/junk.txt");

  const chunks: Buffer[] = [];
  zipfile.outputStream.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolve) => zipfile.outputStream.on("end", resolve));
  zipfile.end();
  await done;
  const zipDir = await mkdtemp(join(tmpdir(), "tpl-zip-"));
  cleanup.push(zipDir);
  const zipPath = join(zipDir, "tpl.zip");
  await writeFile(zipPath, Buffer.concat(chunks));
  return zipPath;
}

describe("ProjectTemplatesService", () => {
  const track = (dir: string) => {
    cleanup.push(dir);
    return dir;
  };

  beforeEach(() => {
    cleanup.length = 0;
  });

  afterEach(async () => {
    await Promise.all(cleanup.map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it("zip 导入：展平单根目录 + 剥清单 + 清洗运行时状态", async () => {
    const dataRoot = track(await mkdtemp(join(tmpdir(), "tpl-data-")));
    const service = createProjectTemplatesService({ dataBaseDir: dataRoot });
    const zipPath = await makeZip();
    const installed = await service.importFromZip({ zipPath });
    expect(installed.manifest.id).toBe("test-tpl");
    expect(installed.manifest.builtIn).toBe(false);
    // 单根目录已展平：AGENTS.md 直接在安装目录下。
    const agents = await readFile(join(dataRoot, "templates", "test-tpl", "AGENTS.md"), "utf8");
    expect(agents).toContain("项目");
    // 清单随内容落安装目录（specs §2「目录即模板内容 + 清单」——列表/实例化的读取源）。
    const installedManifest = await readFile(
      join(dataRoot, "templates", "test-tpl", "stepvoke.template.json"),
      "utf8",
    );
    expect(JSON.parse(installedManifest)).toMatchObject({ id: "test-tpl" });
    // 运行时状态被清洗。
    await expect(
      readFile(join(dataRoot, "templates", "test-tpl", ".stepvoke", "triggers", "trg-x", "log", "audit.jsonl")),
    ).rejects.toThrow();
    await expect(
      readFile(join(dataRoot, "templates", "test-tpl", ".stepvoke", "triggers", "trg-x", "state.json")),
    ).rejects.toThrow();
    await expect(
      readFile(join(dataRoot, "templates", "test-tpl", ".stepvoke", "agents", "wkr-x", "tmp", "junk.txt")),
    ).rejects.toThrow();
    // 编制保留。
    const roster = await readFile(
      join(dataRoot, "templates", "test-tpl", ".stepvoke", "agents", "workers.json"),
      "utf8",
    );
    expect(roster).toContain('"wkr-demo"');
    // workers 预览：listTemplates 从安装目录 workers.json 派生（只取 active）。
    const list = await service.listTemplates();
    const installedItem = list.find((item) => item.manifest.id === "test-tpl");
    expect(installedItem?.workers).toEqual([
      { name: "演示 worker", description: "模板预览用的示例编制（含一段较长的职责说明文本）" },
    ]);
  });

  it("workers.json 坏 JSON：列表 fail-soft（无 workers 字段，不炸主链路）", async () => {
    const dataRoot = track(await mkdtemp(join(tmpdir(), "tpl-data-")));
    const service = createProjectTemplatesService({ dataBaseDir: dataRoot });
    // 先正常导入，再把安装目录里的 workers.json 写坏（模拟坏包/手工改动）。
    await service.importFromZip({ zipPath: await makeZip() });
    await writeFile(
      join(dataRoot, "templates", "test-tpl", ".stepvoke", "agents", "workers.json"),
      "{broken",
    );
    const list = await service.listTemplates();
    const installed = list.find((item) => item.manifest.id === "test-tpl");
    expect(installed?.manifest.id).toBe("test-tpl");
    expect(installed?.workers).toBeUndefined();
  });

  it("列表合并内置与用户；内置不可删除", async () => {
    const dataRoot = track(await mkdtemp(join(tmpdir(), "tpl-data-")));
    const builtinRoot = track(await mkdtemp(join(tmpdir(), "tpl-builtin-")));
    const service = createProjectTemplatesService({ dataBaseDir: dataRoot, builtinTemplatesRoot: builtinRoot });
    await mkdir(join(builtinRoot, "builtin-tpl"), { recursive: true });
    await writeFile(
      join(builtinRoot, "builtin-tpl", "stepvoke.template.json"),
      JSON.stringify({ ...MANIFEST, id: "builtin-tpl", builtIn: true }),
    );
    await service.importFromZip({ zipPath: await makeZip() });
    const list = await service.listTemplates();
    expect(list.map((item) => item.manifest.id).sort()).toEqual(["builtin-tpl", "test-tpl"]);
    const builtin = list.find((item) => item.manifest.id === "builtin-tpl");
    expect(builtin?.manifest.builtIn).toBe(true);
    await expect(service.removeTemplate({ id: "builtin-tpl" })).rejects.toThrow(/内置模板不允许删除/);
    await service.removeTemplate({ id: "test-tpl" });
    expect((await service.listTemplates()).map((item) => item.manifest.id)).toEqual(["builtin-tpl"]);
  });

  it("缺清单的 zip 报错不静默", async () => {
    const dataRoot = track(await mkdtemp(join(tmpdir(), "tpl-data-")));
    const service = createProjectTemplatesService({ dataBaseDir: dataRoot });
    const yazl = await import("yazl");
    const zipfile = new yazl.ZipFile();
    zipfile.addBuffer(Buffer.from("no manifest"), "only-file.txt");
    const chunks: Buffer[] = [];
    zipfile.outputStream.on("data", (chunk: Buffer) => chunks.push(chunk));
    const done = new Promise<void>((resolve) => zipfile.outputStream.on("end", resolve));
    zipfile.end();
    await done;
    const zipPath = join(await mkdtemp(join(tmpdir(), "tpl-zip-")), "bad.zip");
    await writeFile(zipPath, Buffer.concat(chunks));
    await expect(service.importFromZip({ zipPath })).rejects.toThrow(/缺少清单/);
  });

  it("实例化：内容复制进目标目录 + 清单跳过 + 返回声明", async () => {
    const dataRoot = track(await mkdtemp(join(tmpdir(), "tpl-data-")));
    const service = createProjectTemplatesService({ dataBaseDir: dataRoot });
    await service.importFromZip({ zipPath: await makeZip() });
    const target = track(await mkdtemp(join(tmpdir(), "tpl-target-")));
    const manifest = await service.instantiateToDirectory({ templateId: "test-tpl", targetDir: target });
    expect(manifest.id).toBe("test-tpl");
    const agents = await readFile(join(target, "AGENTS.md"), "utf8");
    expect(agents).toContain("项目");
    // 清单不落目标目录（实例化链跳过）。
    await expect(readFile(join(target, "stepvoke.template.json"), "utf8")).rejects.toThrow();
    await expect(service.instantiateToDirectory({ templateId: "missing", targetDir: target })).rejects.toThrow(
      /模板未安装/,
    );
  });

  it("缺省数据根走品牌根 .stepvoke/templates（回归：homedir/templates 撞 Windows 已知文件夹）", async () => {
    // 回归背景（2026-12-20 真机首验）：缺省根曾是 <homedir>/templates 直拼，撞上 Windows
    // 已知特殊文件夹 %USERPROFILE%\Templates（Everyone DENY RD，opendir EPERM），导入
    // 成功但列表永远为空。缺省解析必须走 getStepvokeDataRootDir()（<base>/.stepvoke）。
    const homeLike = track(await mkdtemp(join(tmpdir(), "tpl-home-")));
    setDataBaseDir(homeLike);
    try {
      const service = createProjectTemplatesService();
      await service.importFromZip({ zipPath: await makeZip() });
      const installed = await readFile(
        join(homeLike, ".stepvoke", "templates", "test-tpl", "AGENTS.md"),
        "utf8",
      );
      expect(installed).toContain("项目");
      const list = await service.listTemplates();
      // 用户模板命中品牌根；vitest cwd = 仓库根时内置根存在性回退也会命中仓库
      // resources/templates（minimal/ops-starter），所以只断言包含用户模板。
      expect(list.map((item) => item.manifest.id)).toContain("test-tpl");
    } finally {
      // setDataBaseDir 是进程级模块状态（vitest 同进程并发跑多文件），必须还原。
      setDataBaseDir(null);
    }
  });

  it("模板根不可读：列表按空处理但留痕（不静默吞 EPERM 类环境问题）", async () => {
    const homeLike = track(await mkdtemp(join(tmpdir(), "tpl-denied-")));
    setDataBaseDir(homeLike);
    try {
      // 用户根位置放一个同名文件，opendir 必失败（EPERM/ENOTDIR 之类），验证不吞日志。
      await mkdir(join(homeLike, ".stepvoke"), { recursive: true });
      await writeFile(join(homeLike, ".stepvoke", "templates"), "not-a-dir");
      const logs: string[] = [];
      const service = createProjectTemplatesService({ log: (message) => logs.push(message) });
      const list = await service.listTemplates();
      // 用户根不可读 → 用户段为空；内置段（vitest cwd=仓库根时命中仓库内置模板）不受影响。
      expect(list.every((item) => item.manifest.builtIn === true)).toBe(true);
      expect(logs.some((line) => line.includes("模板根不可读"))).toBe(true);
    } finally {
      setDataBaseDir(null);
    }
  });

  // 直接导出（2026-12-22，specs/project-templates.md §9.1）：复制复用导入排除规则 +
  // node_modules 导出特有剔除；清单带声明（值不出库）；产物可直回流 importFromZip。
  it("直接导出：排除项不进包 + 清单声明 + zip 回流导入", async () => {
    const dataRoot = track(await mkdtemp(join(tmpdir(), "tpl-data-")));
    const service = createProjectTemplatesService({ dataBaseDir: dataRoot });
    // 源项目 fixture：正常内容 + 全部排除项（.git / node_modules / 运行时状态）。
    const source = track(await mkdtemp(join(tmpdir(), "tpl-source-")));
    await mkdir(join(source, "scripts"), { recursive: true });
    await writeFile(join(source, "AGENTS.md"), "# 项目\n");
    await writeFile(join(source, "scripts", "run.py"), "print(1)\n");
    await mkdir(join(source, ".git"), { recursive: true });
    await writeFile(join(source, ".git", "config"), "[core]");
    await mkdir(join(source, "node_modules", "pkg"), { recursive: true });
    await writeFile(join(source, "node_modules", "pkg", "index.js"), "module.exports = 1;");
    await mkdir(join(source, ".stepvoke", "triggers", "trg-1", "log"), { recursive: true });
    await writeFile(join(source, ".stepvoke", "triggers", "trg-1", "log", "audit.jsonl"), "{}");
    await writeFile(join(source, ".stepvoke", "triggers", "trg-1", "state.json"), "{}");
    // 引擎运行时状态目录（specs §1，2026-12-23 补）：python venv 与对账状态不进模板——
    // 真机对比曾让直接导出多带 972 文件/12MB 的 python-env。
    await mkdir(join(source, ".stepvoke", "triggers", "state", "python-env", "Lib"), {
      recursive: true,
    });
    await writeFile(
      join(source, ".stepvoke", "triggers", "state", "python-env", "Lib", "site-packages.pyc"),
      "bytecode",
    );
    await writeFile(join(source, ".stepvoke", "triggers", "state", "sessions.json"), "{}");

    const outcome = await service.exportProjectToZip({
      sourceDir: source,
      projectName: "我的项目",
      envVarDeclarations: [{ key: "API_KEY", description: "平台密钥", isSecret: true }],
    });
    expect(outcome.templateId).toMatch(/^[a-z0-9][a-z0-9-]*$/);
    // 产物落 <数据根>/exports/<id>-<时间戳>.zip（specs §9.0 裁决 3）。
    expect(outcome.zipPath.startsWith(join(dataRoot, "exports", `${outcome.templateId}-`))).toBe(
      true,
    );
    expect(outcome.fileCount).toBeGreaterThan(0);

    // 回流导入 → 内容与清单就位；排除项不进包。
    const installed = await service.importFromZip({ zipPath: outcome.zipPath });
    expect(installed.manifest.id).toBe(outcome.templateId);
    const installDir = join(dataRoot, "templates", outcome.templateId);
    expect(await readFile(join(installDir, "AGENTS.md"), "utf8")).toContain("项目");
    // 业务文件保留（只剥排除项，不动其余——不揣测）。
    expect(await readFile(join(installDir, "scripts", "run.py"), "utf8")).toContain("print(1)");
    await expect(readFile(join(installDir, ".git", "config"))).rejects.toThrow();
    await expect(readFile(join(installDir, "node_modules", "pkg", "index.js"))).rejects.toThrow();
    await expect(
      readFile(join(installDir, ".stepvoke", "triggers", "trg-1", "state.json")),
    ).rejects.toThrow();
    await expect(
      readFile(join(installDir, ".stepvoke", "triggers", "trg-1", "log", "audit.jsonl")),
    ).rejects.toThrow();
    // 引擎运行时状态整目录（2026-12-23 补）：state/ 下 venv 与对账状态不进包。
    await expect(
      readFile(
        join(installDir, ".stepvoke", "triggers", "state", "python-env", "Lib", "site-packages.pyc"),
      ),
    ).rejects.toThrow();
    await expect(
      readFile(join(installDir, ".stepvoke", "triggers", "state", "sessions.json")),
    ).rejects.toThrow();
    // 清单：name 取 projectName、声明原样带过（schema 无 value 字段——值不出库）。
    expect(installed.manifest.name).toBe("我的项目");
    expect(installed.manifest.envVarDeclarations).toEqual([
      { key: "API_KEY", description: "平台密钥", isSecret: true },
    ]);
  });

  it("直接导出：空源目录（全排除）报错不静默", async () => {
    const dataRoot = track(await mkdtemp(join(tmpdir(), "tpl-data-")));
    const service = createProjectTemplatesService({ dataBaseDir: dataRoot });
    const source = track(await mkdtemp(join(tmpdir(), "tpl-empty-")));
    await mkdir(join(source, "node_modules"), { recursive: true });
    await writeFile(join(source, "node_modules", "pkg.js"), "1;");
    await expect(
      service.exportProjectToZip({ sourceDir: source, projectName: "空项目" }),
    ).rejects.toThrow(/导出源目录为空或全部被排除/);
  });
});
