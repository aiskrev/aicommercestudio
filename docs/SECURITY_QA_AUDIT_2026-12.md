# Одит на сигурността и качеството на живия сайт — декември 2026

**Обект:** https://ai-commercestudio.com (производство), сравнено с кода на `main` (`4914f38`) и с документите в `docs/`.
**Дата на проверките:** 2026-12-01, 20:45–22:30 UTC.
**Метод:** само пасивни проверки или такива с минимално натоварване. Не са изпратени реални запитвания или оферти и не е стартиран
външен работен поток. Нямаше натоварващи тестове, налучкване на пароли или експлоатация. DNS, Cloudflare и производствената
конфигурация не са променяни и нищо не е внедрявано.
**Инструменти:** всички работят в Docker на машината на собственика.

| Инструмент | Употреба |
| --- | --- |
| `alpine:3.22` с `curl`, `dig`, `openssl`, `nmap --script ssl-enum-ciphers` | HTTP, TLS, DNS |
| `node:26-alpine` | HTTP обхождане на sitemap, `npm audit` |
| `python:3.13-slim` | `pip-audit` |
| `mcr.microsoft.com/playwright:v1.65.1-noble` с `@axe-core/playwright` 4.14.1 | изобразени страници, достъпност, адаптивност |
| Lighthouse 13.5.0 (`apps/web/e2e/perf/lighthouse.mjs`) | производителност и оценки на страниците |

Браузърните сценарии прекъсват в браузъра всяка заявка `POST`/`PATCH`/`DELETE` към `/api/`, така че нито една форма не стига
до сървъра. Скриптовете и суровите резултати (`crawl.json`, `qa.json`, Lighthouse JSON) са извън хранилището, в папката с бележки
на сесията.

**Свързани документи:**
- [docs/audits/SECURITY_FINDINGS_2026-11-18.md](audits/SECURITY_FINDINGS_2026-11-18.md)
- [docs/audits/TLS_HARDENING_2026-11-18.md](audits/TLS_HARDENING_2026-11-18.md)
- [docs/audits/ORIGIN_SECURITY_2026-11-18.md](audits/ORIGIN_SECURITY_2026-11-18.md)
- [DNS_MAILBOX_VERIFICATION.md](DNS_MAILBOX_VERIFICATION.md)
- [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md)

Където находка повтаря по-стара, е посочен нейният идентификатор.

## Обобщение

| Тежест | Брой | Находки |
| --- | --- | --- |
| Критична | 0 | – |
| Висока | 0 | – |
| Средна | 4 | SQ-01 TLS 1.0/1.1; SQ-02 няма DMARC; SQ-03 обфускация на имейла от Cloudflare; SQ-04 остарял Next.js в `feature/commercial-expansion` |
| Ниска | 12 | SQ-05 … SQ-15, SQ-24 |
| Информация | 8 | SQ-16 … SQ-23 |

Критични и високи находки на живия сайт няма. Добре са защитени:
- **Заглавки за сигурност:** CSP, `X-Frame-Options`, `nosniff`, HSTS, COOP.
- **Пренасочвания:** работят правилно и няма open redirect.
- **Открити файлове:** няма (`.git`, `.env`, архиви, source maps).
- **API:** административният API връща 401; CORS отхвърля чужд произход; валидацията връща 422 без следи от стека.
- **Външни скриптове:** няма.
- **Бисквитки:** няма бисквитки преди съгласие.
- **Отразен XSS:** няма.
- **Зависимости за production:** нямат известни уязвимости (`npm audit --omit=dev` и `pip-audit`).

Качеството също е високо:
- 264 адреса от sitemap (132 BG и 132 EN) отговарят с 200.
- canonical, hreflang и JSON-LD са консистентни навсякъде.
- axe не открива нарушения на 17 от 19 страници.
- Няма хоризонтално превъртане при 320–1440 px.
- `prefers-reduced-motion` спира всички безкрайни анимации.
- Lighthouse дава 100 за достъпност, добри практики и SEO навсякъде; производителността е 99–100 на десктоп и 69–91 на
  мобилен профил (SQ-24).

---

## Находки за сигурността

### SQ-01 — Cloudflare приема TLS 1.0 и TLS 1.1 · **Средна** · (повтаря TLS-01, все още отворена)

**Адрес:** `ai-commercestudio.com:443` (ръбът на Cloudflare).

**Доказателство:**
```
$ nmap -Pn -p 443 --script ssl-enum-ciphers ai-commercestudio.com
|   TLSv1.0:  TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA, TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA
|   TLSv1.1:  TLS_ECDHE_ECDSA_WITH_AES_128_CBC_SHA, TLS_ECDHE_ECDSA_WITH_AES_256_CBC_SHA
|   TLSv1.2:  … CBC_SHA, CBC_SHA256/384, GCM, CHACHA20_POLY1305
|   TLSv1.3:  AES_128_GCM, AES_256_GCM, CHACHA20_POLY1305
```
Сертификатът е наред:
```
$ openssl s_client -connect ai-commercestudio.com:443 | openssl x509 -noout -subject -issuer -dates
subject=CN=ai-commercestudio.com   issuer=Let's Encrypt YE1
notAfter=Feb  1 14:58:08 2027 GMT   SAN: *.ai-commercestudio.com, ai-commercestudio.com
```

