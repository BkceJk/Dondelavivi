@echo off
setlocal
set "MYSQLDUMP=C:\xampp\mysql\bin\mysqldump.exe"
set "BACKUPS=%~dp0RESPALDOS"

if not exist "%MYSQLDUMP%" (
  echo No se encontro MySQL de XAMPP.
  pause
  exit /b 1
)

if not exist "%BACKUPS%" mkdir "%BACKUPS%"
for /f %%I in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set "STAMP=%%I"

"%MYSQLDUMP%" -h 127.0.0.1 -P 3306 -u Caja --password=0626 --single-transaction --routines --triggers --default-character-set=utf8mb4 donde_la_vivi_pos > "%BACKUPS%\donde_la_vivi_pos-%STAMP%.sql"

if errorlevel 1 (
  echo No se pudo crear el respaldo. Revisa que MySQL este iniciado.
  pause
  exit /b 1
)

echo Respaldo creado:
echo %BACKUPS%\donde_la_vivi_pos-%STAMP%.sql
pause
