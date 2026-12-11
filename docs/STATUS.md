# ASA-CAD — актуальное состояние

Снимок: 2026-12-11, Москва. Live GitHub и `spec/process/active-work.v1.json` имеют приоритет.

## Действующая точка

**FULL_REPOSITORY_HEALTH_AUDIT (Full Repository Health Audit) активирован (cadence 5/3); директива владельца PRODUCT RECOVERY 2026-12-09 активна** (#307; восстановлена в #313 после регрессии tree-equivalent merge #311). Cadence после #236: **5/3 — обязательный FULL AUDIT** (accepted: #303 Circle, #305 Fit, #309 camera/mapping stack, #311 SCENE01 v2.2, #313 union-capable extrude merge `de3e0e7` после independent review APPROVE; #312 — independent review pending, не считается).

Canonical `integration/ui-core-unification`: **`1cba1cabc1d660d593ecdbb70dc49fa7f5b3fea9`** (#321, Full Repository Health Audit активирован).

**Визуальное восстановление (OWNER VISUAL RED #184):** BEFORE-доказательства сняты на стенде `fcee31c` (`test-results/visual-red-before-20261211/`); кандидат **#318** (`task/visual-recovery-viewport` @ `dfe99fca`, CI 9/9, independent review APPROVE presentation-only) **FROZEN по CONTROLLER P1** (discussion_r4888270721): подъём frozen-потолка `CadViewport.tsx` 27514→28496 против owner-контракта; не смержен, не опубликован. Коррекция: extract lighting/presentation helper с исходным потолком 27514 + exact CI + свежий независимый review + Full Audit + staged BEFORE/AFTER + rollback. Исполнитель — только `polza/deepseek-v4.1-flash-1017`; auth-зонд 11.12.2026 — «Неверные учётные данные авторизации», fallback запрещён. Трек стоит до подтверждения учётных данных. **Обновление 11.12.2026:** polza недоступна; владелец в чате разрешил выполнить P1-корректный срез на той же модели (DeepSeek V4.1 Flash 1017) через штатный endpoint — ветка `task/visual-recovery-p1`: свет вынесен в `src/web/viewport/ViewportLighting.ts`, `CadViewport.tsx` сжат до 27283 байт, потолок опущен 27514→27283 (не поднят).

**Точки recovery:** R1 scene/camera/project isolation — **CLOSED** (#309 `c2529a0`, #311 `2ec2a16`; карточка SCENE01 #306 закрыта с documented independent-review fallback, exact-head CI 8/8 и project-isolation browser evidence; render-body beginScene lifecycle — focused review). R2 создание/редактирование эскиза — **CLOSED** (demo №1 «Монтажная пластина»: 100×40 + размеры + H/V + extrude 10 + отверстие Ø10; parametric edit 80→100, Undo/Redo, save/reopen, KOMPAS-режим; стендовые дефекты #1/#2 исправлены в #312 `fcee31c`). R3 solid body через настоящий B-Rep — **CLOSED** (#313 `de3e0e7` union-capable extrude; live proof: demo №2 «Фланцевая втулка» фланец Ø90×10 + втулка Ø60×30 union bodies=1 + сквозное отверстие Ø30 через HoleWizard, save/reload; demo №3 «Кронштейн» основание 80×40×10 + стенка union + Ø8 cut через KOMPAS-поверхность того же документа, save/reload). R4 parametric rebuild и R5 stable docker + save/reopen + ASA Lab portability — **PENDING**.

**Стенд:** `asa-cad-preview-live` на http://asa-cad-299.localhost:8090 (image `:0528521` = дерево `de3e0e7`, label `io.asa.cad.preview.source=0528521`; rollback `:fcee31c` сохранён); сравнение `asa-cad-main-recovery` на :18091 (main `9ea217f`). Наблюдения оформлены issues: #319 (cut: один внешний контур, доступность только после extrude), #320 (snap притягивает окружности к началу координат), дополнение к #314 (Delete/drag с первой попытки).

Очередь: [#237](https://github.com/spikeal8-maker/ASA-CAD/issues/237), [ТЗ](FUSION_BROWSER_SPEC.md), [протокол](FUSION_AGENT_WORKFLOW.md), [реестр](../spec/process/fusion-tasks.v1.json). Диспетч новых feature-задач приостановлен до доказательства и демонстрации базового пользовательского сценария (resumeRoadmap). Полный Sketch/U2 и visual parity не приняты.

## Выпущено

Launcher #228/#233 и top bar #234/#235 — **RELEASED_TO_MAIN**, main **`9ea217f253b3348d34638841936fa79b75f95fa2`**. Главная: KOMPAS/Fusion/Vassalite; Vassalite недоступен без исходников. Смена оболочки через лаунчер; выход по ASA CAD с dirty guard. Релиз владельца не означает full visual parity.

Arc #226, Circle #231 и Rectangle #224 технически доказаны отдельно. Numeric Line/Arc/Circle visual acceptance PENDING. Полный Sketch, ViewCube/marking-menu parity и U2 целиком не приняты.

## Канон и ограничения

KOMPAS `src/web/kompas`, Fusion `src/web/fusion`; **один владелец состояния**, CadApplication/CadDocument/history/persistence; typed actions → ASA adapters → PlaneGCS/OpenCascade B-Rep; Three.js — отображение. Six document kinds: Part, Assembly, Drawing, Fragment, Specification, Text; готовность различается. U1A/U1B/U1C приняты #195/#196; legacy cleanup #208. Frozen #170: `ui-reference-20261004`.

**FUSION_OWNER_PRESSURE_20261125:** owner /root; 41 source owner ≥85% target, 20 выше target по аудиту. До новой ответственности — focused extraction/review; frozen owners не растут, бюджеты не повышаются. Применимый долг закрыть до следующей milestone boundary. Каждый permanent slice проходит quality gate; после трёх accepted slices и на обязательных границах — Full Audit. Рост frozen owners в defect-fix срезах оценён по debt-гейту #236: CadViewport 27256→27514 (#312) и OpenCascadePartRuntime 12293→12901 (#313) — точечные правки в рамках дефекта, extraction до следующей milestone boundary.

WEB-TYPES/VENDOR-LIFETIME/DEPENDENCIES закрыты #218–#220. NODE_SECURITY_RELEASE_20261111_PENDING закрыт #230 для CI/build Node22.23.5; остальные runtime отдельно. LICENSE/THIRD_PARTY_NOTICE — pre-beta. DETECT_ONLY / ADMIN_BRANCH_PROTECTION_NOT_ENFORCED — KNOWN_RISK.

OWNER_APPROVED_CONTINUOUS_ROADMAP_20261008: PR → exact CI/ordinary proof/independent review → technical integration merge. Main/production/final visual parity требуют решения владельца. Сохранять совместимость пользовательских документов и protected Part regression; U3–U5 только после своих prerequisite gates. Проверенный merge SHA записывается в #184; machine pointer/STATUS согласуются на границе среза.
