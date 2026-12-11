# CodeExecutorControl

Контрол Docsvision WebClient для выполнения JavaScript прямо в браузере. Нужен
для написания клиентских расширений без создания отдельных проектов, сборки и
переноса файлов между рабочей машиной и сервером: скрипт хранится прямо в
разметке контрола, запускается по событию другого элемента управления или сразу
после готовности контрола, а логи и результат складываются в глобальные объекты
`window.EXECUTIVE_LOGS` и `window.EXECUTIVE_RESULT`.

Ниже описано, что умеет `src/CodeExecutor.tsx` и как использовать контрол
`CodeExecutor` в конструкторе разметок.

## Возможности

### Запуск скриптов

- **По событию элемента управления** — свойство `ControlEvent` задаёт источник
  события в формате `<имя_контрола>.<событие_без_префикса_on>`. При срабатывании
  события выполняется код из свойства `Code`.
- **Немедленно** — флаг `ExecuteImmediately` запускает скрипт сразу, как только
  контрол смонтирован. Поля `ControlEvent`, `PollingIntervalMs` и `TimeoutMs`
  при этом игнорируются.
- **Ожидание источника события** — если элемент управления ещё не загружен на
  разметку, его событие опрашивается с интервалом `PollingIntervalMs` до
  истечения `TimeoutMs`. Когда источник найден, контрол подписывается на событие
  и прекращает опрос.
- **Автоматическая отписка** — при размонтировании контрола снимаются подписка
  на событие, интервал опроса и таймаут ожидания.
- **Очистка ресурсов скрипта** — если скрипт вернул объект с функцией
  `cleanup`, она вызывается перед следующим запуском и при размонтировании
  контрола (подписки, таймеры, обработчики).

### Конфигуратор скрипта

- **`JsObjectConfig`** — JavaScript-объект, ключи которого становятся
  переменными внутри `Code`. Позволяет вынести из скрипта изменяемые параметры:
  ссылки, GUID'ы, пути, лимиты и константы.
- **Вычисляемые значения** — так как конфигуратор является JS-объектом, в нём
  допустимы выражения, например `fileSizeMB: 1024 * 1024`.
- **Произвольный результат** — возвращаемое скриптом значение (в том числе
  `Promise`, который контрол дождётся) записывается в
  `window.EXECUTIVE_RESULT.data`.
- **Без обязательных `try/catch`** — запуск уже обёрнут в `try/catch`; ошибка
  попадёт в `window.EXECUTIVE_RESULT.error` и `errorMessage`.

### Наблюдаемость

- `console.log(...)` внутри скрипта перенаправляется в `window.EXECUTIVE_LOGS`,
  а не в консоль браузера.
- Результат выполнения и ошибки доступны через `window.EXECUTIVE_RESULT`
  (`{ success, data, errorMessage, error }`).
- Ошибки очистки (`cleanup`) не роняют контрол, а выводятся в консоль браузера
  с префиксом `[CodeExecutor]`.
- При неверном формате `ControlEvent` или истечении `TimeoutMs` в
  `window.EXECUTIVE_RESULT` записывается соответствующая ошибка.

## Как это работает

1. При монтировании контрол сбрасывает `window.EXECUTIVE_RESULT` в
   `{ success: false, data: null, errorMessage: null, error: null }` и
   инициализирует `window.EXECUTIVE_LOGS`, если его ещё нет.
2. Если включён `ExecuteImmediately`, скрипт запускается сразу. Иначе строка
   `ControlEvent` разбивается по точке на имя контрола и имя события.
3. Источник события ищется по пути
   `window.requestManager.services.layout.controls.<controlName>.params.<eventName>`.
   Если он ещё не готов, запускается опрос с интервалом `PollingIntervalMs`;
   по истечении `TimeoutMs` опрос прекращается и пишется ошибка.
4. При срабатывании события контрол:
   - вычисляет `JsObjectConfig` (если он задан);
   - создаёт асинхронную функцию с параметрами `console`, `args` и ключами
     конфигуратора;
   - выполняет `Code`, передавая ему `customConsole` и массив аргументов
     события `args`.
5. Если скрипт вернул объект с полем `cleanup`, то:
   - в `window.EXECUTIVE_RESULT.data` попадает значение из `executionResult.data`;
   - функция `cleanup` запоминается и вызывается перед следующим запуском и при
     размонтировании контрола.
