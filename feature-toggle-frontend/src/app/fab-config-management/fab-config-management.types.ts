/** Fab provider 的生命週期狀態。 / Lifecycle states of the Fab provider. */
export type FabConfigStatus = 'idle' | 'loading' | 'ready' | 'disabled' | 'fallback';

/** fallback 的診斷原因。 / Diagnostic reason for entering fallback. */
export type FabConfigFallbackReason = 'timeout' | 'http-error' | 'invalid-response' | 'unknown';

/** Config Center 支援的 runtime dataType。 / Runtime data types supported by Config Center. */
export type FabConfigDataType = 'boolean' | 'number' | 'string' | 'array' | 'object';

/**
 * 驗證後的內部 Config；dataType 與 value 使用 discriminated union 維持一致。
 * Validated internal config; the discriminated union keeps dataType and value aligned.
 */
export type FabConfig =
  | { dataType: 'boolean'; value: boolean }
  | { dataType: 'number'; value: number }
  | { dataType: 'string'; value: string }
  | { dataType: 'array'; value: unknown[] }
  | { dataType: 'object'; value: Record<string, unknown> };

/**
 * idle/loading 不可進行 evaluation；只有 ready/disabled/fallback 是 terminal state。
 * Evaluation is gated during idle/loading; only ready/disabled/fallback are terminal states.
 */
export type FabConfigState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; configs: ReadonlyMap<string, FabConfig> }
  | { status: 'disabled' }
  | {
      status: 'fallback';
      reason: FabConfigFallbackReason;
      error: unknown;
    };

/** 初始化完成後可回傳的狀態。 / States returned after initialization finishes. */
export type FabConfigTerminalState = Extract<
  FabConfigState,
  { status: 'ready' | 'disabled' | 'fallback' }
>;

/** POC mock server 支援的 response modes。 / Response modes supported by the POC mock server. */
export type ConfigCenterMode = 'success' | 'delay' | 'pending' | 'error' | 'invalid';
