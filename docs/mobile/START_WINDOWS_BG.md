# Стартиране на Windows

Работна папка за всички команди: коренът на проекта (папката с `docker-compose.yml`). Нужни са Docker Desktop и PowerShell 7. Node, Java и Android Studio не са нужни.

## 1. Проверка на компютъра

```powershell
.\scripts\mobile\check-tools.ps1
```

## 2. Пакети и проверки

```powershell
.\scripts\mobile\install.ps1
```

```powershell
.\scripts\mobile\check.ps1
```

## 3. APK за телефон

Първия път се изтеглят около 3 GB и се приема лицензът на Android SDK от ваше име. Прочетете го на https://developer.android.com/studio/terms.

```powershell
.\scripts\mobile\build-apk.ps1 -Variant preview -AcceptAndroidLicense
```

След това е достатъчно:

```powershell
.\scripts\mobile\build-apk.ps1 -Variant preview
```

Накрая скриптът показва файла, размера и SHA-256. Файлът е в `apps\mobile\artifacts`. Той работи без компютър и без Metro.

### Инсталиране на телефона

1. Прехвърлете APK файла на телефона с кабел или през ваш облак.
2. Отворете го от „Файлове“.
3. Android ще поиска разрешение за инсталиране от този източник. Разрешете го само за това приложение.
4. Натиснете „Инсталиране“ и отворете **AICS Preview**.
5. След това изключете разрешението от настройките.

Play Protect може да предупреди, че приложението е непознато. Тестовият файл е подписан с публичен тестов ключ и не е за магазина.

## 4. Емулатор

Изтегля около 3 GB в `D:\Android`. Не променя PATH.

```powershell
.\scripts\mobile\setup-android.ps1 -AcceptAndroidLicense
```

```powershell
.\scripts\mobile\emulator.ps1
```

```powershell
.\scripts\mobile\install-apk.ps1
```

```powershell
.\scripts\mobile\e2e.ps1
```

## 5. Разработка с локален API

Отделна тестова база на порт 8400. Не чете основния `.env` и не пипа основните контейнери.

```powershell
.\scripts\mobile\api-up.ps1
```

```powershell
.\scripts\mobile\build-apk.ps1 -Variant development -DebugBuild
```

```powershell
.\scripts\mobile\metro.ps1
```

В емулатора компютърът е на адрес `10.0.2.2`. За телефон с USB кабел включете „USB debugging“ и използвайте:

```powershell
.\scripts\mobile\metro.ps1 -Usb
```

Metro и API слушат само на този компютър. Телефонът ги достига през кабела.

## 6. Проверки на сайта и API

```powershell
.\scripts\mobile\regression.ps1
```

## 7. Спиране

Спира само контейнерите и емулатора на мобилния проект. Данните остават.

```powershell
.\scripts\mobile\stop.ps1
```

С `-RemoveData` изтрива и тестовата база, нейните настройки и инсталираните пакети.

## iPhone от Windows

Windows не може да компилира iPhone приложение. `check.ps1` проверява само JavaScript частта за iOS. За истински тест е нужен Mac с Xcode 26 или облачният build на Expo (`eas.json` е подготвен). Двата пътя изискват Apple акаунт и ваше изрично одобрение.
