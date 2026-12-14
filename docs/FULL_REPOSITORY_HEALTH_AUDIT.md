# Full Repository Health Audit

## Проверка восстановления · 15 декабря 2026

**Текущий аудит открыт.** [Проверенная integration](https://github.com/spikeal8-maker/ASA-CAD/commit/6a027295c3114a27bd1eff2d9c7fc7640b6190b3) после #410 — `6a027295c3114a27bd1eff2d9c7fc7640b6190b3`. Снимок main — `cf55076e8538c09f1eb04e593d4aa89e83ab12d0`. Ниже отдельно сохранено решение по [предыдущему аудиту #236](https://github.com/spikeal8-maker/ASA-CAD/blob/4729222d055b70a43ef0a2a3eaa59c6a83365999/docs/FULL_REPOSITORY_HEALTH_AUDIT.md). Его приёмка относится к прежней ревизии.

В журнале после #236 подтверждены как минимум 7 срезов. Для #413 и #416 проверены финальные ревизии PR, независимые заключения агентов, фактические деревья слияния и CI после слияния. #312 остаётся на проверке, #410 содержит только ТЗ. Дополнительные слияния без подтверждённой приёмки автоматически к счётчику не добавлялись.

### Что воспроизведено на 6a02729

| Проверка | Наблюдение |
| --- | --- |
| Процесс, архитектура, типы и совместимость | Пройдены. Формат v4 совпадает с release manifest, сохранено шесть видов документов |
| Состав репозитория | 1089 файлов проекта, 500 проверены по лимитам, 14 фиксированных размеров, 6 исторических исключений. Семь групп одинаковых файлов в src, build и tests относятся к иконкам |
| Проекты и запуск | 61 локальный тест и 3 из 4 тестов раздачи прошли на Windows. Для последнего ОС отказала в создании тестовой символьной ссылки (EPERM). [Полный test:launcher в CI](https://github.com/spikeal8-maker/ASA-CAD/actions/runs/49413954786/job/152096428465) прошёл |
| Геометрия и время жизни объектов | 19 асинхронных проверок приложения, 10 для OpenCascade, 18 для топологических ссылок и 14 для освобождения ресурсов пройдены |
| Изолированный Chromium, сборка из исходников | Пять сценариев лаунчера, деталь со скруглением, пластина, втулка и кронштейн. После изменения стенки 8 → 12 → 20 → 12 мм, сохранения и открытия зазор в углах равен нулю. Документы и профиль владельца не использованы |
| STANDARD | 10 этапов, 16 случаев, 106 измерений и 20 прогревов. Исходники и измеритель неизменны, процессы завершены. Целевые нормативы производительности не утверждены |

### Критический дефект истории

На 6a02729 исключение подписчика после добавления эскиза B откатывало документ после изменения стеков. Воспроизведение — добавить A, отменить, подписать неисправную и исправную панели, добавить B. Команда ошибочно возвращает отказ, повтор A уже недоступен, вторая панель пропускает уведомление. Отключить подписчиков, добавить C и дважды отменить. Вторая отмена возвращает C из испорченной записи.

Ремонт проверяет `tests/m1/application.ts`. Обновление документа и истории завершается до уведомления. Ошибка одной панели диагностируется отдельно. Переход истории копирует исходящий документ, который ещё может быть доступен панели. Извлечённый закрытый снимок переходит в работу напрямую. Проверяются точные промежуточные состояния, ветвление, запоздалое изменение старой ссылки, пересчёт и доставка уведомлений.

### Где сосредоточена нагрузка

Медианы в миллисекундах для 8, 32 и 128 отрезков в STANDARD на указанном снимке. Для каждой строки истории на отрезок приходится три команды. Замеры истории включают пересчёт эскиза без твёрдого тела.

| Операция | 8 | 32 | 128 |
| --- | ---: | ---: | ---: |
| Решить эскиз | 2,36 | 4,82 | 26,22 |
| Выполнить все команды | 1,58 | 17,93 | 303,67 |
| Отменить все команды | 3,51 | 42,51 | 767,99 |
| Повторить все команды | 3,85 | 42,21 | 721,87 |
| Сохранить и прочитать в памяти | 0,23 | 0,59 | 1,06 |

Отмена 384 команд заняла около 2 мс на шаг. Рост суммарного времени при увеличении числа команд вчетверо указывает на стоимость полных снимков. Хранение полной копии на каждый шаг остаётся риском для длинных сеансов. Требуются отдельные измерения памяти до смены формата истории. Перестроение контрольной детали после смены ширины заняло 145 мс. Холодная инициализация OpenCascade в трёх новых процессах Node заняла 12,8–14,0 с. Время запуска в браузере нужно измерять отдельно.

### Контроль ремонта истории в #417

[Проверенный исходный код](https://github.com/spikeal8-maker/ASA-CAD/commit/513391a6df8524cebb1244c352eeacc93204592d). В повторном STANDARD пройдены все 16 случаев. На 384 переходах получены медианы отмены 311 мс и повтора 318 мс. Разницу отдельных запусков нельзя целиком приписать изменению кода.

Для сравнения в одном процессе выполнены два прогрева и восемь пар с чередованием версий. На одном документе со 128 отрезками изменяли один размер 100 раз, затем последовательно отменяли и повторяли. Совпали хеши всех 101 состояний. При мгновенном ответе тестового адаптера число глубоких копий на 100 отмен уменьшилось с 200 до 100. Медиана отмены всей серии снизилась с 284 до 134 мс, повтора с 278 до 134 мс. Ввод правок занял 138 мс против прежних 133 мс.

В отдельном опыте реальная пластина с вырезом Ø12 и скруглением R1 перестроена с 60 до 80 мм. С PlaneGCS и OpenCascade медиана одного шага отмены изменилась со 115 до 111 мс, повтора со 111 до 107 мс. При 46 проверках состояний совпали размеры, объём, две ссылки и состав операций, включая повторное открытие. Расчёт геометрии остаётся основной затратой. Эти цифры не определяют время от указателя до видимого кадра.

### Что удерживает допуск

- Контролёр /root сохраняет FUSION_OWNER_PRESSURE_20261125. Из 381 исходного файла с бюджетом 57 достигли 85% целевого размера, 26 выше цели. Перед следующей новой обязанностью выделить отдельный модуль и проверить границу. Особенно важны CadApplicationImpl, App, LiveSketchStage и DrawingWorkspace. С #236 потолок App снижен с 14388 до 13664 байт, CadViewport с 27370 до 27283. Рост OpenCascadePartRuntime с 12293 до 12901 в #313 остаётся долгом до следующего этапа.
- Манифест и lockfile vendor/toubkal совпадают с #236. Техническое решение по [#322](https://github.com/spikeal8-maker/ASA-CAD/issues/322) остаётся отдельной задачей. Результат проверки зависимостей за ноябрь нельзя переносить на текущую дату.
- Для закрытия аудита необходимы проверка ремонта истории на конечном SHA, независимое ревью и актуальное решение по долгам. Директива PRODUCT-RECOVERY требует демонстрации R4/R5. Отдельно нужны проверка совместимости с ASA Lab и решение P03. Смена этапа, выпуск и приёмка владельцем здесь не заявлены.

## Предыдущий аудит · Fusion, 25 ноября 2026

## Решение и точная база

**YELLOW_ACCEPTED — audit #236 принят техническим контролёром /root** по `OWNER_APPROVED_CONTINUOUS_ROADMAP_20261008`. Verified merge: `4729222d055b70a43ef0a2a3eaa59c6a83365999`; exact candidate `daa1333caa486383c600f1b40968e97163005d50`. 4/4 применимых PR checks PASS; independent-agent read-only APPROVE. CI synthetic tree совпадает с candidate; связь записана в #236. После merge baseline, M2 shell и integration guard PASS. Machine pointer возвращён в U2 в следующем docs/tasks checkpoint. Owner visual acceptance остаётся PENDING.

Измерен чистый integration **`a08b17c99bf8b3343008810ab5f9f398bd7a139d`** (#234). Actual main — **`9ea217f253b3348d34638841936fa79b75f95fa2`** (#235). Audit PR изменил документы/state и публичные агрегаты; audit/docs HEAD не называется измеренным продуктом.

После #225 приняты #226 Arc, #231 Circle, #228 launcher, #234 top bar — **4 permanent slices**. #230 Node pin — operational maintenance. Прежнее 2/3 устарело; cadence/integration/release triggers закрывает текущий аудит. **После приёмки и merge #236 счёт сброшен до 0.**

[Предыдущий #225 immutable](https://github.com/spikeal8-maker/ASA-CAD/blob/ae3f713f81d405733b887deaad0050f28f33af0b/docs/FULL_REPOSITORY_HEALTH_AUDIT.md): accepted `ae3f713`, audited `b8f700b`. Исторические measurement/pending literals и #217/#221 не изменены; previous snapshot сохранён.

## Наблюдаемые результаты

[Публичный summary](../spec/process/evidence/health-audit-fusion-20261125/summary.json) содержит только явно выбранные агрегаты, исходные SHA и hashes/counts закрытого evidence. Исходные execution streams, параметры частной среды и локальные пути в этот PR не входят.

| Проверка | Результат на a08b17c |
| --- | --- |
| Process/architecture/schema/decomposition | PASS; schema v3 |
| Repository hygiene / budgets | 726 first-party files; 337 budget-covered; 14 exact frozen, 6 grandfathered exceptions; PASS |
| Full web types | 0 diagnostics |
| Launcher unit/integration | 65 PASS |
| Protected Part/runtime | PASS; async ownership 10/10, stable topology 18/18 |
| Scoped wrapper lifetime | 14/14; 699 created / 0 live |
| Frozen STANDARD | 10 phases, 16 cases, 106 measured samples, 20 warmups; correctness/identity/cleanup PASS |
| Fresh package audit / import graph | 0 vulnerabilities, dev included; 288 sources, 0 unresolved literal imports, 0 affected runtime nodes |
| Ordinary browser | Launcher 5/5 и полный Protected Part PASS на отдельном чистом exact-source checkout |

Ordinary Protected Part: `60x40 → Extrude10 → face StableRef → Ø12 cut → FilletR1 → width80 → Save/Open → Ø14` с сохранением downstream fillet. Пользовательский browser profile не использовался; установленное приложение не менялось; временный сервер закрыт.

Первый runtime invocation был остановлен служебным IPC ограничением до выполнения теста. Тот же неизменённый test source успешно выполнен стандартным loader без CLI IPC. Исходный failure сохранён privately, не переименован в PASS.

Raw `acceptedBaseline:false` сохранён. Измерительная среда отличается от прежней; причинного сравнения скорости нет. CPU/GC/cache не контролировались; SLO, browser cold-start и whole-WASM heap не измерены. Package audit не доказывает безопасность всей ОС/runtime; статический graph не разрешает произвольные nonliteral imports. Upstream review повторно подтвердил [официальный Node22.23.5 security release](https://nodejs.org/en/blog/release/v22.23.5); scoped #230 closure не расширяется на остальные runtime.

## Архитектура, compatibility и долг

С audited b8f700b неизменны application/contracts/runtime, vendor source/package/lock. Каталог проектов использует существующие host envelopes, revision/idempotency, legacy recovery и migrations; чтение не переписывает данные. Один CadApplication/document/runtime/history сохраняет identity между представлениями. Schema v3 неизменна; повреждённый envelope не подменяется raw mirror при save. В рассмотренных новых owners не найден raw OCC/vendor store/второй persistent solver/history. Three.js остаётся renderer.

Независимый read-only review исходной продуктовой базы выполнен до авторства maintenance patch. Независимое review опубликованного patch выполнено /root/fusion_reference: APPROVE exact candidate; запись в #236. Новых подтверждённых P0/P1 core/compatibility blockers в проверенном объёме не обнаружено.

**FUSION_OWNER_PRESSURE_20261125 — scoped YELLOW:** 41 source owner ≥85% target, 20 выше target, hard/frozen violations 0. Owner — технический контролёр текущего Fusion slice. Gate: **focused review/extraction до новой ответственности в затронутом перегруженном owner; frozen owners не растут; применимый долг устранить до следующей milestone boundary**. Лимиты не повышаются. Особого внимания требуют CadViewport, LiveSketchStage, MarkingMenu, sketchCommands и LiveLineInput.

STATUS сокращён ниже target. Единственный exact duplicate в текущих src/build/tests — два SVG-алиаса spline; отдельная duplicate-архитектура не обнаружена. LICENSE/THIRD_PARTY_NOTICE — pre-beta; DETECT_ONLY / ADMIN_BRANCH_PROTECTION_NOT_ENFORCED — KNOWN_RISK.

Неполный Fusion UX не объявляется реализованным: Circle numeric presentation остаётся известным расхождением; Sketch/ViewCube/marking-menu parity, Numeric visual verdict и U2 целиком PENDING. UI не меняется этим audit PR, новые ДО/ПОСЛЕ captures N/A.

## Evidence и переход

Оригиналы **84 artifacts / 3 408 301 bytes** сохранены privately. Их lossless archive SHA256/length указаны в summary; проверено побайтное равенство каждому оригиналу. Raw first failure, subsequent success и measurement fields неизменны. Публичный summary не позволяет воспроизвести измерения без privately retained evidence и не выдаётся за полный raw-log или environment archive.

Фактический merge SHA записан в #184. Следующий запрошенный владельцем docs/tasks checkpoint синхронизирует U2 и cadence0; дальнейшая выдача зависит от live READY-контракта. Исходники продукта, runtime, schema и зависимости не меняются; main/deployment/final parity сохраняют отдельные owner gates.
