/* 项目环境变量服务（2026-12-03，specs/project-env-vars.md）：key 校验/限额、机密值的
   字段级加密（复用 credential cipher，enc:v1:）、merge 语义与变更事件发布。
   状态所有者：本服务独占 project_env_vars 表；引擎/UI/工具面都经本服务面读写。
   寻址：调用方一律给 workspacePath，workspace→projectId 经注入的解析器换算（表按
   project_id 分桶）——UI/引擎/工具面零感知映射细节。
   安全红线：变量值（明文或密文）不进日志、不进审计、不进广播 payload——onChanged
   只携带 key 名与工作区路径。 */
import {
  PROJECT_ENV_MAX_VALUE_BYTES,
  PROJECT_ENV_MAX_VARS_PER_PROJECT,
  normalizeProjectEnvKey,
  validateProjectEnvKey,
  type ProjectEnvResolution,
  type ProjectEnvVar,
} from "@robindone/shared";
import {
  createCredentialCipherProvider,
  type CredentialCipherProvider,
} from "#src/credential/providers/credentialCipherProvider.js";
import type { ProjectEnvRepo, StoredProjectEnvVar } from "./projectEnvRepo.js";

export interface ProjectEnvServiceOptions {
  repo: ProjectEnvRepo;
  /** workspacePath → projectId（host 装配：项目树主 root 匹配，与 listWorkspaces 同源）。 */
  resolveProjectId(workspacePath: string): Promise<string | undefined>;
  /** 缺省 createCredentialCipherProvider()（测试可注入 fake）。 */
  cipher?: CredentialCipherProvider;
  log?(message: string): void;
  /**
   * 变更事件（写路径成功后发布；host 桥接触发器引擎防抖重启 + state:triggers 广播）。
   * 只携带 changedKeys（key 名）与 workspacePath，永不携带值。
   */
  onChanged?(event: { workspacePath: string; changedKeys: string[] }): void;
  now?(): number;
}

export class ProjectEnvService {
  private readonly cipher: CredentialCipherProvider;
  private readonly log: (message: string) => void;
  private readonly now: () => number;

  constructor(private readonly options: ProjectEnvServiceOptions) {
    this.cipher = options.cipher ?? createCredentialCipherProvider();
    this.log = options.log ?? (() => undefined);
    this.now = options.now ?? Date.now;
  }

