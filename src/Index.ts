import { extensionManager } from "@docsvision/webclient/System/ExtensionManager";
import { CodeExecutorControl } from "./CodeExecutorDVControl";


// Главная входная точка всего расширения
// Данный файл должен импортировать прямо или косвенно все остальные файлы, 
// чтобы rollup смог собрать их все в один бандл.

// Регистрация расширения позволяет корректно установить все
// обработчики событий, сервисы и прочие сущности web-приложения.
extensionManager.registerExtension({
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
})