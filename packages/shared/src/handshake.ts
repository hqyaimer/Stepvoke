export interface HelloMessage {
  type: "stepvoke-hello";
  version: string;
  platform: string;
  arch: string;
  pid: number;
}

export interface HelloAckMessage {
  type: "stepvoke-hello-ack";
  version: string;
  clientId: string;
}
