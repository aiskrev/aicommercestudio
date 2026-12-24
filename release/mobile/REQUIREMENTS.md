# Изисквания на магазините

Страниците са прочетени на 23.12.2026 г. Преди всяко качване ги проверете отново.

## Google Play

| Изискване | Източник | За нас | Състояние |
|---|---|---|---|
| Нови приложения и обновления трябва да са за Android 16 (API 36) от 31.08.2026 г. | [Target API](https://developer.android.com/google/play/requirements/target-sdk) | targetSdk 36 | Покрито в генерирания проект |
| 16 KB страници за приложения с target 35 и нагоре. От 1.02.2027 г. обновления без поддръжка не се приемат | [Page sizes](https://developer.android.com/guide/practices/page-sizes) | NDK 27.1, React Native 0.88 | Да се провери в готовия APK |
| Подписан AAB и Play App Signing | [App signing](https://developer.android.com/studio/publish/app-signing) | Нужен е upload key на фирмата | Чака собственика |
| Лични акаунти, създадени след 13.11.2023 г.: затворен тест с поне 12 тестери за 14 последователни дни | [Testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465) | Само ако акаунтът е личен | Чака вида на акаунта |
| Стабилно приложение с реални функции, а не само статичен текст или PDF | [Functionality](https://support.google.com/googleplay/android-developer/answer/9898783) | Локални проекти, изчисления, сравнение, PDF | Обяснено в бележките за проверяващия |
| Data safety за всички данни, които напускат телефона | [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469) | Запитването изпраща лични данни | Проект в `google/data-safety.md` |
| Име до 30, кратко описание до 80, пълно до 4000 знака | [Store listing](https://support.google.com/googleplay/android-developer/answer/9859152) | Български и английски | Проверява се автоматично |
| Икона 512 x 512, графика 1024 x 500, 2 до 8 снимки от телефон | [Graphics](https://support.google.com/googleplay/android-developer/answer/9866151) | Иконата и графиката са готови | Снимките чакат Android стартиране |

## App Store

| Изискване | Източник | За нас | Състояние |
|---|---|---|---|
| Xcode 26 или по-нов и iOS 26 SDK от 28.04.2026 г. | [Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) | Тестовият build на GitHub е с Xcode 26.6 | Изпълнено за тестовата версия |
| Минимум iOS 13 от 9.09.2026 г. | [Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/) | Минимум iOS 16.4 | Покрито в настройката |
| 4.2: приложението да е повече от преопакован сайт | [Review guidelines](https://developer.apple.com/app-store/review/guidelines/) | Няма WebView, работи без интернет | Обяснено в бележките |
| 5.1.1: политика за поверителност и изтриване на акаунт, ако има акаунти | [Review guidelines](https://developer.apple.com/app-store/review/guidelines/) | Няма акаунти | Мобилният текст трябва да се одобри и публикува |
| Фирмен акаунт: юридическо лице, D-U-N-S номер, работещ сайт на домейн на фирмата, 99 USD на година | [Enrollment](https://developer.apple.com/programs/enroll/) | Iskrev Consulting Ltd | Чака собственика |
| Адрес, телефон и имейл на търговеца се показват в ЕС | [DSA trader](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements) | Предлагане в България | Чака собственика |
| App Privacy | [Privacy details](https://developer.apple.com/app-store/app-privacy-details/) | Запитването събира лични данни | Проект в `apple/privacy.md` |
| Експортен контрол за шифроване | [Export compliance](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance) | Използва се SQLCipher (AES-256) извън системата | Отговаря собственикът |
| Езици на страницата в магазина | [Localizations](https://developer.apple.com/help/app-store-connect/reference/app-information/app-store-localizations) | Няма български | Текстът е на английски; приложението е и на български |
| TestFlight | [TestFlight](https://developer.apple.com/testflight/) | След първия подписан build | Чака Apple Developer Program |

## Expo

[EAS Build](https://docs.expo.dev/build/introduction/) изпраща кода в облак и може да е платен. [EAS Submit](https://docs.expo.dev/submit/introduction/) качва в магазините. Нито едно от двете не е използвано.

## Отворени въпроси

- Допускат ли ограниченията по държави на сайта проверяващите на Apple и Google (често от САЩ) до API, политиката и страницата за контакт? Не е проверено отвън.
- Как да се декларира хешираният IP адрес, който сървърът пази към запитванията?
- Уникални ли са името и идентификаторът в магазините? Не е проверено и нищо не е запазено.
