# Статус на програмата AICS-20

Файлът се генерира от `TASKS.json` с `python scripts/roadmap/aics20.py render`. Не го редактирайте на ръка.

Последна промяна (UTC): 2026-12-26 17:58 · клон `feature/aics-20` · база `179d847`

„Проверено локално“ значи в изолирана тестова среда. Нищо от новото не е публикувано, освен ако колоната „Публично“ не казва друго.

| Статус | Брой |
| --- | --- |
| TODO | 0 |
| IN_PROGRESS | 0 |
| PARTIAL | 2 |
| BLOCKED | 0 |
| VERIFIED_LOCAL | 18 |
| Общо | 20 |

| ID | Модул | Статус | Публично | Критерии с доказателство | Блокер |
| --- | --- | --- | --- | --- | --- |
| A01 | Бърз избор според бизнес проблем | VERIFIED_LOCAL | VERIFIED_LIVE | 5 от 5 | – |
| A02 | Препоръка на подходящ инструмент | VERIFIED_LOCAL | VERIFIED_LIVE | 5 от 5 | – |
| A03 | Едно резюме от всички инструменти | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 7 от 7 | – |
| A04 | ROI: праг на рентабилност и сравнение | VERIFIED_LOCAL | VERIFIED_LIVE | 6 от 6 | – |
| A05 | Конфигуратор с ясно обяснение за обхвата | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 4 от 4 | – |
| A06 | Обща стойност на проекта и поддръжката | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 5 от 5 | – |
| A07 | Интерактивни демонстрации с разклонения | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 5 от 5 | – |
| A08 | Кратка консултация и подробно запитване | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 7 от 7 | – |
| A09 | Портфолио с проверими собствени проекти | PARTIAL | DEPLOYED_UNVERIFIED | 4 от 4 | Историята за „Модерна кухня“ е чернова: липсват потвърдени от собственика факти. |
| A10 | CRM с пълен произход на запитването | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 5 от 5 | – |
| A11 | Приоритети и следващо действие за търговеца | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 6 от 6 | – |
| A12 | От запитване до оферта и обхват | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 5 от 5 | – |
| A13 | Клиентски проект с ясна следваща стъпка | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 5 от 5 | – |
| A14 | Документи, промени на обхвата и предаване | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 5 от 5 | – |
| A15 | Избор на поддръжка и AI Managed Services | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 4 от 4 | – |
| A16 | Месечен отчет за стойността на поддръжката | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 5 от 5 | – |
| A17 | Непрекъснат път между сайта и телефона | PARTIAL | DEPLOYED_UNVERIFIED | 5 от 5 | Няма проба на истински Android телефон и iPhone; резюмето в приложението е изключено до нова подписана версия. |
| A18 | Намираемост, скорост и достъпност | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 5 от 5 | – |
| A19 | Измерване без излишно проследяване | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 6 от 6 | – |
| A20 | Контролен панел и проверка на готовността | VERIFIED_LOCAL | DEPLOYED_UNVERIFIED | 6 от 6 | – |

| Сценарий | Какво доказва | Резултат | Бележка |
| --- | --- | --- | --- |
| R01 | Магазин, BG, телефон: проблем, инструмент, демо, резюме, CRM | PASS | – |
| R02 | Финансов ръководител, EN: Finder → Team → ROI, сравнение, без суми | PASS | – |
| R03 | Консултация без регистрирана фирма и без маркетинг | PASS | – |
| R04 | Магазин, ERP и поддръжка без цена за ERP | PASS | – |
| R05 | Два клика и прекъсната връзка след записа | PASS | – |
| R06 | Предложение, нова версия, изтичане, одобрение и отказ | PASS | – |
| R07 | Проект от приета оферта, две организации, предаване | PASS | – |
| R08 | Поддръжка на AI процес, месец с липсващ източник | PASS | – |
| R09 | QR, Android, iPhone, офлайн резюме | BLOCKED | Страницата, QR адресът, файлът и обновяването на емулатор минават; липсва проба на истински Android и iPhone. |
| R10 | Всичко изключено, после модул по модул | PASS | – |
| R11 | Отказ от проследяване и консултация | PASS | – |
| R12 | Строгият валидатор се проваля по правилните причини | PASS | – |

