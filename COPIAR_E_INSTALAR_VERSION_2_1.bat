@echo off
setlocal EnableExtensions

set "XAMPP=C:\xampp"
set "MYSQL=%XAMPP%\mysql\bin\mysql.exe"
set "MYSQLDUMP=%XAMPP%\mysql\bin\mysqldump.exe"
set "APP_SOURCE=%~dp0APP"
set "APP_TARGET=%XAMPP%\htdocs\APP"
set "SQL=%~dp0BASE_DE_DATOS\donde_la_vivi_pos-version-2.1-COMPLETO.sql"
set "SAFE_BACKUP=%~dp0RESPALDO_ANTES_DE_VERSION_2_1.sql"

net session >nul 2>&1
if errorlevel 1 (
  echo Solicitando permisos de administrador...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

if not exist "%MYSQL%" (
  echo No se encontro XAMPP en C:\xampp.
  echo Instala XAMPP antes de continuar.
  pause
  exit /b 1
)

if not exist "%APP_SOURCE%\index.html" (
  echo No se encontro la carpeta APP de la Version 2.1.
  pause
  exit /b 1
)

if not exist "%SQL%" (
  echo No se encontro el respaldo SQL completo.
  pause
  exit /b 1
)

echo.
echo ATENCION: esta instalacion reemplazara la base donde_la_vivi_pos
echo del computador destino por la incluida en Version 2.1.
choice /C SN /M "Deseas continuar"
if errorlevel 2 exit /b 0

net start mysql >nul 2>&1
net start Apache2.4 >nul 2>&1

"%MYSQL%" -u root -e "USE donde_la_vivi_pos" >nul 2>&1
if not errorlevel 1 (
  echo Creando respaldo preventivo de la base existente...
  "%MYSQLDUMP%" -u root --databases donde_la_vivi_pos --single-transaction --routines --events --triggers --result-file="%SAFE_BACKUP%"
  if errorlevel 1 (
    echo No fue posible crear el respaldo preventivo. La instalacion se cancelo.
    pause
    exit /b 1
  )
)

echo Copiando la aplicacion...
if not exist "%APP_TARGET%" mkdir "%APP_TARGET%"
robocopy "%APP_SOURCE%" "%APP_TARGET%" /E /R:2 /W:1 /XD RESPALDOS >nul
if errorlevel 8 (
  echo No se pudo copiar la aplicacion.
  pause
  exit /b 1
)

echo Importando la base de datos Version 2.1...
"%MYSQL%" -u root < "%SQL%"
if errorlevel 1 (
  echo No se pudo importar la base. Si root tiene clave, importala desde phpMyAdmin.
  pause
  exit /b 1
)

echo.
echo VERSION 2.1 INSTALADA CORRECTAMENTE
echo Abre: http://127.0.0.1/APP/
start "" "http://127.0.0.1/APP/"
pause