6. Успешный результат или ошибка записываются в `window.EXECUTIVE_RESULT`.

## Свойства контрола

| Свойство           | Тип       | По умолчанию            | Описание                                                                                                             |
| ------------------ | --------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `Name`             | `string`  | —                       | Уникальный идентификатор контрола на разметке, как и у всех контролов.                                                |
| `Code`             | `string`  | —                       | JavaScript-код, который нужно выполнить.                                                                              |
| `JsObjectConfig`   | `string`  | `''`                    | JavaScript-объект с переменными для `Code`. Подробнее — ниже.                                                          |
| `ControlEvent`     | `string`  | —                       | Событие элемента управления в формате `<имя_контрола>.<событие>`. Обязательно, если `ExecuteImmediately` выключен.    |
| `ExecuteImmediately` | `boolean` | `false`               | Выполнить `Code` сразу после готовности контрола. При включении `ControlEvent`, `PollingIntervalMs` и `TimeoutMs` игнорируются. |
| `TimeoutMs`        | `number`  | `5000`                  | Максимальное время ожидания появления источника события.                                                              |
| `PollingIntervalMs` | `number` | `100` в компоненте, `250` в XML-описателе | Интервал между проверками наличия источника события.                                                                  |

> В `.xml`-описателе контрола для `PollingIntervalMs` по умолчанию указано
> `250` мс, а в React-компоненте — `100` мс. Фактическое значение задаётся в
> разметке; если оно не задано, ориентируйтесь на значение из описателя.

### Формат `ControlEvent`

- Строка делится на две части по первой точке: `<controlName>.<eventName>`.
- `controlName` — значение свойства `Name` элемента управления на разметке.
- `eventName` — имя события без префикса `On`, в «верблюжьем» регистре (слова
  слитно, каждое новое слово с заглавной буквы).
- Пример: для кнопки `button1` и события `On Click` значение будет
  `button1.click`.
- Если формат неверный (нет имени или события), контрол пишет ошибку в
  `window.EXECUTIVE_RESULT` и в консоль, повторных попыток подписки не делает.
- Если `ExecuteImmediately` включён, значение `ControlEvent` не используется.

### `JsObjectConfig`

Конфигуратор вычисляется через `new Function(...)` и должен возвращать объект.
Строка может быть как литералом объекта, так и выражением:

```js
// Вариант 1: литерал объекта
{
    fileSizeLimitMB: 10,
    processTemplateId: "06032783-8C44-E911-80E4-005056930165"
}
```

```js
// Вариант 2: выражение с вычисляемыми значениями
return {
    fileSizeLimitMB: 10,
    maxBytes: 10 * 1024 * 1024,
    apiUrl: window.ServicesCollection.urlStore.urlResolver.resolveUrl("processes", "v1", true)
};
```

Правила:

- Если строка не начинается с `return`, контрол сам добавляет `return <строка>;`.
- Ключи объекта становятся именами параметров генерируемой функции, а значения —
  аргументами. В `Code` к ним обращаются как к обычным переменным.
- В конфигуратор рекомендуется выносить всё, что может меняться: ссылки, GUID'ы,
  пути, лимиты, константы для сравнения.
- Конфигуратор вычисляется при **каждом** запуске скрипта, а не один раз при
  монтировании.

## Глобальные объекты

Контрол использует два глобальных объекта на `window`, поэтому к ним можно
обращаться из других скриптов, расширений и консоли браузера.

### `window.EXECUTIVE_LOGS`

- Массив, в который попадает каждый вызов `console.log(...)` из скрипта.
- Один элемент массива — массив аргументов одного вызова.
- Перед каждым запуском скрипта массив очищается.
- Доступен только метод `log`. Обращение к `console.warn`, `console.error`,
  `console.info` и другим методам приведёт к ошибке `TypeError`, так как
  `console` внутри скрипта — это объект только с `log`. Для вывода в настоящую
  консоль браузера используйте `window.console`.

### `window.EXECUTIVE_RESULT`

| Поле           | Тип             | Описание                                                       |
| -------------- | --------------- | -------------------------------------------------------------- |
| `success`      | `boolean`       | Успешно ли завершился последний запуск.                        |
| `data`         | `any`           | Возвращённое значение скрипта (или `executionResult.data`).     |
| `errorMessage` | `string \| null` | Текст ошибки выполнения, таймаута или неверного `ControlEvent`. |
| `error`        | `Error \| null` | Объект ошибки для программной обработки.                        |

