import { create } from "zustand";

/**
 * 成员会话过滤状态（2026-12-13 二轮裁决，specs/multi-user.md §6.1）：项目名称行右侧
 * 切换按钮的「全部 / 与我相关」状态。按项目各记一份（行按钮只翻转本项目）；模块级
 * 外部 store——不需要跨重启持久化，页面刷新回缺省「全部」。
 */
interface MemberSessionFilterState {
  relatedOnlyByProjectId: Record<string, boolean>;
  toggle: (projectId: string) => void;
}

export const useMemberSessionFilterStore = create<MemberSessionFilterState>((set) => ({
  relatedOnlyByProjectId: {},
  toggle: (projectId) =>
    set((state) => ({
      relatedOnlyByProjectId: {
        ...state.relatedOnlyByProjectId,
        [projectId]: !(state.relatedOnlyByProjectId[projectId] ?? false),
      },
    })),
}));
