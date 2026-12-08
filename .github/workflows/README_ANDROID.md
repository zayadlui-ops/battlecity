# Battle City UA — Android (телефон, планшет, Android TV)

Гра — це та сама Battle City UA, переписана на HTML5/JavaScript (папка `app/src/main/assets/www`) і запакована в Android-застосунок (WebView). Працює повністю офлайн, без реклами й дозволів.

## Що вміє на Android
- **Телефон і планшет:** екранні кнопки (прозорий геймпад із мультитачем) вмикаються самі; налаштування → «Екранні кнопки».
- **Android TV:** значок у лаунчері, керування пультом (стрілки, OK, Назад) і геймпадами.
- **Геймпади:** Xbox, DualShock 4/5 та інші (Bluetooth/USB) — до 4 штук; кнопки як у Windows-версії (A/Cross — вогонь, X/Square — міна, Start — пауза, B/Circle — назад).
- Усі режими: Кампанія (60 рівнів), Battle (з ботом), Виживання, Безкінечний; Класичний/Просунутий; 30 бонусів; нічний режим; UA/EN; рекорди й налаштування зберігаються на пристрої.

## Як отримати APK (оберіть один спосіб)

### Спосіб 1. GitHub Actions (нічого встановлювати не треба)
1. Створіть репозиторій на GitHub і завантажте в нього вміст цієї папки (включно з `.github`).
2. Вкладка **Actions → Build Android APK → Run workflow**.
3. Після збірки (3–5 хв) завантажте артефакт **BattleCityUA-debug-apk** — всередині `app-debug.apk`.

### Спосіб 2. Android Studio
1. Встановіть Android Studio, **File → Open** і оберіть цю папку, дочекайтесь Gradle Sync (потрібен інтернет).
2. **Build → Build Bundle(s) / APK(s) → Build APK(s)**. Файл: `app/build/outputs/apk/debug/app-debug.apk`.

### Спосіб 3. Командний рядок
JDK 17, Android SDK, Gradle 8.5: `build_apk.bat` (Windows) або `gradle assembleDebug`.

## Встановлення
- **Телефон/планшет:** скопіюйте `app-debug.apk`, відкрийте, дозвольте «встановлення з невідомих джерел». Або `adb install app-debug.apk`.
- **Android TV:** `adb connect <IP телевізора>` → `adb install app-debug.apk` (або застосунок «Send Files to TV» і файловий менеджер). Гра з'явиться в лаунчері.

## Випуск (Google Play / власний підпис)
```
keytool -genkey -v -keystore bcua.jks -alias bcua -keyalg RSA -keysize 2048 -validity 10000
```
Додайте `signingConfigs` у `app/build.gradle` і зберіть `gradle assembleRelease` (або Build → Generate Signed Bundle в Android Studio).

## Запуск у браузері (для перевірки)
```
cd app/src/main/assets/www
python -m http.server 8000
```
і відкрийте `http://localhost:8000` (також працює на телефоні/ТВ у браузері, а в Chrome можна «Додати на головний екран»).

## Склад
- `app/src/main/assets/www` — гра (`js/sim.js` логіка, `js/game.js` інтерфейс і малювання, `js/core.js` налаштування/звук/геймпади, `gfx`, `sfx`).
- `app/src/main/java/.../MainActivity.java` — повноекранний WebView, міст `AndroidApp` (вихід, посилання, визначення TV), кнопка «Назад».
- Графіка й звуки: Battle City (JustoSenka, MIT) — файл ліцензії в `LICENSE_BattleCity_JustoSenka_MIT.txt`; логотип, фон меню й іконки бонусів — матеріали автора проєкту.

## Підтримка
Підтримати розробника: https://linktr.ee/Laptop360
