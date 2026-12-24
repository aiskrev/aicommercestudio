# Инсталационни файлове

Тук се записват само реални файлове. Папката `apps/mobile/artifacts` е извън Git, затова файловете са само на този компютър.

## Публична версия за Android

| | |
|---|---|
| Файл | `D:\Projects\aicommercestudio\.claude\worktrees\mobile-app\apps\mobile\artifacts\aics-production-0.1.0-1-unsigned.apk` |
| Състояние | **Неподписан.** Телефонът няма да го инсталира, докато собственикът не го подпише |
| Размер | 60 741 289 байта (57,9 MiB) |
| SHA-256 | `1f1fda6ab9d8cc98bb79a04738334f6539c7f66471bb3ad329357a525be1dc48` |
| Име на телефона | A.I. Commerce Studio |
| Идентификатор | `com.aicommercestudio.mobile` |
| Версия и build | 0.1.0 (1) |
| Създаден | 24.12.2026 г., 13:16 |
| Android | от 7.0 (API 24), насочен към Android 16 (API 36) |
| Процесори | arm64-v8a, armeabi-v7a. Не се отваря на устройства с Intel процесор |
| Разрешения | само INTERNET |
| Проверено | Потоците 01, 02 и 06 на емулатор с копие, подписано с временен ключ; 16 KB страници, без backup, без HTTP, без тестови адреси, без тестов подпис |

Подписаният файл ще бъде `aics-production-0.1.0-1-signed.apk` в същата папка, с друг SHA-256. Командата е в `release/mobile/DIRECT_RELEASE_BG.md`.

## Същата версия, само за емулатор

`aics-production-0.1.0-1-emulator-test.apk`, 92 488 569 байта, SHA-256 `38a91a21d56cb4c2c7430b758e44cd91efeb717a94259c59479369fb8a9e86e6`. Кодът е същият, добавени са библиотеките за емулатор и публичен тестов подпис. Не се раздава на хора.

## Тестови версии

| Вариант | Файл | Размер | SHA-256 |
|---|---|---|---|
| preview, отваря формата на сайта | `aics-preview-0.1.0-1-release.apk` | 92 392 594 | `a53639c18c2c8aa3d67d0340b27eb81e2da8932bd8def87900ce54ccdddd7e5b` |
| development, изпраща до тестов сървър | `aics-development-0.1.0-1-release.apk` | 92 396 642 | `dcca809d51778e3f05e8d698c291177cd309445c109323c34aecf4e3d241f0eb` |

Проверка на файл:

```powershell
Get-FileHash .\apps\mobile\artifacts\aics-production-0.1.0-1-unsigned.apk -Algorithm SHA256
```

## Не е създаден

- **Файл за iPhone.** Без платено членство в Apple Developer Program приложението не може да се раздава. Кодът се компилира и тества на GitHub.