- При монтировании контрол сбрасывает объект в
  `{ success: false, data: null, errorMessage: null, error: null }`.
- Успешный запуск записывает `success: true`, `data` и обнуляет поля ошибок.
- Ошибка выполнения, таймаут ожидания события и неверный формат `ControlEvent`
  записываются как `success: false` с заполненными `errorMessage` и `error`.

## Советы по написанию скриптов

- **Аргументы события.** В скрипт неявно передаётся массив `args`:
  - `args[0]` — сам отправитель события (кнопка, таблица и т.д.);
  - `args[1]` — аргументы события (клик мыши, отменяемое действие, клавиша
    клавиатуры и т.д.).

  Если скрипт запущен через `ExecuteImmediately`, массив `args` пустой.

- **Логи.** `console.log(...)` внутри скрипта пишет в `window.EXECUTIVE_LOGS`, а
  не в консоль браузера. Для отладки смотрите этот объект в консоли.

- **Обработка ошибок.** Писать `try/catch` необязательно: выполнение уже обёрнуто
  в `try/catch`, а ошибка попадёт в `window.EXECUTIVE_RESULT.error`. Свой
  `try/catch` нужен, только если исключение требуется обработать сразу и
  продолжить работу.

- **Асинхронный код.** Рекомендуемый шаблон — самовызывающаяся асинхронная
  функция:

  ```js
  return (async function () {
      const response = await fetch(/* ... */);
      return await response.json();
  })();
  ```

  Возвращать результат нужно через `return`; ждать саму функцию снаружи не надо —
  контрол сам дождётся `Promise` и запишет значение в
  `window.EXECUTIVE_RESULT.data`.

  > Тело скрипта и так выполняется внутри асинхронной функции, поэтому `await`
  > технически доступен и на верхнем уровне. Вариант с IIFE из документации
  > удобен тем, что явно возвращает результат и одинаково читается во всех
  > скриптах.

- **Очистка ресурсов.** Если скрипт подписывается на события или заводит
  таймеры, нужно возвращать функцию очистки вместе с данными:

  ```js
  return {
      data: { /* результат */ },
      cleanup: () => {
          // отписки, clearInterval, removeEventListener и т.п.
      }
  };
  ```

  `cleanup` вызывается автоматически перед следующим запуском скрипта и при
  размонтировании контрола. Если вернуть объект с полем `cleanup`, то в
  `window.EXECUTIVE_RESULT.data` попадёт только значение из поля `data`.

- **Импорты.** Скрипт компилируется через `new Function`/`AsyncFunction`, поэтому
  в нём нельзя использовать `import`/`export`. Всё необходимое доступно через
  глобальные объекты (`window`, `window.ServicesCollection`,
  `window.requestManager` и т.д.) или передаётся через `JsObjectConfig`.

## Примеры

### Запуск бизнес-процесса

```js
return window.ServicesCollection.requestManager.post(
    window.ServicesCollection.urlStore.urlResolver.resolveUrl("processes", "v1", true),
    JSON.stringify({
        templateId: "06032783-8C44-E911-80E4-005056930165",
        variables: [
            {
                name: "карточка",
                values: ["18e11c1d-1ce9-4da3-b356-8bf0a7fa4580"]
            }
        ]
    })
);
```

GUID'ы шаблона и карточки лучше вынести в `JsObjectConfig`:

```js
{
    processTemplateId: "06032783-8C44-E911-80E4-005056930165",
    cardId: "18e11c1d-1ce9-4da3-b356-8bf0a7fa4580"
}
```

### Запрет отправки документа на согласование при превышении размера вложений

Скрипт подписывается на событие кнопки отправки (`ControlEvent`, например
`button1.click`), проверяет суммарный размер вложений и при превышении лимита
скрывает боковую панель и отменяет действие через `args[1].cancel()`.

`JsObjectConfig`:

```js
{
    filesSizeLimitMB: 10,
    filesApiUrl: window.ServicesCollection.urlStore.urlResolver.resolveUrl("files", "v1", true)
}
```

> Точный адрес API и структура ответа (`LongSize`) зависят от версии
> веб-клиента — проверьте их в своей разметке.

`Code`:

