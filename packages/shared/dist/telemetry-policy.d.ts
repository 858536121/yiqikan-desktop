export declare const TELEMETRY_BATCH_SIZE = 20;
export declare const TELEMETRY_BODY_BYTES: number;
export declare const MOBILE_TELEMETRY_EVENTS: readonly ["app:launch", "app:entry", "room:create_request", "room:create_result", "room:join_request", "room:join_result", "room:peer_arrived", "invite:action", "playback:result", "session:summary", "voice:result", "voice:reconnect", "vip:limit_hit", "vip:panel_view", "vip:checkout_click"];
export type MobileTelemetryEvent = typeof MOBILE_TELEMETRY_EVENTS[number];
export type TelemetryEntrySource = 'manual' | 'search' | 'recommendation' | 'history' | 'clipboard' | 'deep_link' | 'reconnect';
export interface RoomEntryObservation {
    action: 'create' | 'join';
    outcome: 'request' | 'success' | 'failure' | 'cancelled' | 'unconfirmed';
    source: TelemetryEntrySource;
    flowId: string;
    elapsedMs: number;
    errorCode?: string;
    members?: number;
}
export declare function readTelemetryRequestId(value: unknown): string | undefined;
export declare function sanitizeMobileTelemetryProperties(input: unknown): Record<string, string | number | boolean>;
