// 项目模板服务（0.0.8 批 3，specs/project-templates.md）：安装/列表/删除/实例化。
// 只由 host 装配调用；zip 解压对齐 cloud-content 的 yauzl 安全纪律（条目数/大小/路径
// 穿越/加密位校验），git 导入经 GitCommandProvider（仓库 git 调用安全纪律）。
import { cp, lstat, mkdtemp, mkdir, opendir, readFile, rm, writeFile } from "node:fs/promises";
import { createWriteStream, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import * as yauzl from "yauzl";
import * as yazl from "yazl";
import {
  PROJECT_TEMPLATE_SCHEMA_VERSION,
  projectTemplateManifestSchema,
  workerRegistrySchema,
  type InstalledProjectTemplate,
  type ProjectTemplateManifest,
  type ProjectTemplateWorker,
} from "@stepvoke/shared";
import { getStepvokeDataRootDir } from "#src/paths.js";
import {
  createGitCommandProvider,
  type GitCommandProvider,
} from "#src/git/providers/gitCommandProvider.js";
import type { IProjectTemplatesService } from "./contract.js";

const MANIFEST_FILENAME = "stepvoke.template.json";
/** zip 解包限额：条目数 4096 / 单条目 256 MiB / 展开总量 1 GiB（模板是项目级包）。 */
const ZIP_MAX_ENTRIES = 4096;
const ZIP_MAX_ENTRY_BYTES = 256 * 1024 * 1024;
const ZIP_MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
const GIT_CLONE_TIMEOUT_MS = 600_000;
/** 实例化递归复制上限（防病态模板拖死 host）：目录数/文件数硬顶。 */
const COPY_MAX_ENTRIES = 20_000;

export interface ProjectTemplatesServiceDeps {
  /**
   * 品牌数据根（.stepvoke 形）显式覆盖：模板装在 <dataBaseDir>/templates/<id>；
   * 缺省 = getStepvokeDataRootDir()（即 <homedir>/.stepvoke，spec §2「A1 数据根」）。
   */
  dataBaseDir?: string;
  /** 内置模板根（生产 = process.resourcesPath/templates，dev = 仓库 resources/templates）。 */
  builtinTemplatesRoot?: string;
  commandProvider?: GitCommandProvider;
  log?: (message: string) => void;
}

export interface ProjectTemplatesService extends IProjectTemplatesService {}

function templatesRootFor(dataBaseDir?: string): string {
  // Bugfix（2026-12-20 真机首验）：缺省模板根曾是 <homedir>/templates 直拼——撞上 Windows
  // 已知特殊文件夹 %USERPROFILE%\Templates（本机实测带 Everyone:(DENY)(RD) ACL，Node opendir
  // 直接 EPERM），导入能写、列表永远读不到（空列表静默）。缺省改走品牌数据根 .stepvoke
  // （paths.ts getStepvokeDataRootDir 约定）；显式注入方（测试/嵌入）语义同步为品牌根。
  return join(dataBaseDir ?? getStepvokeDataRootDir(), "templates");
}

/** 导出产物根（specs §9）：`<数据根>/exports/`——同走品牌根纪律（§2 homedir 直拼坑）。 */
function exportsRootFor(dataBaseDir?: string): string {
  return join(dataBaseDir ?? getStepvokeDataRootDir(), "exports");
}

function logFor(deps: ProjectTemplatesServiceDeps) {
  return deps.log ?? (() => {});
}

/**
 * 解析内置模板根（deps 未显式注入时的兜底；desktop host 经 main 注入覆盖，见
 * desktopProviderConfig.resolveBuiltinTemplatesRoot）。按存在性择优：
 * - 生产：Electron 进程的 <resources>/templates（随包 extraResources，物理存在）。
 * - dev：Electron utility 进程的 resourcesPath 指向 electron dist（没有 templates），
 *   必须回退仓库 resources/templates（原实现只看 resourcesPath 是否存在导致 dev 内置
 *   模板永远为空——2026-12-20 真机首验修复）。
 */
function defaultBuiltinTemplatesRoot(): string {
  const resourcesPath = (
    process as unknown as { resourcesPath?: string }
  ).resourcesPath;
  const candidates = [
    resourcesPath ? join(resourcesPath, "templates") : null,
    resolve(process.cwd(), "resources", "templates"),
  ].filter((candidate): candidate is string => candidate !== null);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return candidates[candidates.length - 1]!;
}

/**
 * 从模板目录派生 worker 编制预览（specs/project-templates.md §3）：单一事实源是模板自带
 * 的 workers.json（manifest 不重复声明，避免双源漂移）。只取 active 条目；workers.json
 * 缺失/坏 JSON/条目超限一律 fail-soft 返回 undefined（UI 隐藏 workers 行），不让预览
 * 失败影响列表主链路。
 */
async function deriveWorkersPreview(dir: string): Promise<ProjectTemplateWorker[] | undefined> {
  let raw: string;
  try {
    raw = await readFile(join(dir, ".stepvoke", "agents", "workers.json"), "utf8");
  } catch {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const registry = workerRegistrySchema.safeParse(parsed);
  if (!registry.success) return undefined;
  return registry.data.workers
    .filter((worker) => worker.status === "active")
    .map((worker) => ({
      name: worker.name,
      // 名册 description 无上限而预览 schema 上限 256：截断展示（tooltip 场景足够）。
      description: worker.description.slice(0, 256),
    }));
}

/** zip 内路径安全校验（对齐 contentBundleCache 的穿越/保留名纪律，模板形态放宽为项目树）。 */
function validateZipEntryPath(rawName: string): string {
  const name = rawName.replace(/\\/g, "/");
  const parts = name.split("/").filter((part) => part.length > 0);
  if (parts.length === 0) throw new Error("模板 zip 条目路径为空");
  for (const part of parts) {
    if (part === "." || part === "..") throw new Error(`模板 zip 条目路径越界：${rawName}`);
    if (/[:]/.test(part)) throw new Error(`模板 zip 条目路径含非法字符：${rawName}`);
    if (/[. ]$/u.test(part)) throw new Error(`模板 zip 条目路径以点/空格结尾：${rawName}`);
  }
  return parts.join("/");
}

/** 读取并校验清单；返回 null = 目录不是模板（无清单）。清单坏 = 抛错。 */
async function readManifestFromDir(dir: string): Promise<ProjectTemplateManifest | null> {
  const manifestPath = join(dir, MANIFEST_FILENAME);
  let raw: string;
  try {
    raw = await readFile(manifestPath, "utf8");
  } catch {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`模板清单不是合法 JSON：${manifestPath}`, { cause: error });
  }
  const result = projectTemplateManifestSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error(`模板清单校验失败：${manifestPath}（${result.error.issues[0]?.message ?? "unknown"}）`);
  }
  return result.data;
}

