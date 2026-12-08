import { useStepvokeStoreWithDefault } from "@/store/StoreProvider.js";

export function useIsOfficeMode(): boolean {
  return useStepvokeStoreWithDefault((state) => state.interfaceMode === "office", false);
}
