import { createContext, useContext, useMemo, type ReactNode } from "react";
import { LOCAL_OWNER_PERSON_ID, type PersonPrincipal } from "@stepvoke/shared";

/**
 * 当前人类主体（2026-12-11 多用户批 1，specs/multi-user.md §9）：连接/窗口携带的
 * 「我是谁」。缺省 = owner（单机窗口与机主远控）；批 2 起 member 原生/网页连接由
 * 连接 bootstrap 注入。UI 只用它做两件事：
 * - 判定 userInput 行 originMeta.senderUserId 是本人（右侧气泡）还是他人（左侧用户块）；
 * - 按 role 隐藏主机级入口（批 2 接服务暴露策略，本批仅 owner 无差异面）。
 * 判定依据是 personId 而不是显示名（显示名可重复）。
 */

const PrincipalContext = createContext<PersonPrincipal | undefined>(undefined);

export function PrincipalProvider({
  principal,
  children,
}: {
  principal?: PersonPrincipal;
  children: ReactNode;
}) {
  const value = useMemo<PersonPrincipal>(
    () => principal ?? { personId: LOCAL_OWNER_PERSON_ID, role: "owner" },
    [principal],
  );
  return <PrincipalContext.Provider value={value}>{children}</PrincipalContext.Provider>;
}

export function usePrincipal(): PersonPrincipal {
  return useContext(PrincipalContext) ?? { personId: LOCAL_OWNER_PERSON_ID, role: "owner" };
}

/** 行上的发送人身份是否为当前主体本人；行无身份（旧行）按本人处理（不回填，按 owner）。 */
export function isOwnUserRow(senderUserId: string | undefined, principal: PersonPrincipal): boolean {
  return !senderUserId || senderUserId === principal.personId;
}
