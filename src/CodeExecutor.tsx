import { useEffect } from 'react';

declare global {
    interface Window {
        EXECUTIVE_LOGS?: object[];
        EXECUTIVE_RESULT?: { success: boolean; data: any; errorMessage: string | null; error: Error | null };
        requestManager?: {
            services?: {
                layout?: {
                    controls?: Record<string, {
                        params?: Record<string, {
                            subscribe: (cb: (...args: any[]) => void) => () => void;
                            unsubscribe?: (cb: (...args: any[]) => void) => void;
                        }>
                    }>
                }
            }
        };
    }
}

const AsyncFunction = Object.getPrototypeOf(async function () { }).constructor;

interface CodeExecutorProps {
    code: string;
    jsObjectConfig?: string;
    executeImmediately?: boolean,
    controlEvent: string;       // Формат: "controlName.eventName"
    timeoutMs?: number;         // Максимальное время ожидания источника
    pollingIntervalMs?: number; // Частота проверки готовности источника
}

export const CodeExecutor = ({
    code,
    jsObjectConfig = '',
    executeImmediately = false,
    controlEvent,
    timeoutMs = 5000,
    pollingIntervalMs = 100
}: CodeExecutorProps) => {
    useEffect(() => {

        window.EXECUTIVE_RESULT = { success: false, data: null, errorMessage: null, error: null };

        if (!window.EXECUTIVE_LOGS) {
            window.EXECUTIVE_LOGS = [];
        }

        let isCancelled = false;
        let unsubscribeFn: (() => void) | null = null;
        let executeCleanupFn: (() => void) | null = null; // Для хранения функции очистки из execute
        let pollingInterval: ReturnType<typeof setInterval> | null = null;
        let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

        const customConsole = {
            log: (...args: any[]) => {
                if (isCancelled) return;
                window.EXECUTIVE_LOGS?.push(args);
            },
        };

        const execute = async (...args: any[]) => {
            // 1. Перед новым выполнением очищаем предыдущие внутренние подписки
            if (typeof executeCleanupFn === 'function') {
                try {
                    executeCleanupFn();
                } catch (cleanupErr) {
                    console.error('[CodeExecutor] Ошибка при очистке предыдущего запуска:', cleanupErr);
                }
                executeCleanupFn = null;
            }

            try {
                if (window.EXECUTIVE_LOGS) window.EXECUTIVE_LOGS = [];

                let parsedConfig: Record<string, any> = {};

                if (jsObjectConfig.trim()) {
                    const formattedConfigStr = jsObjectConfig.trim().startsWith('return')
                        ? jsObjectConfig
                        : `return ${jsObjectConfig};`;

                    parsedConfig = new Function(formattedConfigStr)();
                }

                const configKeys = Object.keys(parsedConfig);
                const configValues = Object.values(parsedConfig);

                const run = new AsyncFunction('console', 'args', ...configKeys, code);
                const executionResult = await run(customConsole, args, ...configValues);

                let finalData = executionResult;

                // 2. Проверяем, вернул ли код объект с явной функцией очистки
                if (executionResult && typeof executionResult === 'object' && 'cleanup' in executionResult) {
                    finalData = executionResult.data !== undefined ? executionResult.data : null;

                    if (typeof executionResult.cleanup === 'function') {
                        if (isCancelled) {
                            // Если компонент уже размонтирован, пока шел async/await — сразу чистим
                            executionResult.cleanup();
                        } else {
                            executeCleanupFn = executionResult.cleanup;
                        }
                    }
                }

                // 3. Записываем чистый результат в глобальный объект
                if (!isCancelled && window.EXECUTIVE_RESULT) {
                    window.EXECUTIVE_RESULT = {
                        success: true,
                        data: finalData !== undefined ? finalData : null,
                        errorMessage: null,
                        error: null
                    };
                }
            } catch (err) {
                if (!isCancelled && window.EXECUTIVE_RESULT) {
                    window.EXECUTIVE_RESULT = {
                        success: false,
                        data: null,
                        errorMessage: (err as Error).message || String(err),
                        error: err as Error
                    };
                }
            }
        };

        if (executeImmediately) {
            execute();
        } else {
            const [controlName, eventName] = controlEvent.split('.');
            if (!controlName || !eventName) {
                const errorMsg = `[CodeExecutor] Неверный формат eventString: "${controlEvent}"`;
                console.error(errorMsg);
                window.EXECUTIVE_RESULT = { success: false, data: null, errorMessage: errorMsg, error: new Error(errorMsg) };
                return;
            }

            const trySubscribe = (): boolean => {
                if (isCancelled) return true;

                const eventObject = window.requestManager?.services?.layout?.controls?.[controlName]?.params?.[eventName];

                if (eventObject && typeof eventObject.subscribe === 'function') {
                    const subscribeResult = eventObject.subscribe(execute);

                    if (typeof subscribeResult === 'function') {
                        unsubscribeFn = subscribeResult;
                    } else if (typeof eventObject.unsubscribe === 'function') {
                        unsubscribeFn = () => eventObject.unsubscribe?.(execute);
                    }

                    if (timeoutTimer) {
                        clearTimeout(timeoutTimer);
                        timeoutTimer = null;
                    }
                    return true;
                }

                return false;
            };

            const isSubscribedImmediately = trySubscribe();

            if (!isSubscribedImmediately) {
                pollingInterval = setInterval(() => {
                    const success = trySubscribe();
                    if (success && pollingInterval) {
                        clearInterval(pollingInterval);
                        pollingInterval = null;
                    }
                }, pollingIntervalMs);

                timeoutTimer = setTimeout(() => {
                    if (pollingInterval) {
                        clearInterval(pollingInterval);
                        pollingInterval = null;
                    }

                    const timeoutError = `[CodeExecutor] TimeoutError: Превышено время ожидания (${timeoutMs}мс). Источник события "window.requestManager.services.layout.controls.${controlName}.params.${eventName}" не найден.`;

                    console.error(timeoutError);

                    if (!isCancelled) {
                        window.EXECUTIVE_RESULT = {
                            success: false,
                            data: null,
                            errorMessage: timeoutError,
                            error: new Error(timeoutError)
                        };
                    }
                }, timeoutMs);
            }
        }

        return () => {
            isCancelled = true;

            if (pollingInterval) clearInterval(pollingInterval);
            if (timeoutTimer) clearTimeout(timeoutTimer);
            if (unsubscribeFn) unsubscribeFn();

            // Вызываем очистку внутренних подписок при размонтировании
            if (executeCleanupFn) {
                try {
                    executeCleanupFn();
                } catch (cleanupErr) {
                    console.error('[CodeExecutor] Ошибка при финальном очищении подписок execute:', cleanupErr);
                }
            }
        };
    }, [code, jsObjectConfig, executeImmediately, controlEvent, timeoutMs, pollingIntervalMs]);

    return null;
};