**Риск:** остарели протоколи и CBC шифри. Това понижава оценката от SSL Labs (B на 2026-11-18) и противоречи на PCI DSS и на
добрите практики. Реално прихващане е малко вероятно.

**Поправка (собственик, в таблото на Cloudflare):**
1. Отворете **SSL/TLS → Edge Certificates → Minimum TLS Version** и изберете **TLS 1.2**.
2. По желание ограничете шифрите (Cipher suites, „Modern“).
3. Проверете с `scripts/verify-tls.sh`.

Подробният план и стъпките за връщане са в [TLS_HARDENING_2026-11-18.md](audits/TLS_HARDENING_2026-11-18.md).

### SQ-02 — Домейнът няма DMARC; SPF е `~all`; няма DKIM · **Средна** · (нова като DNS находка)

**Адрес:** DNS зона `ai-commercestudio.com`. Публичният адрес `contact@ai-commercestudio.com` е в този домейн.

**Доказателство:**
```
$ dig +short TXT ai-commercestudio.com
"v=spf1 include:_spf.mx.cloudflare.net ~all"
$ dig +short TXT _dmarc.ai-commercestudio.com
(празно)
$ dig +short TXT {default,google,selector1,selector2,k1,mail,dkim,s1,s2,resend,mx}._domainkey.ai-commercestudio.com
(празно за всички)
$ dig +short MX ai-commercestudio.com
route1/2/3.mx.cloudflare.net (Cloudflare Email Routing)
```

**Риск:** без DMARC получателите не получават указание какво да правят с писма, които подправят адреса на подателя
`@ai-commercestudio.com`. Измамни писма „от името на студиото“ към клиенти минават по-лесно. SPF `~all` е само мек отказ.

**Поправка (собственик, DNS в Cloudflare):**
1. Публикувайте `_dmarc TXT "v=DMARC1; p=none; rua=mailto:<наблюдаван адрес>; adkim=s; aspf=s"`. Cloudflare има безплатно
   „DMARC Management“, което събира отчетите.
2. След 2–4 седмици чисти отчети: `p=quarantine`, после `p=reject`.
3. Ако домейнът изобщо не изпраща поща (само приема през Email Routing), може директно `p=reject`. В този случай SPF може да
   остане за пренасочването.
4. Щом бъде избран доставчик за изходяща поща, добавете неговия DKIM и `include:` в SPF.

Отметките са в [DNS_MAILBOX_VERIFICATION.md](DNS_MAILBOX_VERIFICATION.md).

### SQ-03 — Cloudflare „Email Address Obfuscation“ променя HTML на страниците · **Средна** · (нова)

**Адрес:** всички страници с имейл адрес, например `https://ai-commercestudio.com/bg/kontakti`, `/bg` и footer-а.

**Доказателство:**
```
$ curl -s https://ai-commercestudio.com/bg/kontakti | grep -o '<span class="__cf_email__"[^<]*</span>' | head -1
<span class="__cf_email__" data-cfemail="f5969a9b…">[email&#160;protected]</span>
$ curl -s https://ai-commercestudio.com/bg | grep -o '/cdn-cgi/[^"]*email[^"]*' | sort -u
/cdn-cgi/l/email-protection#…
/cdn-cgi/scripts/5c5dd728/cloudflare-static/email-decode.min.js
```
JSON-LD остава непроменен: `"email":"contact@ai-commercestudio.com"`.

**Риск и въздействие:**
- Cloudflare вмъква скрипт, който не е в хранилището. CSP го допуска само защото идва от `'self'`.
- Без JavaScript, в четци, при копиране от изходния код и за ботове, които не изпълняват JS, адресът изглежда
  като `[email protected]`.
- Защитените данни за контакт (CLAUDE.md, `company.ts`) на практика се показват различно от одобрения източник, а тестовете
  за защитено съдържание не могат да го забележат, защото промяната става на ръба.
- Конзолни грешки при хидратация не се наблюдават.

**Поправка (собственик):** Cloudflare → **Scrape Shield → Email Address Obfuscation → Off**. Може и само за зоната, с
Configuration Rule „Email Obfuscation: Off“. След това проверете:
```
curl -s https://ai-commercestudio.com/bg/kontakti | grep -c __cf_email__   # → 0
```
Промяна в кода не е нужна.

### SQ-04 — Клонът `feature/commercial-expansion` е на Next.js 16.4.2 с 7 известни уязвимости · **Средна** (за клона; производството не е засегнато)

**Адрес:** `apps/web/package.json` и `package-lock.json` в `feature/commercial-expansion`.

**Доказателство:**
```
# feature/commercial-expansion
$ npm audit --package-lock-only --omit=dev
next  16.0.0 - 16.4.4   Severity: moderate
  GHSA-pc58-hwjq-p385  Cross-client response injection and disclosure in self-hosted Next.js applications forwarding fetched responses
  GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8, GHSA-7qx7-33qx-rqx2, GHSA-f3mh-rxg3-f5g2, GHSA-rhh4-g77r-r9qj, GHSA-vvgp-ww4w-46vf
# main и производството
$ git show origin/main:apps/web/package.json | grep '"next"'      →  "next": "16.4.6"
$ curl -s https://ai-commercestudio.com/_next/static/chunks/3lbm-r_1xmrrq.js | grep -o 'version:"16[^"]*"'
version:"16.4.6"
$ npm audit --package-lock-only --omit=dev   (main)  →  found 0 vulnerabilities
```