```js
return (async function () {
    const files = window.layoutManager?.services?.fileService?.files || [];
    const promises = files.map(async (f) => {
        const res = await fetch(`${filesApiUrl}${f.data.currentVersion.id}`);
        return res.json();
    });

    const responses = await Promise.all(promises);

    let size = 0;
    responses.forEach(r => { size += r.LongSize });

    let filesSizeMB = size / 1024 / 1024;
    let exceeded = filesSizeMB > filesSizeLimitMB;

    if (exceeded) {
        args[0].hideStartSidebar();
        args[1].cancel();
        window.layoutManager.services.messageBox.showError(
            `Превышено предельное значение размера вложенных файлов: ${filesSizeMB.toFixed(2)} из ${filesSizeLimitMB}`,
            "Ошибка"
        );
    }

    return { exceeded, filesSizeMB, filesSizeLimitMB };
})();
```

### Скрытие пустого поля файлов с подпиской на добавление

Скрипт запускается немедленно (`ExecuteImmediately: true`), ждёт появления
контрола списка файлов, скрывает его при отсутствии файлов и показывает обратно
при добавлении файла. Подписки снимаются в `cleanup`.

`JsObjectConfig`:

```js
{
    fileListControlName: "fileList1"
}
```

`Code`:

```js
return (async function () {
    let iter = 0;
    while (!window.requestManager?.services?.controlStore?.[fileListControlName]) {
        await new Promise(resolve => setTimeout(resolve, 100));
        iter++;
        if (iter == 50)
            break;
    }

    const control = window.requestManager?.services?.controlStore?.[fileListControlName];
    if (!control)
        throw new Error(`Files was not found (name: ${fileListControlName}). Files was not hidden`);

    if (control.state.files.length == 0) {
        control.state.visibility = false;
        control.forceUpdate();
    }

    function subscribeToFilesAdded(sender, e) {
        if (sender.state.files.length != 0) {
            sender.state.visibility = true;
            sender.forceUpdate();
        }
    }

    control.state.mainFileAdded.subscribe(subscribeToFilesAdded);
    control.state.extraFileAdded.subscribe(subscribeToFilesAdded);

    return {
        data: { fileListControlName },
        cleanup: () => {
            control.state.mainFileAdded.unsubscribe(subscribeToFilesAdded);
            control.state.extraFileAdded.unsubscribe(subscribeToFilesAdded);
        }
    };
})();
```

## Установка и сборка

```powershell
npm install
npm run build        # rollup + сборка стилей
npm run build:prod   # production-сборка (NODE_ENV=production)
npm run watch        # rollup --watch + gulp watch
```

- `copy-path.js` задаёт каталог вывода бандла: `CodeExecutorControl(skz)`.
- `rollup.config.js` собирает `src/Index.ts` в
  `CodeExecutorControl(skz)/extension.js` вместе с source map.
- `gulpfile.js` отвечает за сборку SCSS из `src/**/*.scss`. В текущей версии
  контрола стилей нет — компонент не рендерит разметку (`return null`).
- Готовый бандл `extension.js` и файл описателя
  `src/CodeExecutorControlDescription.xml` нужно разместить в папке `Plugins`
  веб-клиента.

## Использование

- **В конструкторе разметок** — подключение согласно имени из `.xml`-описателя.
  Файл описателя компонента предварительно помещается в папку `Plugins`
  веб-клиента, иначе контрол не будет виден в конструкторе. После этого
  контрол `CodeExecutor` добавляется на разметку и настраивается через его
  свойства.
- **В собственных компонентах** — подключение согласно документации React:
  импортируйте `CodeExecutor` из `./CodeExecutor` и передайте ему пропсы.

```tsx
import { CodeExecutor } from "./CodeExecutor";

export const MyControl = () => (
    <CodeExecutor
        code={`console.log("clicked", args);`}
        jsObjectConfig={`{ message: "Привет" }`}
        controlEvent="button1.click"
        timeoutMs={5000}
        pollingIntervalMs={100}
    />
);
```

### Пропсы

