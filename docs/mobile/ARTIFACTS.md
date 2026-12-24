# Инсталационни файлове

Тук се записват само реални файлове. Папката `apps/mobile/artifacts` е извън Git, затова файлът е само на този компютър.

## Android, тестова версия

| | |
|---|---|
| Файл | `D:\Projects\aicommercestudio\.claude\worktrees\mobile-app\apps\mobile\artifacts\aics-preview-0.1.0-1-release.apk` |
| Размер | 92 391 910 байта (88,1 MiB) |
| SHA-256 | `7cbbbf657b9fb78bc2a64a027a3a574be6bf06848e4e1783d1e3c6b3082b9f8c` |
| Име на телефона | AICS Preview |
| Идентификатор | `com.aicommercestudio.mobile.preview` |
| Версия и build | 0.1.0 (1) |
| Код | commit `cbfee8f` в `feature/mobile-app` |
| Създаден | 24.12.2026 г., 09:31 |
| Android | от 7.0 (API 24), насочен към Android 16 (API 36) |
| Процесори | arm64-v8a, armeabi-v7a, x86_64 |
| Подпис | тестов ключ на Android; не става за магазин |
| Разрешения | само INTERNET |

Работи без компютър и без Metro: кодът на приложението е вътре във файла.

### Инсталиране на телефона

1. Прехвърлете APK файла на телефона с кабел или през ваш облак.
2. Отворете го от „Файлове“.
3. Разрешете инсталиране от този източник, когато Android попита.
4. Натиснете „Инсталиране“ и отворете **AICS Preview**.
5. След това изключете разрешението от настройките.

Play Protect може да предупреди, че приложението е непознато.

Проверка на файла:

```powershell
Get-FileHash .\apps\mobile\artifacts\aics-preview-0.1.0-1-release.apk -Algorithm SHA256
```

## Не са създадени

- **AAB за Google Play:** чака ключ за подписване и решенията на собственика.
- **IPA за iPhone:** чака членство в Apple Developer Program.