**Риск:** GHSA-pc58-hwjq-p385 описва точно шаблона на `/api/[...path]/route.ts`, който препраща `fetch` отговор към браузъра.
Производството и `main` са на поправената версия 16.4.6. Ако дългият клон бъде внедрен, без първо да се слее `main` в него,
уязвимостта ще се върне.

**Поправка:** слейте `origin/main` в `feature/commercial-expansion` преди всеки Release на този клон. Като предпазна мярка в
`release.yml` може да се добави `npm audit --omit=dev --audit-level=moderate`.

### SQ-05 — Няма `security.txt` · **Ниска** · (N-01, кодът е готов, чака решение)

**Адрес:** `https://ai-commercestudio.com/.well-known/security.txt`.

**Доказателство:**
```
$ curl -s -o /dev/null -w "%{http_code}\n" https://ai-commercestudio.com/.well-known/security.txt
404
```
Маршрутът `apps/web/src/app/.well-known/security.txt` съществува, но връща 404, докато не са зададени `SECURITY_CONTACT` и
`SECURITY_TXT_EXPIRES`.

**Поправка (собственик):** изберете наблюдаван адрес за доклади за уязвимости и задайте двете променливи в Release
(`SECURITY_TXT_EXPIRES` до 1 година напред). Не въвеждайте телефона или имейла на ръка извън `company.ts` (CLAUDE.md).

### SQ-06 — Няма CAA запис · **Ниска** · (CERT-01, отворена)

**Доказателство:** `dig +short CAA ai-commercestudio.com` връща празен резултат.

**Риск:** всеки публичен удостоверителен орган може да издаде сертификат за домейна. Рискът е малък, защото Cloudflare
наблюдава CT логовете.

**Поправка:**
1. Добавете CAA за всички издатели, които Cloudflare ползва за Universal SSL: `letsencrypt.org`, `pki.goog`, `ssl.com` и
   `digicert.com`, плюс `iodef` към наблюдаван адрес.
2. Внимание: [DEPLOYMENT.md](DEPLOYMENT.md) (ред 62) предлага **само** `letsencrypt.org`. Зад Cloudflare това може да спре
   подновяването на сертификата на ръба. Поправете и документа (SQ-21).

### SQ-07 — DNSSEC не е включен · **Ниска** · (нова)

**Доказателство:** `dig +dnssec +short DS ai-commercestudio.com` връща празен резултат.

**Риск:** подправяне на DNS отговори при уязвим resolver. Рискът е малък заради HSTS.

**Поправка:**
1. Cloudflare → **DNS → Settings → DNSSEC → Enable**.
2. Добавете DS записа при регистратора.
3. Проверете с `dig +dnssec DS ai-commercestudio.com`.

### SQ-08 — CSP допуска `'unsafe-inline'` за скриптове · **Ниска** · (SEC-04, приет риск)

**Доказателство:**
```
content-security-policy: default-src 'self'; script-src 'self' 'unsafe-inline'; … frame-ancestors 'none'; object-src 'none'
```

**Риск:** CSP не спира вмъкнат inline скрипт, ако някога се появи XSS. Отразен XSS при този одит не е открит.

**Поправка:** пътят е в SEC-04 (nonce през `proxy.ts`, първо `Report-Only` в тестова среда). Той струва статичния кеш на
публичните страници, затова остава съзнателно решение.

### SQ-09 — Входът на персонала е публично достижим · **Ниска** · (N-02, вече наблюдавано)

**Доказателство:**
```
/admin        307 → /admin/login?next=%2Fadmin
/admin/login  200 text/html  (x-robots-tag: noindex, nofollow; cache-control: no-store)
```
Отговорът идва директно, без пренасочване към Cloudflare Access.

**Риск:** опити за вход отвън. Смекчаващи мерки: Argon2id, ограничения по IP и имейл, заключване, TOTP. Последното е **по
подразбиране не е задължително** (`ADMIN_MFA_REQUIRED=false`, SEC-A02).

**Поправка (собственик):**
1. Cloudflare Zero Trust → Access application за `ai-commercestudio.com/admin*` с политика „само вашият имейл“.
2. След `mfa-status` с `missing: 0` задайте `ADMIN_MFA_REQUIRED=true`.

### SQ-10 — Уязвимости в dev зависимостите на `apps/web` · **Ниска** · (нова)

**Адрес:** `apps/web/package-lock.json` (`main`).

**Доказателство:**
```
$ npm audit --package-lock-only
cross-spawn 7.0.0 - 7.0.6   Severity: critical   GHSA-ghv9-86vm-4v8m (Command injection on Windows when spawning batch files)
minimatch 7.0.0 - 11.0.7    Severity: moderate   GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4
8 vulnerabilities (7 moderate, 1 critical)    — всички през eslint / typescript-eslint
$ npm audit --package-lock-only --omit=dev   →  found 0 vulnerabilities
$ pip-audit -r apps/api/requirements.txt / requirements-dev.txt   →  No known vulnerabilities found
```

**Риск:** засяга само инструментите за разработка и CI, не и производството. `cross-spawn` е опасен само в Windows с
недоверени аргументи.