/**
 * 展平 zip 单根目录（GitHub「Download ZIP」等带顶层文件夹的包）：全部条目共享同一
 * 顶层目录名时剥掉该层；否则原样。返回展平后的条目名列表。
 */
function flattenZipSingleRoot(names: string[]): { stripPrefix: string | null } {
  if (names.length === 0) return { stripPrefix: null };
  const firstSegments = new Set(names.map((name) => name.split("/")[0]));
  if (firstSegments.size !== 1) return { stripPrefix: null };
  const root = [...firstSegments][0];
  // 单文件 zip（无目录层）不剥。
  if (!names.some((name) => name.includes("/"))) return { stripPrefix: null };
  return { stripPrefix: `${root}/` };
}

async function extractZipToDir(zipPath: string, stagingDir: string): Promise<void> {
  const bytes = await readFile(zipPath);
  const zip = await new Promise<yauzl.ZipFile>((resolveZip, reject) => {
    yauzl.fromBuffer(
      bytes,
      { lazyEntries: true, validateEntrySizes: true, strictFileNames: true },
      (error, value) => (error ? reject(error) : resolveZip(value!)),
    );
  });
  const names: string[] = [];
  try {
    await new Promise<void>((resolveZip, reject) => {
      zip.on("error", reject);
      zip.on("end", resolveZip);
      zip.on("entry", (entry: yauzl.Entry) => {
        if (entry.generalPurposeBitFlag & 1) {
          reject(new Error("模板 zip 含加密条目，不支持"));
          return;
        }
        if (!entry.fileName.endsWith("/")) names.push(entry.fileName);
        zip.readEntry();
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
  const { stripPrefix } = flattenZipSingleRoot(names.map((n) => validateZipEntryPath(n)));
  // 第二遍真正解包（条目序号稳定，重开同一 buffer）。
  const zip2 = await new Promise<yauzl.ZipFile>((resolveZip, reject) => {
    yauzl.fromBuffer(
      bytes,
      { lazyEntries: true, validateEntrySizes: true, strictFileNames: true },
      (error, value) => (error ? reject(error) : resolveZip(value!)),
    );
  });
  let count = 0;
  let total = 0;
  try {
    await new Promise<void>((resolveZip, reject) => {
      zip2.on("error", reject);
      zip2.on("end", resolveZip);
      zip2.on("entry", (entry: yauzl.Entry) => {
        void (async () => {
          if (++count > ZIP_MAX_ENTRIES) throw new Error("模板 zip 条目数超限");
          const isDirectory = entry.fileName.endsWith("/");
          if (isDirectory) {
            zip2.readEntry();
            return;
          }
          const name = validateZipEntryPath(entry.fileName);
          const stripped = stripPrefix && name.startsWith(stripPrefix) ? name.slice(stripPrefix.length) : name;
          if (stripped.length === 0) {
            zip2.readEntry();
            return;
          }
          // 清单落 staging（installFromStaging 要读它做校验）；安装/实例化的复制步骤
          // 统一剥清单（copyTreeFiltered 的 skip 谓词）。
          if (entry.uncompressedSize > ZIP_MAX_ENTRY_BYTES) throw new Error("模板 zip 单条目超限");
          total += entry.uncompressedSize;
          if (total > ZIP_MAX_TOTAL_BYTES) throw new Error("模板 zip 展开总量超限");
          const stream = await new Promise<NodeJS.ReadableStream>((res, rej) =>
            zip2.openReadStream(entry, (error, value) => (error ? rej(error) : res(value!))),
          );
          const chunks: Buffer[] = [];
          for await (const chunk of stream) chunks.push(Buffer.from(chunk));
          const content = Buffer.concat(chunks);
          const target = join(stagingDir, ...stripped.split("/"));
          await mkdir(join(target, ".."), { recursive: true });
          await writeFile(target, content);
          zip2.readEntry();
        })().catch(reject);
      });
      zip2.readEntry();
    });
  } finally {
    zip2.close();
  }
}

/** 运行时状态目录/文件不进模板（specs §1 排除规则）。 */
function isRuntimeStateRelativePath(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, "/").replace(/\/+$/, "");
  if (normalized === ".git" || normalized.startsWith(".git/")) return true;
  if (normalized.startsWith(".stepvoke/worktrees/")) return true;
  if (normalized.startsWith(".stepvoke/agents/") && /\/tmp(\/|$)/.test(normalized)) return true;
  if (normalized.startsWith(".stepvoke/triggers/")) {
    if (/\/log(\/|$)/.test(normalized)) return true;
    if (normalized.endsWith("/state.json")) return true;
    // Bugfix（2026-12-23 导出真机对比）：state/ 整目录是引擎运行时状态（python venv
    // python-env/ 约 12MB、sessions.json、浏览器运行时状态），与 log/state.json 同类——
    // 此前只剥 log 与 state.json，直接导出的模板包带着 12MB venv（specs §1 排除规则补全）。
    if (
      normalized.startsWith(".stepvoke/triggers/state/") ||
      normalized === ".stepvoke/triggers/state"
    ) {
      return true;
    }
  }
  return false;
}

async function copyTreeFiltered(params: {
  sourceDir: string;
  targetDir: string;
  /** 额外跳过的相对路径谓词（导入清洗用）。 */
  skip?: (relativePath: string) => boolean;
}): Promise<number> {
  let count = 0;
  const walk = async (currentRel: string): Promise<void> => {
    if (count > COPY_MAX_ENTRIES) throw new Error("模板内容条目数超限");
    const abs = currentRel === "" ? params.sourceDir : join(params.sourceDir, ...currentRel.split("/"));
    const entries = await opendir(abs);
    for await (const entry of entries) {
      const childRel = currentRel === "" ? entry.name : `${currentRel}/${entry.name}`;
      if (isRuntimeStateRelativePath(childRel)) continue;
      if (params.skip?.(childRel)) continue;
      count++;
      const childAbs = join(params.sourceDir, ...childRel.split("/"));
      const stat = await lstat(childAbs).catch(() => null);
      if (!stat) continue;
      if (stat.isDirectory()) {
        await mkdir(join(params.targetDir, ...childRel.split("/")), { recursive: true });
        await walk(childRel);
      } else if (stat.isFile()) {
        await mkdir(join(params.targetDir, ...childRel.split("/"), ".."), { recursive: true });
        await cp(childAbs, join(params.targetDir, ...childRel.split("/")));
      }
      // 符号链接等特殊条目跳过（模板分发不携带链接目标，防逃逸）。
    }
  };
  await walk("");
  return count;
}

function deriveIdFromGitUrl(url: string): string {
  const leaf = basename(url.replace(/\.git$/i, "").replace(/\/+$/, ""));
  const kebab = leaf
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return kebab || "imported-template";
}

/** 导出 id 派生（specs §9.1）：源目录名 kebab 化（与 git 导入的仓库名派生同一规则）。 */
function deriveIdFromDirectoryName(dirName: string): string {
  return deriveIdFromGitUrl(dirName);
}

/** 导出 zip 文件名时间戳（本地时间，数字安全——冒号在 Windows 文件名非法）。 */
function exportTimestamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

/**
 * 把目录树打包为 zip（specs §9.1 直接导出）：条目带顶层 `rootPrefix/` 目录（用户解压
 * 体验；导入侧单根展平天然兼容）。返回打包文件数。符号链接与特殊条目跳过（与
 * copyTreeFiltered 同纪律——分发不携带链接目标，防逃逸）。
 */
async function zipTreeTo(params: {
  zipPath: string;
  sourceDir: string;
  rootPrefix: string;
}): Promise<number> {
  const zipfile = new yazl.ZipFile();
  let count = 0;
  const walk = async (currentRel: string): Promise<void> => {
    const abs = currentRel === "" ? params.sourceDir : join(params.sourceDir, ...currentRel.split("/"));
    const entries = await opendir(abs);
    for await (const entry of entries) {
      const childRel = currentRel === "" ? entry.name : `${currentRel}/${entry.name}`;
      const childAbs = join(params.sourceDir, ...childRel.split("/"));
      const stat = await lstat(childAbs).catch(() => null);
      if (!stat) continue;
      if (stat.isDirectory()) {
        await walk(childRel);
      } else if (stat.isFile()) {
        zipfile.addFile(childAbs, `${params.rootPrefix}/${childRel}`);
        count++;
      }
    }
  };
  await walk("");
  await new Promise<void>((resolveZip, reject) => {
    const output = createWriteStream(params.zipPath);
    zipfile.outputStream.pipe(output);
    output.on("error", reject);
    output.on("close", () => resolveZip());
    zipfile.end();
  });
  return count;
}

async function cloneGitRepo(params: {
  provider: GitCommandProvider;
  url: string;
  ref?: string;
  targetDir: string;
}): Promise<void> {
  const binary = await params.provider.resolveGitBinary();
  if (!binary) {
    throw new Error("未找到可用的 git 可执行文件（模板 git 导入依赖系统 git）");
  }
  const args = ["clone", "--depth", "1"];
  if (params.ref) args.push("--branch", params.ref);
  args.push(params.url, params.targetDir);
  const result = await params.provider.run({ cwd: tmpdir(), args, timeoutMs: GIT_CLONE_TIMEOUT_MS });
  if (result.exitCode !== 0) {
    throw new Error(
      `模板 git 导入失败（exit ${result.exitCode}）：${result.stderr.trim() || result.stdout.trim() || "unknown"}`,
    );
  }
}

export function createProjectTemplatesService(
  deps: ProjectTemplatesServiceDeps = {},
): ProjectTemplatesService {
  const log = logFor(deps);
  const commandProvider = deps.commandProvider ?? createGitCommandProvider();

  const readInstalled = async (
    dir: string,
    overrides?: Partial<ProjectTemplateManifest>,
  ): Promise<InstalledProjectTemplate | null> => {
    const manifest = await readManifestFromDir(dir);
    if (!manifest) return null;
    const effective: ProjectTemplateManifest = {
      ...manifest,
      ...(overrides?.builtIn !== undefined ? { builtIn: overrides.builtIn } : {}),
    };
    return { manifest: effective, installPath: dir, workers: await deriveWorkersPreview(dir) };
  };

  const listFromRoot = async (
    root: string,
    builtIn: boolean,
  ): Promise<InstalledProjectTemplate[]> => {
    let entries;
    try {
      entries = await opendir(root);
    } catch (cause) {
      // Bugfix（2026-12-20 真机首验）：opendir 失败曾静默返回空数组——Windows 已知文件夹
      // ACL（EPERM）等环境问题被吞成「尚未安装任何模板」，导入成功却永远看不见。留痕不吞。
      log(`project-templates: 模板根不可读（按空列表处理）：${root}：${cause instanceof Error ? cause.message : String(cause)}`);
      return [];
    }
    const out: InstalledProjectTemplate[] = [];
    for await (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const dir = join(root, entry.name);
      try {
        const stat = await lstat(dir);
        if (!stat.isDirectory()) continue;
        const item = await readInstalled(dir, { builtIn });
        if (item) out.push(item);
      } catch (error) {
        // 坏清单/坏目录跳过并留痕，不让一个坏包毁掉列表（specs §3）。
        log(`project-templates: skip bad template dir ${dir}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return out;
  };

  const installFromStaging = async (stagingDir: string, fallbackId?: string): Promise<InstalledProjectTemplate> => {
    const raw = await readManifestFromDir(stagingDir);
    if (!raw) {
      throw new Error(
        `模板包缺少清单 ${MANIFEST_FILENAME}（包根必须包含；目录式模板请把清单放在根目录）`,
      );
    }
    const id = raw.id || fallbackId || "imported-template";
    if (!raw.id && fallbackId) {
      // git 导入缺省 id：覆写清单再校验（id 规则已在 deriveIdFromGitUrl 保证 kebab-case）。
      const patched = { ...raw, id: fallbackId };
      const check = projectTemplateManifestSchema.safeParse(patched);
      if (!check.success) throw new Error(`模板清单校验失败（id=${fallbackId}）`);
      await writeFile(join(stagingDir, MANIFEST_FILENAME), JSON.stringify(patched, null, 2));
    }
    const root = templatesRootFor(deps.dataBaseDir);
    const installDir = join(root, id);
    const existing = await readManifestFromDir(installDir).catch(() => null);
    if (existing?.builtIn) throw new Error(`模板 id 与内置模板冲突，不允许覆盖：${id}`);
    await rm(installDir, { recursive: true, force: true });
    await mkdir(installDir, { recursive: true });
    // 清洗落盘：剥运行时状态 + git 元数据（specs §1 排除规则；zip 场景 .git 由 unzip
    // 内容决定，统一再滤一遍）。清单随内容落安装目录（specs §2「目录即模板内容 + 清单」
    // ——列表与实例化都从安装目录读清单）。
    await copyTreeFiltered({ sourceDir: stagingDir, targetDir: installDir });
    const manifest = (await readManifestFromDir(installDir)) ?? { ...raw, id };
    return { manifest: { ...manifest, builtIn: false }, installPath: installDir };
  };

  return {
    async listTemplates() {
      const [builtin, user] = await Promise.all([
        listFromRoot(deps.builtinTemplatesRoot ?? defaultBuiltinTemplatesRoot(), true),
        listFromRoot(templatesRootFor(deps.dataBaseDir), false),
      ]);
      // 同 id 内置优先（用户不可覆盖内置，理论不撞；防御性去重）。
      const seen = new Set(builtin.map((item) => item.manifest.id));
      return [...builtin, ...user.filter((item) => !seen.has(item.manifest.id))];
    },

    async importFromZip({ zipPath }) {
      const staging = await mkdtemp(join(tmpdir(), "stepvoke-template-"));
      try {
        await extractZipToDir(zipPath, staging);
        const raw = await readManifestFromDir(staging);
        const fallbackId = raw?.id;
        return await installFromStaging(staging, fallbackId);
      } finally {
        await rm(staging, { recursive: true, force: true }).catch(() => {});
      }
    },

    async importFromGit({ url, ref }) {
      const staging = await mkdtemp(join(tmpdir(), "stepvoke-template-git-"));
      const cloneDir = join(staging, "repo");
      try {
        await cloneGitRepo({ provider: commandProvider, url, ref, targetDir: cloneDir });
        const raw = await readManifestFromDir(cloneDir);
        return await installFromStaging(cloneDir, raw?.id || deriveIdFromGitUrl(url));
      } finally {
        await rm(staging, { recursive: true, force: true }).catch(() => {});
      }
    },

    async removeTemplate({ id }) {
      // 双根查证（specs §2）：内置根命中 = 拒绝（防 UI 误删内置）；两根都查不到 =
      // 拒绝（让调用方感知 no-op，而不是静默成功）。
      const builtinDir = join(deps.builtinTemplatesRoot ?? defaultBuiltinTemplatesRoot(), id);
      const builtin = await readManifestFromDir(builtinDir).catch(() => null);
      if (builtin) throw new Error(`内置模板不允许删除：${id}`);
      const userDir = join(templatesRootFor(deps.dataBaseDir), id);
      const user = await readManifestFromDir(userDir).catch(() => null);
      if (!user) throw new Error(`模板未安装：${id}`);
      await rm(userDir, { recursive: true, force: true });
    },

    async instantiateToDirectory({ templateId, targetDir }) {
      const roots = [
        deps.builtinTemplatesRoot ?? defaultBuiltinTemplatesRoot(),
        templatesRootFor(deps.dataBaseDir),
      ];
      for (const root of roots) {
        const dir = join(root, templateId);
        const manifest = await readManifestFromDir(dir).catch(() => null);
        if (!manifest) continue;
        const resolvedTarget = resolve(targetDir);
        await mkdir(resolvedTarget, { recursive: true });
        // 已存在文件跳过不覆盖（specs §3）；清单文件不落目标目录。
        await copyTreeFiltered({
          sourceDir: dir,
          targetDir: resolvedTarget,
          skip: (rel) => rel === MANIFEST_FILENAME || rel.startsWith(`${MANIFEST_FILENAME}/`),
        });
        return manifest;
      }
      throw new Error(`模板未安装：${templateId}`);
    },

    async exportProjectToZip({ sourceDir, projectName, envVarDeclarations }) {
      // 直接导出（specs §9.1）：复制（导入排除规则同一份代码 + node_modules 导出特有
      // 剔除）→ 清单落 staging → 打包。产物是分发面，必须独立干净——不依赖导入侧清洗。
      const resolvedSource = resolve(sourceDir);
      const id = deriveIdFromDirectoryName(basename(resolvedSource));
      const manifest: ProjectTemplateManifest = {
        schemaVersion: PROJECT_TEMPLATE_SCHEMA_VERSION,
        id,
        name: projectName.trim() || basename(resolvedSource),
        ...(envVarDeclarations && envVarDeclarations.length > 0
          ? { envVarDeclarations }
          : {}),
      };
      const exportsRoot = exportsRootFor(deps.dataBaseDir);
      await mkdir(exportsRoot, { recursive: true });
      const staging = await mkdtemp(join(exportsRoot, "staging-"));
      const zipPath = join(exportsRoot, `${id}-${exportTimestamp()}.zip`);
      try {
        const copyCount = await copyTreeFiltered({
          sourceDir: resolvedSource,
          targetDir: staging,
          skip: (rel) =>
            rel === MANIFEST_FILENAME ||
            // node_modules：导出特有剔除（specs §9.1；导入侧模板不带装依赖，无此规则）。
            rel === "node_modules" ||
            rel.startsWith("node_modules/"),
        });
        if (copyCount === 0) {
          throw new Error(`导出源目录为空或全部被排除：${resolvedSource}`);
        }
        // 清单最后落 staging（排在复制后：源目录若自带旧清单，剔除规则保证不混入）。
        await writeFile(join(staging, MANIFEST_FILENAME), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
        const fileCount = await zipTreeTo({ zipPath, sourceDir: staging, rootPrefix: id });
        log(`project-templates: exported "${id}" (${fileCount} files) -> ${zipPath}`);
        return { zipPath, templateId: id, fileCount };
      } finally {
        await rm(staging, { recursive: true, force: true }).catch(() => {});
      }
    },
  };
}
