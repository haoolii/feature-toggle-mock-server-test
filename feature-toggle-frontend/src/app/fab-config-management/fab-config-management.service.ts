import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import {
  BehaviorSubject,
  catchError,
  defer,
  filter,
  map,
  Observable,
  of,
  shareReplay,
  tap,
  timeout,
  TimeoutError,
} from 'rxjs';

import { FabConfigManagementConfig } from './fab-config-management.config';
import { FabConfigParseError, parseFabConfigResponse } from './fab-config-management.parser';
import {
  FabConfigDataType,
  FabConfigFallbackReason,
  FabConfigState,
  FabConfigTerminalState,
} from './fab-config-management.types';

/**
 * 提供 OpenFeature-style evaluation API，並在初始化期間阻擋所有 value emission。
 * Provides an OpenFeature-style evaluation API and gates all value emissions during initialization.
 *
 * 此 service 不依賴認證實作；application 應在認證完成後呼叫 providerInit(config)。
 * This service is authentication-agnostic; the application calls providerInit(config) after auth is ready.
 */
@Injectable({ providedIn: 'root' })
export class FabConfigManagementService {
  /**
   * BehaviorSubject 讓較晚訂閱的 consumer 仍能立即取得 terminal state。
   * BehaviorSubject lets late subscribers immediately observe the current terminal state.
   */
  private readonly stateSubject = new BehaviorSubject<FabConfigState>({
    status: 'idle',
  });
  private initialization$?: Observable<FabConfigTerminalState>;

  readonly state$ = this.stateSubject.asObservable();

  constructor(private readonly http: HttpClient) {}

  /**
   * 初始化 provider；重複呼叫會共用同一 Observable，確保只送出一支 HTTP request。
   * Initializes the provider; repeated calls share one Observable and issue only one HTTP request.
   */
  providerInit(config: FabConfigManagementConfig): Observable<FabConfigTerminalState> {
    if (this.initialization$) {
      return this.initialization$;
    }

    if (!config.enabled) {
      const disabledState: FabConfigTerminalState = { status: 'disabled' };
      this.stateSubject.next(disabledState);
      this.initialization$ = of(disabledState).pipe(
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      return this.initialization$;
    }

    this.stateSubject.next({ status: 'loading' });

    /**
     * 使用 defer 將 HttpClient request 延後到有人訂閱 initialization$ 時才建立。
     * defer also converts synchronous request-construction failures into Observable errors.
     *
     * 如果直接在 defer 外呼叫 http.get()，request 建立期間同步拋出的例外會發生在
     * 下方 catchError 接手之前，state 可能永久停在 loading，consumer 也拿不到 default。
     * Calling http.get() outside defer could throw before catchError is attached, leaving the
     * state stuck in loading and preventing consumers from receiving their default values.
     */
    this.initialization$ = defer(() =>
      this.http
        .get<unknown>(config.url, {
          params: this.getRequestParams(config),
        })
        .pipe(
          timeout({ first: config.timeoutMs }),
          map((response) => parseFabConfigResponse(response)),
        ),
    ).pipe(
      map((configs): FabConfigTerminalState => ({
        status: 'ready',
        configs,
      })),
      tap((state) => this.stateSubject.next(state)),
      catchError((error: unknown) => {
        const fallbackState = this.createFallbackState(error);
        this.stateSubject.next(fallbackState);
        return of(fallbackState);
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    return this.initialization$;
  }

  /**
   * Config 或 authentication 在 providerInit() 前失敗時，由 application 呼叫。
   * The application calls this when config or authentication fails before providerInit().
   */
  providerFallback(error: unknown): Observable<FabConfigTerminalState> {
    if (this.initialization$) {
      return this.initialization$;
    }

    const fallbackState = this.createFallbackState(error);
    this.stateSubject.next(fallbackState);
    this.initialization$ = of(fallbackState).pipe(shareReplay({ bufferSize: 1, refCount: false }));

    return this.initialization$;
  }

  /** 取得 boolean flag。 / Evaluates a boolean flag. */
  getBooleanValue(key: string, defaultValue: boolean): Observable<boolean> {
    return this.getValue(key, defaultValue, 'boolean');
  }

  /** 取得 number flag。 / Evaluates a number flag. */
  getNumberValue(key: string, defaultValue: number): Observable<number> {
    return this.getValue(key, defaultValue, 'number');
  }

  /** 取得 string flag。 / Evaluates a string flag. */
  getStringValue(key: string, defaultValue: string): Observable<string> {
    return this.getValue(key, defaultValue, 'string');
  }

  /**
   * 取得 array flag；runtime 只驗證 Array，元素型別由 consumer 的泛型契約負責。
   * Evaluates an array flag; runtime validates only Array while the generic element type is consumer-owned.
   */
  getArrayValue<T>(key: string, defaultValue: T[]): Observable<T[]> {
    return this.getValue(key, defaultValue, 'array');
  }

  /**
   * 取得 object flag；runtime 只驗證非 null 且非 Array，內容 shape 由 consumer 泛型負責。
   * Evaluates an object flag; runtime validates a non-null, non-array object while the generic shape is consumer-owned.
   */
  getObjectValue<T extends object>(key: string, defaultValue: T): Observable<T> {
    return this.getValue(key, defaultValue, 'object');
  }

  private getValue<T>(
    key: string,
    defaultValue: T,
    expectedDataType: FabConfigDataType,
  ): Observable<T> {
    return this.state$.pipe(
      // idle/loading 必須保持沉默，避免 take(1) 提前取得 default。
      // idle/loading must stay silent so take(1) cannot capture a default too early.
      filter(
        (state): state is Exclude<FabConfigState, { status: 'idle' } | { status: 'loading' }> =>
          state.status !== 'idle' && state.status !== 'loading',
      ),
      map((state) => {
        if (state.status !== 'ready') {
          return defaultValue;
        }

        const config = state.configs.get(key);

        if (!config || config.dataType !== expectedDataType) {
          return defaultValue;
        }

        return config.value as T;
      }),
      // 非預期的 evaluation 錯誤也必須降級成 consumer default，不可讓 stream error。
      // Unexpected evaluation errors must also degrade to the consumer default, never error the stream.
      catchError(() => of(defaultValue)),
    );
  }

  private getRequestParams(config: FabConfigManagementConfig): HttpParams {
    let params = new HttpParams();

    if (config.mode) {
      params = params.set('mode', config.mode);
    }

    if (config.mode === 'delay' && config.delayMs !== undefined) {
      params = params.set('delayMs', config.delayMs);
    }

    return params;
  }

  private createFallbackState(
    error: unknown,
  ): Extract<FabConfigTerminalState, { status: 'fallback' }> {
    return {
      status: 'fallback',
      reason: this.getFallbackReason(error),
      error,
    };
  }

  private getFallbackReason(error: unknown): FabConfigFallbackReason {
    if (error instanceof TimeoutError) {
      return 'timeout';
    }

    if (error instanceof HttpErrorResponse) {
      return 'http-error';
    }

    if (error instanceof FabConfigParseError) {
      return 'invalid-response';
    }

    return 'unknown';
  }
}