**Поправка:** `npm audit fix` (без `--force`) в `apps/web`, отделен PR и пълно CI. Dependabot ще го направи седмично, ако
групата `web-minor-and-patch` включва транзитивните зависимости.

### SQ-11 — Заглавки разкриват инфраструктурата · **Ниска** · (`via` е наблюдаван и в CLOUDFLARE_PRODUCTION_CONFIG_REVIEW)

**Доказателство:**
```
via: 1.1 Caddy
x-nextjs-cache: HIT
x-nextjs-prerender: 1
x-nextjs-stale-time: 300
```
Версията на Next.js се вижда и в публичен chunk (`version:"16.4.6"`), което е неизбежно.

**Поправка:** в `infra/reverse-proxy/Caddyfile.cloudflare` добавете в `header { … }` редовете `-Via` и `-X-Nextjs-Cache`,
а в `reverse_proxy` — `header_down -X-Nextjs-Prerender` и `header_down -X-Nextjs-Stale-Time`. Тествайте в Docker и
внедрете с одобрение.

### SQ-12 — `/favicon.ico` връща 404 · **Ниска** (качество) · (нова)

**Доказателство:**
```
/favicon.ico  404 text/html   (декларирани са /icon.png 192×192 и /apple-icon.png 180×180 — и двата 200)
```

**Риск:** браузъри, RSS четци и някои търсачки искат `/favicon.ico` по подразбиране. Резултатът е излишни 404 в логовете
и липсваща иконка в някои клиенти.

**Поправка:** добавете `apps/web/src/app/favicon.ico` (конвенцията на Next.js), **генериран от съществуващия
`icon.png`, без промяна на логото** (CLAUDE.md, т. 4). Нужно е одобрение на собственика, защото засяга логото.

### SQ-13 — Само в паметта на процеса ли е лимитът на заявки? Документите си противоречат · **Ниска** · (свързана с SEC-05)

**Доказателство:**
- `apps/api/app/rate_limit.py`: по подразбиране `RATE_LIMIT_BACKEND=memory`; `postgres` е опция.
- `docs/SECURITY.md` (ред 108) казва „sliding window, in memory“.
- `infra/cloudflare/README.md` казва „The application limits per IP and e-mail in PostgreSQL“.
- `infra/cloudflare/*.json` казва „Nothing here has been applied“, т.е. няма лимит на ръба.
- Turnstile е изключен: CSP не съдържа `challenges.cloudflare.com`.
- Наблюдавано (без наводняване): невалиден `POST /api/public/leads` → 422; кръстосан произход → 403 `origin_rejected`.

**Риск:**
- Ако API работи с повече от един процес, или се рестартира, лимитите за формата (5 на клиент, 60 общо) се умножават или
  нулират.
- Защитата от спам остава: подписан времеви токен, honeypot `website`, евристика за връзки и строга схема.

**Поправка:**
1. Проверете на сървъра стойността на `RATE_LIMIT_BACKEND` и броя на uvicorn процесите.
2. Задайте `postgres`, ако процесите са повече от един.
3. Приложете поне правилото от `infra/cloudflare/rate-limits.json` за `POST /api/public/*`.
4. Изравнете трите документа.

---

## Находки за качеството (QA)

### SQ-14 — Бутонът „Обадете се на …“ на страницата на основателя: етикетът не съдържа видимия текст · **Ниска** (достъпност, WCAG 2.5.3) · (нова)

**Адрес:**
- https://ai-commercestudio.com/bg/za-nas/osnovatel
- https://ai-commercestudio.com/en/about/founder
- Файл: `apps/web/src/app/[locale]/za-nas/osnovatel/page.tsx` (редове 131–137).

**Доказателство (axe 4.14.1):**
```
label-content-name-mismatch (serious): .btn-secondary.btn-md[href="tel:+359882377753"]
видим текст: „Обадете се на +359 882 377 753“
aria-label:  „Обадете се на Iskrev Consulting Ltd на +359 882 377 753“
```
Гласовото управление („натисни Обадете се на …“) може да не намери бутона.

**Поправка:** махнете `aria-label` на този бутон (видимият текст е достатъчен) или го започнете с видимия текст. **Страницата
на основателя е защитено съдържание** (CLAUDE.md, т. 3), затова промяната чака изричното съгласие на собственика. Стойностите на
телефона не се променят.

### SQ-15 — Дълги `<title>` и описания · **Ниска** (SEO) · (нова)

**Доказателство (обхождане на 264 адреса от sitemap):**
- 132 заглавия са над 70 знака (72 BG и 60 EN), медиана 71, максимум 93.
- 33 описания са над 170 знака, например `/bg/poveritelnost` (205) и `/bg/instrumenti/otgovoren-ai` (210).
- Примери за заглавия: `/bg` (84), `/bg/online-magazini` (91), `/bg/integratsionni-modeli` (91).

**Риск:** Google съкращава заглавието в резултатите (около 600 px) и маркерът „| A.I. Commerce Studio“ се губи.
Класирането не се наказва.

**Поправка:** за страници с дълго основно заглавие ползвайте `title.absolute` без суфикса или по-кратка формулировка.
Описанията да са до около 160 знака. Препоръчва се целенасочена редакция, не масово пренаписване.

### SQ-16 — `og:image:alt` на българските страници е на английски · **Информация**

