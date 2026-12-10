# ASA-CAD — актуальное состояние

Снимок: 2026-12-10, Москва. Live GitHub и `spec/process/active-work.v1.json` имеют приоритет.

## Действующая точка

**U2 IN_PROGRESS; директива владельца PRODUCT RECOVERY 2026-12-09 активна** (#307; восстановлена в #313 после регрессии tree-equivalent merge #311). Full Repository Health Audit #236 — **YELLOW_ACCEPTED**, merge `4729222d055b70a43ef0a2a3eaa59c6a83365999`, применимые gates PASS: [отчёт аудита](FULL_REPOSITORY_HEALTH_AUDIT.md). Cadence после #236: **4/3 — обязательный FULL AUDIT** (accepted: #303 Circle, #305 Fit, #309 camera/mapping stack, #311 SCENE01 v2.2; #312/#313 — independent review pending, не считаются). Аудит выполняется параллельно с оставшимися точками recovery.

Canonical `integration/ui-core-unification`: **`fcee31c52af00f8d90e5a4887728f4d6f06930b1`**.

**Точки recovery:** R1 scene/camera/project isolation — **CLOSED** (#309 `c2529a0`, #311 `2ec2a16`; карточка SCENE01 #306 закрыта с documented independent-review fallback, exact-head CI 8/8 и project-isolation browser evidence; render-body beginScene lifecycle — focused review). R2 создание/редактирование эскиза — **CLOSED** (demo №1 «Монтажная пластина»: 100×40 + размеры + H/V + extrude 10 + отверстие Ø10; parametric edit 80→100, Undo/Redo, save/reopen, KOMPAS-режим; стендовые дефекты #1/#2 исправлены в #312 `fcee31c`). R3 solid body через настоящий B-Rep — **IN_PROGRESS** (demo №2 «Фланцевая втулка»: фланец Ø90×10 + эскиз на верхней грани Ø60; дефект #3 — single-extrude gate и отсутствие fuse в runtime — исправлен в #313: `BRepAlgoAPI_Fuse_3` union + снятие gate + kernel/eligibility регрессии). R4 parametric rebuild и R5 stable docker + save/reopen + ASA Lab portability — **PENDING**.

**Стенд:** `asa-cad-preview-live` на http://asa-cad-299.localhost:8090 (image `:fcee31c`, label `io.asa.cad.preview.source=fcee31c`); сравнение `asa-cad-main-recovery` на :18091 (main `9ea217f`). Стендовые дефекты оформлены issues: edit размеров в solid mode под sketch-камерой; Delete key не привязан к удалению сущности эскиза; H/V-прямоугольник деформируется при смене ширины; persistence подсказки выбора плоскости / повторный выбор для удаления.

Очередь: [#237](https://github.com/spikeal8-maker/ASA-CAD/issues/237), [ТЗ](FUSION_BROWSER_SPEC.md), [протокол](FUSION_AGENT_WORKFLOW.md), [реестр](../spec/process/fusion-tasks.v1.json). Диспетч новых feature-задач приостановлен до доказательства и демонстрации базового пользовательского сценария (resumeRoadmap). Полный Sketch/U2 и visual parity не приняты.

## Выпущено

Launcher #228/#233 и top bar #234/#235 — **RELEASED_TO_MAIN**, main **`9ea217f253b3348d34638841936fa79b75f95fa2`**. Главная: KOMPAS/Fusion/Vassalite; Vassalite недоступен без исходников. Смена оболочки через лаунчер; выход по ASA CAD с dirty guard. Релиз владельца не означает full visual parity.

Arc #226, Circle #231 и Rectangle #224 технически доказаны отдельно. Numeric Line/Arc/Circle visual acceptance PENDING. Полный Sketch, ViewCube/marking-menu parity и U2 целиком не приняты.

## Канон и ограничения

KOMPAS `src/web/kompas`, Fusion `src/web/fusion`; **один владелец состояния**, CadApplication/CadDocument/history/persistence; typed actions → ASA adapters → PlaneGCS/OpenCascade B-Rep; Three.js — отображение. Six document kinds: Part, Assembly, Drawing, Fragment, Specification, Text; готовность различается. U1A/U1B/U1C приняты #195/#196; legacy cleanup #208. Frozen #170: `ui-reference-20261004`.

**FUSION_OWNER_PRESSURE_20261125:** owner /root; 41 source owner ≥85% target, 20 выше target по аудиту. До новой ответственности — focused extraction/review; frozen owners не растут, бюджеты не повышаются. Применимый долг закрыть до следующей milestone boundary. Каждый permanent slice проходит quality gate; после трёх accepted slices и на обязательных границах — Full Audit. Рост frozen owners в defect-fix срезах оценён по debt-гейту #236: CadViewport 27256→27514 (#312) и OpenCascadePartRuntime 12293→12901 (#313) — точечные правки в рамках дефекта, extraction до следующей milestone boundary.

WEB-TYPES/VENDOR-LIFETIME/DEPENDENCIES закрыты #218–#220. NODE_SECURITY_RELEASE_20261111_PENDING закрыт #230 для CI/build Node22.23.5; остальные runtime отдельно. LICENSE/THIRD_PARTY_NOTICE — pre-beta. DETECT_ONLY / ADMIN_BRANCH_PROTECTION_NOT_ENFORCED — KNOWN_RISK.

OWNER_APPROVED_CONTINUOUS_ROADMAP_20261008: PR → exact CI/ordinary proof/independent review → technical integration merge. Main/production/final visual parity требуют решения владельца. Сохранять совместимость пользовательских документов и protected Part regression; U3–U5 только после своих prerequisite gates. Проверенный merge SHA записывается в #184; machine pointer/STATUS согласуются на границе среза.
