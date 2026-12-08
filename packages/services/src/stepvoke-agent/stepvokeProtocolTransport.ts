import type { Event, IDisposable } from "@stepvoke/rpc";
import type { StepvokeProtocolMessage } from "@stepvoke/shared";

export type StepvokeProtocolTransportKind = "stdio" | "websocket" | "memory";

export interface StepvokeProtocolTransportClosedEvent {
  code?: number | null;
  signal?: NodeJS.Signals | null;
  reason?: string;
}

export interface StepvokeProtocolTransport extends IDisposable {
  readonly kind: StepvokeProtocolTransportKind;
  readonly onMessage: Event<StepvokeProtocolMessage>;
  readonly onClose: Event<StepvokeProtocolTransportClosedEvent>;
  send(message: StepvokeProtocolMessage): Promise<void>;
  disposeAndWait?(): Promise<void>;
}