| Проп                 | Тип       | По умолчанию | Описание                                                                                  |
| -------------------- | --------- | ------------ | ----------------------------------------------------------------------------------------- |
| `code`               | `string`  | —            | JavaScript-код для выполнения. Обязательный.                                              |
| `jsObjectConfig`     | `string`  | `''`         | Строка с JS-объектом, ключи которого становятся переменными в `code`.                     |
| `executeImmediately` | `boolean` | `false`      | Выполнить код сразу после монтирования. При `true` поля события и таймаутов игнорируются. |
| `controlEvent`       | `string`  | —            | Источник события в формате `<имя_контрола>.<событие>`. Обязателен при `executeImmediately: false`. |
| `timeoutMs`          | `number`  | `5000`       | Максимальное время ожидания появления источника события.                                  |
| `pollingIntervalMs`  | `number`  | `100`        | Интервал проверки готовности источника события.                                           |

> Даже при `executeImmediately: true` проп `controlEvent` объявлен обязательным
> в интерфейсе пропсов — передавайте пустую строку, если событие не используется.

### Экспортируемые сущности

- `CodeExecutor` — React-компонент, выполняющий код и возвращающий `null`.
- `CodeExecutorControlParams` — параметры контрола Docsvision (`code`,
  `jsObjectConfig`, `executeImmediately`, `controlEvent`, `timeoutMs`,
  `pollingIntervalMs`).
- `ICodeExecutorControlState` — состояние контрола.
- `CodeExecutorControl` — класс контрола, наследующий `BaseControl`.
- Расширение глобального интерфейса `Window` полями `EXECUTIVE_LOGS`,
  `EXECUTIVE_RESULT` и `requestManager`.

## Состав расширения

| Файл                                        | Назначение                                                                 |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| `src/CodeExecutor.tsx`                      | React-компонент: подписка на событие, выполнение кода, логи и результат.   |
| `src/CodeExecutorDVControl.tsx`             | Класс контрола Docsvision и его параметры.                                 |
| `src/CodeExecutorControlDescription.xml`    | Описатель контрола для конструктора разметок.                              |
| `src/Index.ts`                              | Точка входа: регистрация расширения и контрола `CodeExecutor`.             |
| `CodeExecutorControl(skz)/extension.js`     | Собранный бандл расширения.                                                |

## Ограничения и особенности

- Контрол выполняет код **только в браузере** и не является заменой серверному
  расширению: серверные API и доступ к базе данных из него недоступны.
- Это **не песочница**. Скрипт получает полный доступ к `window`, DOM,
  `ServicesCollection`, `requestManager` и данным текущей страницы. Выполняйте
  только доверенный код.
- Код компилируется через `new Function`/`AsyncFunction`. Если в веб-клиенте
  действует строгая CSP без `unsafe-eval`, выполнение будет заблокировано.
- `window.EXECUTIVE_RESULT` и `window.EXECUTIVE_LOGS` — общие для всех
  экземпляров контрола на странице. При нескольких контролах результат будет
  соответствовать последнему завершившемуся запуску, а логи очищаются перед
  каждым запуском.
- `TimeoutMs` ограничивает только **ожидание источника события**, а не время
  выполнения скрипта. Бесконечный цикл или «зависший» `Promise` внутри `Code`
  не будут прерваны.
- `console` внутри скрипта — это объект только с методом `log`. Вызовы
  `console.warn`, `console.error`, `console.info` и других методов приведут к
  `TypeError`; для настоящей консоли браузера используйте `window.console`.
- `cleanup` распознаётся по наличию поля `cleanup` в возвращённом объекте. Если
  поле есть, но не является функцией, оно игнорируется, а `data` всё равно
  берётся из `executionResult.data`.
- Ошибки, выброшенные из `cleanup`, перехватываются и пишутся в консоль
  браузера, но не попадают в `window.EXECUTIVE_RESULT`.
- При неверном формате `ControlEvent` подписка не создаётся; в
  `window.EXECUTIVE_RESULT` записывается ошибка, а в консоль — сообщение с
  префиксом `[CodeExecutor]`.
- Значение `PollingIntervalMs` по умолчанию различается: `100` мс в
  React-компоненте и `250` мс в `.xml`-описателе.
- Компонент не имеет собственной вёрстки и стилей, поэтому не влияет на
  отображение страницы.

## Зависимости

- `react` `17.0.2` — хуки `useEffect`; компонент ничего не рендерит.
- `@docsvision/webclient` `~5.17.0` — `BaseControl`, `BaseControlParams`,
  `ControlImpl`, `ExtensionManager`, `Readonly`.
- `@docsvision/web` `~5.17.0` — типы и API веб-клиента.
- `@docsvision/webclient-extension-build` `~5.17.0`, `rollup`, `gulp`,
  `concurrently` — сборка расширения.