**Доказателство:**
```
/bg: <meta property="og:image:alt" content="A.I. Commerce Studio — AI, automation and e-commerce engineering"/>
/en/opengraph-image → 404 (английските страници ползват общото /opengraph-image)
```

**Поправка:** локализиран `alt` в `opengraph-image.tsx` според езика (или `alt` в metadata на `[locale]/layout.tsx`).

### SQ-17 — Външни връзки към help.shopify.com връщат 403 на автоматизиран клиент · **Информация**

**Доказателство:** `https://help.shopify.com/en/manual/payments/third-party-providers` и `…/shopify-payments/supported-countries`
връщат 403 при HEAD и GET без браузър. Връзките са от `/bg/online-magazini` и `/en/ecommerce`. Вероятно е защита от ботове.

**Поправка:** няма нужда, но проверете ръчно в браузър веднъж на тримесечие. Третата външна връзка
(`wordpress.org/plugins/woocommerce`) връща 200.

### SQ-18 — `/bg/zayavka` и `/bg/konfigurator` връщат 404 · **Информация**

Функциите са изключени с флаг (`/api/configurator-flag` → `{"enabled":false}`). Нито една страница не сочи към тях: всичките
112 вътрешни връзки извън sitemap връщат 200. Състоянието е очаквано.

### SQ-24 — Мобилната начална страница е бавна заради TBT · **Ниска** (производителност) · (свързана с PERFORMANCE_BASELINE)

**Адрес:** https://ai-commercestudio.com/bg и https://ai-commercestudio.com/en (Lighthouse mobile).

**Доказателство:**
```
mobile /bg  perf 79 (59, 79, 80)  LCP 2.89 s  TBT 550 ms
mobile /en  perf 69 (69, 67, 82)  LCP 3.33 s  TBT 1036 ms
mobile /bg/uslugi perf 89 · /bg/kontakti 89 · /en/pricing 87 · /bg/za-nas/osnovatel 91
```
На началната страница работят 25 безкрайни анимации (aurora, marquee, orbit, ping), а на `/bg/uslugi` — 5.

**Риск:** по-бавна реакция на евтини телефони. Core Web Vitals от реални потребители не са измерени. Лабораторният TBT е
показател за INP, но не е същото.

**Поправка:**
1. В Chrome DevTools → Performance (мобилен профил, 4× CPU) открийте дългите задачи при зареждане на началната страница.
2. Отложете хидратацията на демонстрациите и анимациите под първия екран (`next/dynamic` с `ssr: false` и монтиране
   след `requestIdleCallback` или при видимост).
3. На мобилни ширини спрете безкрайните CSS анимации извън екрана (`content-visibility` или пауза при
   `IntersectionObserver`).
4. Повторете `scripts/lighthouse.ps1` преди и след промяната.

---

## Информационни наблюдения (без нужда от действие или вече приети)

| ID | Наблюдение | Доказателство | Препоръка |
| --- | --- | --- | --- |
| SQ-19 | HSTS без `preload` (N-04, приет) | `strict-transport-security: max-age=31536000; includeSubDomains` | `preload` само след проверка, че всички поддомейни (вкл. `deploy-ssh`) са само на HTTPS |
| SQ-20 | `access-control-allow-credentials: true` идва и без `Access-Control-Allow-Origin` | `curl -H "Origin: https://evil.example" /api/public/catalogue/services` → 200, ACAC true, **без ACAO** | Безвредно, защото браузърът отказва без ACAO. Така работи Starlette `CORSMiddleware` |
| SQ-21 | Разминаване в документите | [DEPLOYMENT.md](DEPLOYMENT.md) ред 76 дава `ufw allow 80,443/tcp` от всички адреси, а ред 62 дава CAA само за `letsencrypt.org`. ORIGIN_SECURITY_2026-11-18 наблюдава, че произходът **не** приема директен трафик | Обновете DEPLOYMENT.md за варианта с Cloudflare (443 само от Cloudflare или Tunnel, CAA с всички издатели) |
| SQ-22 | `/api/health/ready` е публичен | `{"status":"ok","database":"ok","host":"ok"}`, `cache-control: no-store` | Нужен е за Uptime; не разкрива подробности. Може да се ограничи с Access или токен, ако бъде преместен на ръба |
| SQ-23 | `robots.txt` съдържа нестандартния `Host:` и изброява `/admin`, `/portal`, `/bg/konto` | `curl /robots.txt` | `Host:` се игнорира от Google и може да се махне. Скритите пътища са защитени с вход, затова изброяването е приемливо |

Пренасочванията и корена на сайта (`/` → `/bg` с 307 според бисквитката, без Accept-Language) са по проект и са документирани
в `locale-routing.ts`.

---

## Какво мина проверката

### HTTP заглавки (всички HTML и API отговори)
```
content-security-policy: default-src 'self'; script-src 'self' 'unsafe-inline'; frame-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
x-frame-options: DENY · x-content-type-options: nosniff · referrer-policy: strict-origin-when-cross-origin
permissions-policy: camera=(), microphone=(), geolocation=(), payment=() · cross-origin-opener-policy: same-origin
strict-transport-security: max-age=31536000; includeSubDomains · cross-origin-resource-policy: same-site (само /api)
```
Заглавката `COEP` липсва. Това е нормално, защото сайтът не ползва `SharedArrayBuffer` и няма нужда от cross-origin
isolation. `/_next/static/*` носи `cache-control: public, max-age=31536000, immutable`.

