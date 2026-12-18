@echo off
rem PS FITNESS ZONE - saves a full copy of the MySQL database into the "backups" folder.
rem If you created your own MySQL user, put it here:
set DBUSER=root
set DBPASS=
set DBNAME=ps_fitness
set MYSQLDUMP=C:\xampp\mysql\bin\mysqldump.exe

cd /d "%~dp0"
if not exist backups mkdir backups
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HH-mm"') do set STAMP=%%i
if defined DBPASS (set PASSARG=-p%DBPASS%) else (set PASSARG=)
"%MYSQLDUMP%" -u %DBUSER% %PASSARG% --default-character-set=utf8mb4 %DBNAME% > "backups\ps_fitness_%STAMP%.sql"
if errorlevel 1 (echo BACKUP FAILED - is MySQL running? & pause & exit /b 1)
echo Backup saved: backups\ps_fitness_%STAMP%.sql
pause
