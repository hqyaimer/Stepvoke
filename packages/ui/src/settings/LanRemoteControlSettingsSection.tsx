import { useCallback, useEffect, useRef, useState } from "react";
import { type LanRemoteControlStatus } from "@stepvoke/shared";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { Switch } from "@/components/ui/switch.js";
import { useOptionalPlatform } from "@/hooks/usePlatform.js";
import { useStepvokeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { toast } from "@/components/ui/toast.js";
import { SettingsGroupCard, SettingsRow } from "@/settings/SettingsPageParts.js";

/**
 * LAN 局域网远控设置分区（正身 docs/web-remote-control/lan-remote-control.md §1.1/§4）。
 *
 * 开关/端口写 AppSettings（useSettings 统一通道 → main syncImmediateAppSettings 联动启停）；
 * 状态卡轮询 main 的 mini-relay 监听状态并展示可收藏链接（含配对码，复制即用）。
 * 配对码轮换走专用 IPC；轮换后所有旧收藏链接立即失效。用户管理 + 对账周期已拆出
 * 「多用户协同」页（2026-12-21 用户裁决，MultiUserCollabSection）。
 */

const PORT_MIN = 1;
const PORT_MAX = 65535;
const STATUS_POLL_INTERVAL_MS = 5000;

function PortInput({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (next: number) => void;
}) {
  const { intl } = useStepvokeIntl();
  const inputRef = useRef<HTMLInputElement>(null);
  // **非受控输入**（2026-12-21，与 ReconcileScheduleControl 终版同规）：受控 value 在
  // 「onChange 不触发的输入」（输入法组字期间 React 抑制 onChange）下，任何一次父级重渲染
  // 都会用旧受控值覆盖输入框 DOM（真机截图实锤：输入未完成即弹回旧值）。DOM 即编辑期唯一
  // 事实源；已提交值变化只在未聚焦时同步；失焦/回车提交 DOM 真值（组字中的回车不提交）。
  useEffect(() => {
    const el = inputRef.current;
    if (el && document.activeElement !== el && el.value !== String(value)) {
      el.value = String(value);
    }
  }, [value]);

  const commit = (domValue: string) => {
    const parsed = Number(domValue.trim());
    if (!Number.isInteger(parsed) || parsed < PORT_MIN || parsed > PORT_MAX) {
      if (inputRef.current && inputRef.current.value !== String(value)) {
        inputRef.current.value = String(value);
      }
      return;
    }
    if (inputRef.current && inputRef.current.value !== String(parsed)) {
      inputRef.current.value = String(parsed);
    }
    if (parsed !== value) onCommit(parsed);
  };

  return (
    <Input
      ref={inputRef}
      data-testid="settings-lan-remote-control-port"
      aria-label={intl.formatMessage({ id: "settings.lanRemoteControl.port" })}
      inputMode="numeric"
      defaultValue={String(value)}
      onBlur={(event) => commit(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          commit(event.currentTarget.value);
        }
      }}
      className="w-24"
    />
  );
}