### Пренасочвания и open redirect
```
http://ai-commercestudio.com/            301 → https://ai-commercestudio.com/
http://www.ai-commercestudio.com/        301 → https://www.ai-commercestudio.com/
https://www.ai-commercestudio.com/en/contact  301 → https://ai-commercestudio.com/en/contact
/en/  /bg/  /BG                          308 → /en, /bg, /bg
//evil.example                           308 → https://ai-commercestudio.com/evil.example   (същият хост)
/%2F%2Fevil.example, /%5Cevil.example     404
/admin/login?next=https://evil.example   200 (safeAdminRedirect приема само /admin…)
/en/../..//evil.example                  400
```

### Открити файлове и пътища
Всички следващи връщат 404: `/.git/HEAD`, `/.git/config`, `/.env`, `/.env.local`, `/.env.production`, `/backup.zip`,
`/backup.sql`, `/db.sql`, `/.DS_Store`, `/docker-compose.yml`, `/package.json`, `/server.js`, `/.next/BUILD_ID`,
`/_next/BUILD_ID`, `/api/docs`, `/api/redoc`, `/api/openapi.json`, `/openapi.json`, `/wp-login.php`, `/api/metrics` и
`*.js.map`/`*.css.map` за 8 chunk-а. В JS няма `sourceMappingURL`.

API без вход:

| Адрес | Отговор |
| --- | --- |
| `/api/admin/leads` | 401 `unauthorized` |
| `/api/accounts/me`, `/api/billing/status`, `/api/portal/me`, `/api/ops/organisations` | 404 (функциите са изключени) |
| `POST /api/catalogue-revalidate` с грешна тайна | 401 |
| `GET /api/catalogue-revalidate` | 405 |
| `TRACE /` | 405 |

### CORS и входни данни
```
OPTIONS /api/public/leads  (Origin: https://evil.example)   204 без Access-Control-Allow-Origin
OPTIONS /api/public/leads  (Origin: null)                   204 без ACAO
POST /api/public/leads {}  (Origin: https://evil.example)   403 {"code":"origin_rejected"}
POST /api/public/leads {}  (Origin: същият сайт)            422 validation_error (6 задължителни полета, без стек)
POST /api/public/leads '{"a":'                              422 json_invalid
DELETE /api/public/leads                                    405 method_not_allowed
GET /api/public/catalogue/services/by-slug/<script>…        404 not_found
```

**Отразен XSS:** маркерът `"><qa-xss-7731>` е подаден в параметри и пътища на 11 адреса:
- `?q=`, `?service=`, `?ref=`, `?page=`, `?tema=`, `?next=`, `?lang=`, `?token=`;
- 404 пътища.

В HTML никъде не се връща неекраниран (`raw=0`). На 4 адреса се връща само екраниран.

### Бисквитки, съгласие и аналитика
- **Преди действие:** след зареждане на всяка от 19-те ключови страници няма нито една бисквитка, а `localStorage` е празен.
- **Банерът:** при първо посещение се показва „Използваме само необходими бисквитки …“. Бутонът „Разбрах“ записва
  `acs_cookie_notice=1; Secure; SameSite=Lax`, валидна 12 месеца. След презареждане банерът не се показва.
- **Аналитика:** първа страна и без бисквитки (`POST /api/public/analytics`). Изключва се при Do Not Track и Global Privacy
  Control (`SiteTracker.tsx`).
- **Външни услуги:** няма заявки към външни домейни. Няма проследяващи скриптове, така че блокиране до съгласие не е нужно.
  Това съответства на `docs/ANALYTICS.md` и `docs/COOKIE_AUDIT.md`.

### Външни скриптове и SRI
Всички скриптове са от `/_next/static/chunks/*`, с изключение на вмъкнатия от Cloudflare `email-decode.min.js` (SQ-03).
SRI не е нужен, защото няма скрипт от друг произход.

### Грешки и разкриване на информация
- API грешките са локализирани JSON обекти с `code` и `request_id`, без стек и без версия.
- 404 страниците връщат статус 404 и са локализирани (`Страницата не е намерена` / `Page not found`).
- Те съдържат `noindex`, правилен `lang` и връзки към началото и услугите.
- `server: cloudflare`, а версията на Caddy не се вижда.

---

## Резултати от QA

### Статус, hreflang, canonical, sitemap, структурирани данни
Обходени са всички 264 адреса от `sitemap.xml` (132 BG и 132 EN), с до 4 паралелни заявки и пауза между тях.

| Проверка | Резултат |
| --- | --- |
| HTTP статус | 264 × 200 |
| canonical | на всяка страница сочи към самата нея |
| hreflang | `bg`/`en`/`x-default` присъстват навсякъде; взаимни са; съвпадат с `xhtml:link` в sitemap |
| `<html lang>` | правилен |
| `<h1>` | точно един на страница |
| `<img>` без `alt` | няма |
| JSON-LD | парсва се на 264/264 страници. Типове: `Organization` 264, `WebSite` 264, `BreadcrumbList` 262, `Service` 74, `FAQPage` 40, `CollectionPage` 28, `Article` 12, `ItemList` 10, `Person` 2 |
| Вътрешни връзки извън sitemap | 112, всички 200 |
| Външни връзки | 3 (SQ-17) |
| Тематични страници `/bg/statii/tema/*` | `noindex, follow` и не са в sitemap, което е консистентно |

