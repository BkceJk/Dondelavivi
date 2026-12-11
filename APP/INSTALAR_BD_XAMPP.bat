@echo off
setlocal EnableExtensions

net session >nul 2>&1
if errorlevel 1 (
  echo Solicitando permisos de administrador...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

set "XAMPP=C:\xampp"
set "MYSQL=%XAMPP%\mysql\bin\mysql.exe"
set "MYSQLADMIN=%XAMPP%\mysql\bin\mysqladmin.exe"
set "SQL=%~dp0api\schema.sql"
set "INITIAL_DATA=%~dp0api\initial_data.sql"
set "INSTALLER=%~dp0..\xampp-windows-x64-8.2.12-0-VS16-installer.exe"
set "TARGET=%XAMPP%\htdocs\donde-la-vivi"

if not exist "%MYSQL%" (
  if not exist "%INSTALLER%" (
    echo No se encontro el instalador de XAMPP en:
    echo %INSTALLER%
    pause
    exit /b 1
  )
  echo Instalando XAMPP. Usa la ruta C:\xampp.
  start /wait "" "%INSTALLER%"
)

if not exist "%MYSQL%" (
  echo XAMPP no quedo instalado en C:\xampp.
  pause
  exit /b 1
)

echo Copiando la aplicacion a Apache...
if /I not "%~dp0"=="%TARGET%\" (
  if not exist "%TARGET%" mkdir "%TARGET%"
  robocopy "%~dp0" "%TARGET%" /E /R:2 /W:1 /XD RESPALDOS >nul
  if errorlevel 8 (
    echo No se pudo copiar la aplicacion.
    pause
    exit /b 1
  )
)

echo Configurando MariaDB para recuperacion y escritura segura...
powershell -NoProfile -Command ^
  "$p='C:\xampp\mysql\bin\my.ini'; $s=[IO.File]::ReadAllText($p);" ^
  "$opts=@('aria_recover_options=BACKUP,FORCE','myisam_recover_options=BACKUP,FORCE','innodb_flush_log_at_trx_commit=1','innodb_doublewrite=ON');" ^
  "foreach($o in $opts){if($s -notmatch ('(?m)^'+[regex]::Escape($o)+'$')){$s=$s -replace '(?m)^log_error=.*$',('$0'+[Environment]::NewLine+$o)}};" ^
  "[IO.File]::WriteAllText($p,$s,(New-Object Text.UTF8Encoding($false)))"

echo Instalando MySQL y Apache como servicios de Windows...
sc query mysql >nul 2>&1
if errorlevel 1 call "%XAMPP%\mysql\mysql_installservice.bat" >nul 2>&1
sc query Apache2.4 >nul 2>&1
if errorlevel 1 call "%XAMPP%\apache\apache_installservice.bat" >nul 2>&1

net start mysql >nul 2>&1
net start Apache2.4 >nul 2>&1
timeout /t 4 /nobreak >nul

"%MYSQLADMIN%" -h 127.0.0.1 -P 3306 -u root ping >nul 2>&1
if errorlevel 1 (
  echo MySQL no pudo iniciar. Abre C:\xampp\xampp-control.exe como administrador.
  pause
  exit /b 1
)

echo Creando o actualizando la base de datos...
"%MYSQL%" -h 127.0.0.1 -P 3306 -u root < "%SQL%"
if errorlevel 1 (
  echo No se pudo importar el SQL. Si root tiene clave, importalo desde phpMyAdmin.
  pause
  exit /b 1
)

if exist "%INITIAL_DATA%" (
  echo Cargando catalogo y datos iniciales sin sobrescribir registros existentes...
  "%MYSQL%" -h 127.0.0.1 -P 3306 -u root donde_la_vivi_pos < "%INITIAL_DATA%"
)

netsh advfirewall firewall show rule name="Donde la Vivi Apache" >nul 2>&1
if errorlevel 1 netsh advfirewall firewall add rule name="Donde la Vivi Apache" dir=in action=allow protocol=TCP localport=80 profile=private >nul

echo.
echo INSTALACION COMPLETA
echo App local: http://127.0.0.1/donde-la-vivi/
echo App en red: http://192.168.0.200/donde-la-vivi/
echo MySQL se cerrara correctamente cuando Windows se apague.
echo Usa RESPALDAR_BD.bat periodicamente.
start "" "http://127.0.0.1/donde-la-vivi/"
pause