  /** 存储值 → 明文（机密解密；解密失败按缺失收口并留痕——不可用可见优于日志刷屏）。 */
  private decryptStored(stored: StoredProjectEnvVar): { value: string; decryptFailed: boolean } {
    if (!stored.isSecret) return { value: stored.value, decryptFailed: false };
    try {
      return { value: this.cipher.decrypt(stored.value), decryptFailed: false };
    } catch (error) {
      this.log(
        `project env decrypt failed for ${stored.key}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { value: "", decryptFailed: true };
    }
  }

  private toVar(stored: StoredProjectEnvVar): ProjectEnvVar {
    const { value } = this.decryptStored(stored);
    return {
      key: stored.key,
      value,
      isSecret: stored.isSecret,
      description: stored.description,
      enabled: stored.enabled,
      updatedBy: stored.updatedBy,
      updatedAt: new Date(stored.updatedAtMs).toISOString(),
    };
  }

  async listVars(params: { workspacePath: string }): Promise<ProjectEnvVar[]> {
    const projectId = await this.options.resolveProjectId(params.workspacePath);
    if (projectId === undefined) return [];
    const rows = await this.options.repo.listRaw(projectId);
    // list 走展示语义：单个机密解密失败不炸整表——按空值收口（UI 掩码显示），
    // resolveEnv 侧同一行会判缺失（触发器不可用可见）。
    return rows.map((stored) => {
      const { value, decryptFailed } = this.decryptStored(stored);
      return {
        key: stored.key,
        value: decryptFailed ? "" : value,
        isSecret: stored.isSecret,
        description: stored.description,
        enabled: stored.enabled,
        updatedBy: stored.updatedBy,
        updatedAt: new Date(stored.updatedAtMs).toISOString(),
      };
    });
  }

  async setVar(params: {
    workspacePath: string;
    key: string;
    value: string;
    isSecret?: boolean;
    description?: string;
    enabled?: boolean;
    updatedBy?: string;
  }): Promise<ProjectEnvVar> {
    const projectId = await this.requireProjectId(params.workspacePath);
    const validated = validateProjectEnvKey(params.key);
    if (!validated.ok) throw new Error(validated.error);
    const key = validated.key;
    if (Buffer.byteLength(params.value, "utf8") > PROJECT_ENV_MAX_VALUE_BYTES) {
      throw new Error(
        `环境变量值过大（${Buffer.byteLength(params.value, "utf8")} 字节，上限 ${PROJECT_ENV_MAX_VALUE_BYTES}）`,
      );
    }
    if (params.description !== undefined && params.description.length > 512) {
      throw new Error("环境变量描述过长（上限 512 字符）");
    }
    const repo = this.options.repo;
    const existing = await repo.getRaw(projectId, key);
    if (existing === null) {
      const count = await repo.countVars(projectId);
      if (count >= PROJECT_ENV_MAX_VARS_PER_PROJECT) {
        throw new Error(
          `项目环境变量数量已达上限（${PROJECT_ENV_MAX_VARS_PER_PROJECT}），请先清理不再使用的变量`,
        );
      }
    }
    // merge 语义（specs §8）：缺席可选字段保持原值；value 必填（每次携带完整值，
    // isSecret 翻转时按新标志重加密同一明文——值不变，只换落盘格式）。
    const isSecret = params.isSecret ?? existing?.isSecret ?? false;
    const stored: StoredProjectEnvVar = {
      projectId,
      key,
      value: isSecret ? this.cipher.encrypt(params.value) : params.value,
      isSecret,
      description: params.description ?? existing?.description ?? "",
      enabled: params.enabled ?? existing?.enabled ?? true,
      updatedBy: params.updatedBy ?? "user",
      updatedAtMs: this.now(),
    };
    await repo.putRaw(stored);
    this.options.onChanged?.({
      workspacePath: params.workspacePath,
      changedKeys: [key],
    });
    return this.toVar(stored);
  }

  async deleteVar(params: { workspacePath: string; key: string }): Promise<void> {
    const projectId = await this.requireProjectId(params.workspacePath);
    const key = normalizeProjectEnvKey(params.key);
    const deleted = await this.options.repo.deleteRaw(projectId, key);
    if (!deleted) {
      throw new Error(`环境变量不存在：${key}`);
    }
    this.options.onChanged?.({ workspacePath: params.workspacePath, changedKeys: [key] });
  }

  async resolveEnv(params: {
    workspacePath: string;
    envKeys: string[];
  }): Promise<ProjectEnvResolution> {
    if (params.envKeys.length === 0) return { vars: {}, missingKeys: [] };
    const projectId = await this.options.resolveProjectId(params.workspacePath);
    if (projectId === undefined) {
      // 未归属项目（非项目根 workspace）：表不可达 = 全部缺失（specs §4 诚实暴露）。
      return {
        vars: {},
        missingKeys: [...new Set(params.envKeys.map((key) => normalizeProjectEnvKey(key)))],
      };
    }
    const rows = await this.options.repo.listRaw(projectId);
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const vars: Record<string, string> = {};
    const missingKeys: string[] = [];
    for (const rawKey of new Set(params.envKeys)) {
      const key = normalizeProjectEnvKey(rawKey);
      const stored = byKey.get(key);
      // 有效 = 行存在 ∧ enabled ∧ value 非空（specs §4.1）；解密失败按缺失收口。
      const { value, decryptFailed } =
        stored === undefined ? { value: "", decryptFailed: false } : this.decryptStored(stored);
      if (stored === undefined || decryptFailed || !stored.enabled || value.length === 0) {
        missingKeys.push(key);
        continue;
      }
      vars[key] = value;
    }
    return { vars, missingKeys };
  }

  /** 项目彻底删除的清桶入口（purge 流程挂钩；显式 projectId——项目此时已不在树上）。 */
  async deleteAllForProject(projectId: string): Promise<number> {
    return this.options.repo.deleteAllForProject(projectId);
  }

  /** 写路径的项目归属硬依赖：解析不到直接报错（配置写入不允许落到未知桶）。 */
  private async requireProjectId(workspacePath: string): Promise<string> {
    const projectId = await this.options.resolveProjectId(workspacePath);
    if (projectId === undefined) {
      throw new Error("This workspace is not bound to a project; project env vars are unavailable");
    }
    return projectId;
  }
}
