import { ConfigCenterMode } from './fab-config-management.types';

/**
 * Fab Config Management 初始化參數，由 application 在 providerInit() 時傳入。
 * Initialization options supplied by the application when providerInit() is called.
 */
export interface FabConfigManagementConfig {
  /** Config Center 的完整 URL。 / Full Config Center request URL. */
  url: string;

  /** false 時不發 HTTP，所有 evaluation 回傳 consumer default。 / Skips HTTP and defaults all evaluations when false. */
  enabled: boolean;

  /** HTTP request timeout，單位為毫秒。 / HTTP request timeout in milliseconds. */
  timeoutMs: number;

  /** POC mock server 的測試模式。 / Test mode used by the POC mock server. */
  mode?: ConfigCenterMode;

  /** delay mode 的延遲毫秒數。 / Delay in milliseconds for delay mode. */
  delayMs?: number;
}