Rich Results Test на Google не е пускан, защото изисква външна услуга. Проверени са синтаксисът и типовете.

### Достъпност (axe 4.14.1, WCAG 2.0/2.1/2.2 A и AA, 1440 px, след превъртане до края)
Нарушения няма на 17 от 19 страници:
- `/bg`, `/en`
- `/bg/kontakti`, `/en/contact`
- `/bg/tseni`, `/en/pricing`
- `/bg/uslugi`, `/en/services`
- `/bg/izrabotka-na-saytove`, `/en/website-development`
- `/bg/instrumenti`, `/en/tools`
- `/bg/statii`, `/en/insights`
- `/bg/biskvitki`
- 404 страниците

На двете страници на основателя има 1 нарушение (SQ-14). axe не замества ръчна проверка с екранен четец и клавиатура.

### Конзолни грешки
При първото пускане имаше `net::ERR_FAILED` и `404` в конзолата. Повторната проверка показа, че:
- `ERR_FAILED` идва от **самия одит**: аналитичният `POST` беше прекъснат в браузъра.
- `404` са самите изключени страници (SQ-18).

Когато заявката се отговори локално с 204 вместо да се прекъсва, на `/bg`, `/en/pricing`, `/bg/uslugi` и `/en/insights`
(с превъртане до края) **няма нито една конзолна грешка** и няма неуспешна заявка.

### Адаптивност (320 / 375 / 768 / 1024 / 1440 px)
Проверени са 8 страници: `/bg`, `/en`, `/bg/kontakti`, `/bg/tseni`, `/bg/uslugi`, `/bg/za-nas/osnovatel`, `/bg/instrumenti`
и `/bg/zayavka`. При всяка ширина страницата е превъртяна до края. Резултат: **0 случая на хоризонтално превъртане**
(`scrollWidth − clientWidth = 0` навсякъде).

### Намалено движение (`prefers-reduced-motion`)

| Страница | Безкрайни анимации без настройката | С `reduce` | Текст с непрозрачност < 0,05 | Непрозрачност на H1 |
| --- | --- | --- | --- | --- |
| `/bg` | 25 (aurora, marquee, orbit, ping …) | 0 активни анимации | 8 и в двата режима | 1 |
| `/en` | 25 | 0 | 8 и в двата режима | 1 |
| `/bg/uslugi` | 5 | 0 | 0 | 1 |

Осемте елемента на началната страница са редуващите се думи в морфиращата плочка (видима е само текущата), а не скрито
съдържание.

### Форми (валидация в браузъра, без изпращане)
На `/bg/kontakti` и `/en/contact`, с невалиден имейл и празни полета, при натискане на „Изпрати“:
- И шестте задължителни полета получават `aria-invalid="true"`: `service`, `name`, `company`, `email`, `message`,
  `privacy_acknowledged`.
- Показват се обобщение („Моля, коригирайте маркираните полета.“) и съобщения за всяко поле, включително „Въведете валиден
  имейл адрес.“.
- Фокусът отива на първото поле.
- Има honeypot `website`.
- **Изпратени заявки: 0.**

### Иконки и OG изображение

| Ресурс | Резултат |
| --- | --- |
| `/icon.png` | 200, `image/png` |
| `/apple-icon.png` | 200, `image/png` |
| `/opengraph-image` | 200, `image/png`, 1200×630 |
| `/favicon.ico` | **404** (SQ-12) |

`og:*` и `twitter:*` са попълнени. На BG страниците `og:locale` е `bg_BG`, а `og:locale:alternate` е `en_US`.

### Lighthouse 13.5.0 (производство, медиана от 3 пускания, mobile = симулиран бавен 4G и 4× CPU)

| Preset | Route | Perf (runs) | A11y | BP | SEO | FCP | LCP | TBT | CLS | Transfer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| mobile | `/bg` | **79** (59, 79, 80) | 100 | 100 | 100 | 2.14 s | 2.89 s | 550 ms | 0 | 677 KB |
| mobile | `/en` | **69** (69, 67, 82) | 100 | 100 | 100 | 1.85 s | 3.33 s | 1036 ms | 0 | 632 KB |
| mobile | `/bg/uslugi` | **89** (89, 82, 91) | 100 | 100 | 100 | 1.82 s | 2.65 s | 284 ms | 0 | 584 KB |
| mobile | `/bg/kontakti` | **89** (86, 89, 89) | 100 | 100 | 100 | 1.68 s | 2.88 s | 267 ms | 0.013 | 552 KB |
| mobile | `/en/pricing` | **87** (87, 87, 92) | 100 | 100 | 100 | 1.68 s | 3.01 s | 325 ms | 0.027 | 522 KB |
| mobile | `/bg/za-nas/osnovatel` | **91** (91, 92, 87) | 100 | 100 | 100 | 1.83 s | 3.11 s | 169 ms | 0 | 581 KB |
| desktop | `/bg` | **99** (100, 98, 99) | 100 | 100 | 100 | 0.42 s | 0.70 s | 53 ms | 0 | 698 KB |
| desktop | `/en` | **100** (99, 100, 100) | 100 | 100 | 100 | 0.40 s | 0.62 s | 14 ms | 0 | 651 KB |
| desktop | `/bg/uslugi` | **100** (98, 100, 100) | 100 | 100 | 100 | 0.42 s | 0.70 s | 6 ms | 0 | 641 KB |
| desktop | `/bg/kontakti` | **99** (98, 99, 100) | 100 | 100 | 100 | 0.43 s | 0.87 s | 65 ms | 0 | 560 KB |
| desktop | `/en/pricing` | **100** (100, 100, 100) | 100 | 100 | 100 | 0.39 s | 0.69 s | 12 ms | 0.001 | 549 KB |
| desktop | `/bg/za-nas/osnovatel` | **100** (100, 100, 100) | 100 | 100 | 100 | 0.42 s | 0.69 s | 18 ms | 0 | 572 KB |

