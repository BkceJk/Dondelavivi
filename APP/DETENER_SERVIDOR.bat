@echo off
setlocal
echo Cerrando MySQL de forma segura...
"C:\xampp\mysql\bin\mysqladmin.exe" -h 127.0.0.1 -P 3306 -u root shutdown 2>nul
echo Cerrando Apache...
call "C:\xampp\apache_stop.bat" >nul 2>&1
echo Servidor detenido correctamente.
pause