export function LanRemoteControlSettingsSection({
  enabled,
  port,
  onEnabledChange,
  onPortChange,
}: {
  enabled: boolean;
  port: number | undefined;
  onEnabledChange: (next: boolean) => Promise<void>;
  onPortChange: (next: number) => Promise<void>;
}) {
  const { intl } = useStepvokeIntl();
  const platform = useOptionalPlatform();
  const [status, setStatus] = useState<LanRemoteControlStatus | undefined>();
  const [rotating, setRotating] = useState(false);
  const statusRef = useRef<LanRemoteControlStatus | undefined>(undefined);

  // 状态卡轮询：服务器启停/端口回退/LAN IP 变化都反映在 main 的状态里；低频即可。
  useEffect(() => {
    if (!platform?.getLanRemoteControlStatus) {
      setStatus(undefined);
      return;
    }
    let disposed = false;
    const sync = async () => {
      try {
        const next = await platform.getLanRemoteControlStatus?.();
        if (disposed) return;
        statusRef.current = next;
        setStatus(next);
      } catch (error) {
        logger.debug("[LanRemoteControlSettings] status poll failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    };
    void sync();
    const intervalId = window.setInterval(() => {
      void sync();
    }, STATUS_POLL_INTERVAL_MS);
    return () => {
      disposed = true;
      window.clearInterval(intervalId);
    };
  }, [platform, enabled]);

  const copyConnectUrl = useCallback(() => {
    const connectUrl = statusRef.current?.connectUrl;
    if (!connectUrl) return;
    void navigator.clipboard
      .writeText(connectUrl)
      .then(() => toast(intl.formatMessage({ id: "settings.lanRemoteControl.copied" })))
      .catch(() => {
        toast(intl.formatMessage({ id: "settings.lanRemoteControl.copyFailed" }));
      });
  }, [intl]);

  const rotatePairingCode = useCallback(async () => {
    if (!platform?.rotateLanRemoteControlPairingCode || rotating) return;
    setRotating(true);
    try {
      const next = await platform.rotateLanRemoteControlPairingCode();
      statusRef.current = next;
      setStatus(next);
      toast(intl.formatMessage({ id: "settings.lanRemoteControl.rotated" }));
    } catch (error) {
      logger.warn("[LanRemoteControlSettings] rotate failed", {
        error: error instanceof Error ? error.message : String(error),
      });
      toast(intl.formatMessage({ id: "settings.lanRemoteControl.rotateFailed" }));
    } finally {
      setRotating(false);
    }
  }, [intl, platform, rotating]);

  const statusText = (() => {
    if (!platform?.getLanRemoteControlStatus) {
      return intl.formatMessage({ id: "settings.lanRemoteControl.status.unavailable" });
    }
    if (!enabled) {
      return intl.formatMessage({ id: "settings.lanRemoteControl.status.disabled" });
    }
    if (!status?.running) {
      return status?.error
        ? intl.formatMessage(
            { id: "settings.lanRemoteControl.status.error" },
            { error: status.error },
          )
        : intl.formatMessage({ id: "settings.lanRemoteControl.status.starting" });
    }
    return intl.formatMessage(
      { id: "settings.lanRemoteControl.status.running" },
      { port: String(status.port ?? "") },
    );
  })();

  return (
    <>
      <SettingsGroupCard>
        <SettingsRow
          controlLayout="wide"
          label={intl.formatMessage({ id: "settings.lanRemoteControl.enable" })}
          description={intl.formatMessage({ id: "settings.lanRemoteControl.enableDescription" })}
          control={
            <Switch
              data-testid="settings-lan-remote-control-enabled"
              aria-label={intl.formatMessage({ id: "settings.lanRemoteControl.enable" })}
              checked={enabled}
              onCheckedChange={(checked) => void onEnabledChange(checked)}
            />
          }
        />
        <SettingsRow
          controlLayout="wide"
          label={intl.formatMessage({ id: "settings.lanRemoteControl.port" })}
          description={intl.formatMessage({ id: "settings.lanRemoteControl.portDescription" })}
          control={
            <PortInput
              value={port ?? 29901}
              onCommit={(next) => {
                void onPortChange(next);
              }}
            />
          }
        />
        <SettingsRow
          controlLayout="wide"
          label={intl.formatMessage({ id: "settings.lanRemoteControl.status" })}
          description={statusText}
          control={
            enabled && status?.running ? (
              <div className="flex flex-col items-end gap-2">
                <Button variant="outline" size="sm" onClick={copyConnectUrl}>
                  {intl.formatMessage({ id: "settings.lanRemoteControl.copyLink" })}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={rotating}
                  onClick={() => void rotatePairingCode()}
                >
                  {intl.formatMessage({ id: "settings.lanRemoteControl.rotate" })}
                </Button>
              </div>
            ) : null
          }
        />
      </SettingsGroupCard>
    </>
  );
}