Перф = медианата от 3 пускания (в скоби: всяко поотделно). FCP/LCP/TBT са на пускането с медианния резултат.

**Извод:**
- На десктоп всички страници са с оценка 99–100 (LCP 0,62–0,87 s).
- Достъпност, добри практики и SEO са 100 на всяка страница и при двата профила.
- На мобилен профил вътрешните страници са 87–91 (LCP 2,65–3,11 s, над прага от 2,5 s за „добър“).
- Началните страници `/bg` (79) и `/en` (69) губят точки главно от TBT, 550–1036 ms, и имат голям разброс между пусканията (SQ-24).

Измерено е от една машина и стойностите зависят от процесора ѝ. За сравнение ползвайте същия инструмент
(`scripts/lighthouse.ps1`), не числата от PageSpeed Insights. Суровите JSON отчети са в папката с бележки на сесията.

---

## Приоритетен списък с поправки

| # | Находка | Тежест | Кой | Действие | Усилие |
| --- | --- | --- | --- | --- | --- |
| 1 | SQ-01 | Средна | собственик (Cloudflare) | Minimum TLS Version → 1.2, после `scripts/verify-tls.sh` | 5 мин. |
| 2 | SQ-03 | Средна | собственик (Cloudflare) | Scrape Shield → Email Address Obfuscation → Off | 2 мин. |
| 3 | SQ-02 | Средна | собственик (DNS) | DMARC `p=none` с отчети → после `quarantine`/`reject` | 10 мин. + наблюдение |
| 4 | SQ-04 | Средна | разработка | Слейте `origin/main` в `feature/commercial-expansion` преди Release; `npm audit --omit=dev` в Release | 30 мин. |
| 5 | SQ-09 | Ниска | собственик | Cloudflare Access за `/admin*`; `ADMIN_MFA_REQUIRED=true` | 20 мин. |
| 6 | SQ-13 | Ниска | собственик + разработка | Проверете `RATE_LIMIT_BACKEND` и броя процеси; правило за лимит на ръба; изравнете документите | 30 мин. |
| 7 | SQ-05 | Ниска | собственик | Адрес за `security.txt` → `SECURITY_CONTACT`, `SECURITY_TXT_EXPIRES` | 10 мин. |
| 8 | SQ-06, SQ-07 | Ниска | собственик (DNS) | CAA за всички издатели на Cloudflare + `iodef`; DNSSEC + DS при регистратора | 20 мин. |
| 9 | SQ-10 | Ниска | разработка | `npm audit fix` в `apps/web` (само lockfile, dev) | 15 мин. + CI |
| 10 | SQ-14 | Ниска | собственик → разработка | Съгласие за промяна на защитената страница: махане на `aria-label` на бутона за телефон | 10 мин. |
| 11 | SQ-11 | Ниска | разработка + собственик | `-Via`, `-X-Nextjs-*` в `Caddyfile.cloudflare`; внедряване с одобрение | 20 мин. |
| 12 | SQ-12 | Ниска | собственик → разработка | `favicon.ico` от съществуващия `icon.png` (логото не се променя) | 10 мин. |
| 13 | SQ-15, SQ-16 | Ниска / Информация | разработка | По-кратки заглавия и описания; локализиран `og:image:alt` | 1–2 ч. |
| 14 | SQ-24 | Ниска | разработка | Профилиране на мобилната начална страница; отложена хидратация и пауза на анимациите извън екрана | 0,5–1 ден |
| 15 | SQ-21 | Информация | разработка | Обновете DEPLOYMENT.md (firewall, CAA) | 15 мин. |
| 16 | SQ-08 | Ниска (приет риск) | – | Остава по SEC-04, докато не се приеме цената за кеша | – |

## Какво не е проверено
- **Конфигурацията на Cloudflare:** таблото не е четено, само външното поведение. Това включва режима SSL (Full strict), WAF,
  Bot Fight Mode и правилата за кеш.
- **Сървърът:** firewall, SSH, `RATE_LIMIT_BACKEND`, `ADMIN_MFA_REQUIRED`, логове. Нямаше вход в сървъра и не беше нужен.
- **Реалният лимит на заявки:** само наблюдение, без поредица заявки до прага.
- **Доставка на поща:** SPF/DKIM/DMARC при реално писмо.
- **Rich Results Test, SSL Labs, Mozilla Observatory:** външни услуги, не са ползвани в този проход.
- **Ръчна проверка с екранен четец и клавиатура.**
- **Административната част и клиентският портал след вход.**
