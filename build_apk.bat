@echo off
chcp 65001 >nul
rem Battle City UA (Android) - локальна збірка APK.
rem Потрібно: JDK 17, Android SDK (змінна ANDROID_HOME) і Gradle 8.5 у PATH (або відкрийте проєкт в Android Studio).
setlocal
cd /d "%~dp0"
if "%ANDROID_HOME%"=="" (echo Задайте ANDROID_HOME - шлях до Android SDK & exit /b 1)
echo sdk.dir=%ANDROID_HOME:\=/%> local.properties
call gradle assembleDebug
if errorlevel 1 (echo BUILD FAILED & exit /b 1)
echo.
echo Готово: app\build\outputs\apk\debug\app-debug.apk
endlocal