| Тест | Резултат | UTC | Команда |
| --- | --- | --- | --- |
| T-REGISTER | PASS | 2026-12-26T14:12:17Z | `python scripts/roadmap/test_aics20.py` |
| T-API | PASS | 2026-12-26T14:12:20Z | `python -m pytest -q (целият пакет, шест части)` |
| T-API-LINT | PASS | 2026-12-26T14:12:42Z | `ruff check . && ruff format --check .` |
| T-WEB | PASS | 2026-12-26T14:12:51Z | `npx vitest run (целият пакет)` |
| T-WEB-TYPES | PASS | 2026-12-26T14:13:28Z | `npx tsc --noEmit && npx eslint src` |
| T-PARITY | PASS | 2026-12-26T14:13:45Z | `сравнение на общите JSON файлове, docs_sync.py --check` |
| T-MIGRATIONS | PASS | 2026-12-26T14:13:48Z | `alembic 0032 → 0038 върху 20 000 запитвания, стара версия на API, downgrade, отказ при нови данни, dump и restore` |
| T-E2E-DEFAULT | PASS | 2026-12-26T14:13:50Z | `playwright test (всички модули изключени)` |
| T-E2E-COMMERCIAL | PASS | 2026-12-26T14:14:11Z | `playwright test, E2E_COMMERCIAL_STACK=1 (всички нови модули включени)` |
| T-E2E-NOBASKET | PASS | 2026-12-26T14:14:30Z | `playwright test, модулите включени, кошницата изключена` |
| T-E2E-LEGAL | PASS | 2026-12-26T14:14:50Z | `playwright test, E2E_LEGAL_STACK=1 (акаунти, проекти, документи)` |
| T-E2E-PORTAL | PASS | 2026-12-26T14:15:10Z | `playwright test, E2E_REQUIRE_PORTAL=1` |
| T-E2E-SWITCHES | PASS | 2026-12-26T14:15:30Z | `playwright test switches, 11 конфигурации` |
| T-E2E-BROWSERS | PASS | 2026-12-26T14:15:50Z | `playwright test, E2E_BROWSERS=firefox,webkit` |
| T-R05-COUNTS | PASS | 2026-12-26T14:16:19Z | `project-brief.spec.ts и броене на записите с psql` |
| T-LINKS | PASS | 2026-12-26T14:16:45Z | `python scripts/roadmap/link_matrix.py` |
| T-PATHS | PASS | 2026-12-26T14:17:20Z | `node perf/paths.mjs, 3 повторения преди и след` |
| T-PERF | PASS | 2026-12-26T14:17:34Z | `node perf/lighthouse.mjs, 3 повторения преди и след` |
| T-MOBILE | PASS | 2026-12-26T14:17:02Z | `npm run sync:check, lint, typecheck, test --runInBand, check:scripts, doctor, bundle:android, bundle:ios` |
| T-LIVE-APP | PASS | 2026-12-26T14:17:09Z | `сваляне на публичния файл и сравнение на версия, размер и SHA-256 с сайта` |
| T-APP-UPDATE | PASS | 2026-12-26T14:17:12Z | `инсталиране на 0.1.0, проект, обновяване до 0.1.1` |
| T-PHONE-ANDROID | NOT_RUN | – | `ръчна проба на Android телефон` |
| T-PHONE-IPHONE | NOT_RUN | – | `ръчна проба на iPhone` |
| T-DEPS | PASS | 2026-12-26T14:17:15Z | `pip-audit, npm audit --omit=dev` |
| T-DOCS | PASS | 2026-12-26T14:17:17Z | `преглед на docs/ANALYTICS.md и предложението за експеримент` |
