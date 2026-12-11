define(['@docsvision/webclient/System/ExtensionManager', 'tslib', '@docsvision/webclient/System/BaseControl', '@docsvision/webclient/System/ControlImpl', '@docsvision/webclient/System/Readonly', 'react'], (function (ExtensionManager, tslib, BaseControl, ControlImpl, Readonly, React) { 'use strict';

    function _interopDefaultLegacy (e) { return e && typeof e === 'object' && 'default' in e ? e : { 'default': e }; }

    var React__default = /*#__PURE__*/_interopDefaultLegacy(React);

    const AsyncFunction = Object.getPrototypeOf(function () {
        return tslib.__awaiter(this, void 0, void 0, function* () { });
    }).constructor;
    const CodeExecutor = ({ code, jsObjectConfig = '', executeImmediately = false, controlEvent, timeoutMs = 5000, pollingIntervalMs = 100 }) => {
        React.useEffect(() => {
            window.EXECUTIVE_RESULT = { success: false, data: null, errorMessage: null, error: null };
            if (!window.EXECUTIVE_LOGS) {
                window.EXECUTIVE_LOGS = [];
            }
            let isCancelled = false;
            let unsubscribeFn = null;
            let executeCleanupFn = null; // Для хранения функции очистки из execute
            let pollingInterval = null;
            let timeoutTimer = null;
            const customConsole = {
                log: (...args) => {
                    var _a;
                    if (isCancelled)
                        return;
                    (_a = window.EXECUTIVE_LOGS) === null || _a === void 0 ? void 0 : _a.push(args);
                },
            };
            const execute = (...args) => tslib.__awaiter(void 0, void 0, void 0, function* () {
                // 1. Перед новым выполнением очищаем предыдущие внутренние подписки
                if (typeof executeCleanupFn === 'function') {
                    try {
                        executeCleanupFn();
                    }
                    catch (cleanupErr) {
                        console.error('[CodeExecutor] Ошибка при очистке предыдущего запуска:', cleanupErr);
                    }
                    executeCleanupFn = null;
                }
                try {
                    if (window.EXECUTIVE_LOGS)
                        window.EXECUTIVE_LOGS = [];
                    let parsedConfig = {};
                    if (jsObjectConfig.trim()) {
                        const formattedConfigStr = jsObjectConfig.trim().startsWith('return')
                            ? jsObjectConfig
                            : `return ${jsObjectConfig};`;
                        parsedConfig = new Function(formattedConfigStr)();
                    }
                    const configKeys = Object.keys(parsedConfig);
                    const configValues = Object.values(parsedConfig);
                    const run = new AsyncFunction('console', 'args', ...configKeys, code);
                    const executionResult = yield run(customConsole, args, ...configValues);
                    let finalData = executionResult;
                    // 2. Проверяем, вернул ли код объект с явной функцией очистки
                    if (executionResult && typeof executionResult === 'object' && 'cleanup' in executionResult) {
                        finalData = executionResult.data !== undefined ? executionResult.data : null;
                        if (typeof executionResult.cleanup === 'function') {
                            if (isCancelled) {
                                // Если компонент уже размонтирован, пока шел async/await — сразу чистим
                                executionResult.cleanup();
                            }
                            else {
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
                }
                catch (err) {
                    if (!isCancelled && window.EXECUTIVE_RESULT) {
                        window.EXECUTIVE_RESULT = {
                            success: false,
                            data: null,
                            errorMessage: err.message || String(err),
                            error: err
                        };
                    }
                }
            });
            if (executeImmediately) {
                execute();
            }
            else {
                const [controlName, eventName] = controlEvent.split('.');
                if (!controlName || !eventName) {
                    const errorMsg = `[CodeExecutor] Неверный формат eventString: "${controlEvent}"`;
                    console.error(errorMsg);
                    window.EXECUTIVE_RESULT = { success: false, data: null, errorMessage: errorMsg, error: new Error(errorMsg) };
                    return;
                }
                const trySubscribe = () => {
                    var _a, _b, _c, _d, _e, _f;
                    if (isCancelled)
                        return true;
                    const eventObject = (_f = (_e = (_d = (_c = (_b = (_a = window.requestManager) === null || _a === void 0 ? void 0 : _a.services) === null || _b === void 0 ? void 0 : _b.layout) === null || _c === void 0 ? void 0 : _c.controls) === null || _d === void 0 ? void 0 : _d[controlName]) === null || _e === void 0 ? void 0 : _e.params) === null || _f === void 0 ? void 0 : _f[eventName];
                    if (eventObject && typeof eventObject.subscribe === 'function') {
                        const subscribeResult = eventObject.subscribe(execute);
                        if (typeof subscribeResult === 'function') {
                            unsubscribeFn = subscribeResult;
                        }
                        else if (typeof eventObject.unsubscribe === 'function') {
                            unsubscribeFn = () => { var _a; return (_a = eventObject.unsubscribe) === null || _a === void 0 ? void 0 : _a.call(eventObject, execute); };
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
                if (pollingInterval)
                    clearInterval(pollingInterval);
                if (timeoutTimer)
                    clearTimeout(timeoutTimer);
                if (unsubscribeFn)
                    unsubscribeFn();
                // Вызываем очистку внутренних подписок при размонтировании
                if (executeCleanupFn) {
                    try {
                        executeCleanupFn();
                    }
                    catch (cleanupErr) {
                        console.error('[CodeExecutor] Ошибка при финальном очищении подписок execute:', cleanupErr);
                    }
                }
            };
        }, [code, jsObjectConfig, executeImmediately, controlEvent, timeoutMs, pollingIntervalMs]);
        return null;
    };

    class CodeExecutorControlParams extends BaseControl.BaseControlParams {
    }
    tslib.__decorate([
        Readonly.r
    ], CodeExecutorControlParams.prototype, "jsObjectConfig", void 0);
    tslib.__decorate([
        Readonly.r
    ], CodeExecutorControlParams.prototype, "code", void 0);
    tslib.__decorate([
        Readonly.r
    ], CodeExecutorControlParams.prototype, "executeImmediately", void 0);
    tslib.__decorate([
        Readonly.r
    ], CodeExecutorControlParams.prototype, "controlEvent", void 0);
    tslib.__decorate([
        Readonly.r
    ], CodeExecutorControlParams.prototype, "timeoutMs", void 0);
    tslib.__decorate([
        Readonly.r
    ], CodeExecutorControlParams.prototype, "pollingIntervalMs", void 0);
    class CodeExecutorControl extends BaseControl.BaseControl {
        createParams() {
            return new CodeExecutorControlParams();
        }
        createImpl() {
            return new ControlImpl.ControlImpl(this.props, this.state, this.renderControl.bind(this));
        }
        renderControl() {
            return (React__default["default"].createElement(CodeExecutor, { code: this.state.code, jsObjectConfig: this.state.jsObjectConfig, executeImmediately: this.state.executeImmediately, controlEvent: this.state.controlEvent, timeoutMs: this.state.timeoutMs, pollingIntervalMs: this.state.pollingIntervalMs }));
        }
    }

    // Главная входная точка всего расширения
    // Данный файл должен импортировать прямо или косвенно все остальные файлы, 
    // чтобы rollup смог собрать их все в один бандл.
    // Регистрация расширения позволяет корректно установить все
    // обработчики событий, сервисы и прочие сущности web-приложения.
    ExtensionManager.extensionManager.registerExtension({
        name: "CodeExecutorControl(skz)",
        version: "1.0",
        // Регистрируемые скрипты
        // globalEventHandlers: [ FeatureHandlers ],
        // Регистрируемые сервисы
        // layoutServices: [ 
        //     Service.fromFactory($Feature, (services: $RequestManager) => new FeatureService(services))
        // ],
        controls: [
            { controlTypeName: "CodeExecutor", constructor: CodeExecutorControl }
        ]
    });

}));
//# sourceMappingURL=extension.js.map
