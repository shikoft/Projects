@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Can cai Node.js 24.x truoc khi chay.
 pause
 exit /b 1
)
node -e "if (Number(process.versions.node.split('.')[0]) !== 24) { console.error('Can dung Node.js 24.x. Phien ban hien tai: ' + process.version); process.exit(1); }"
if errorlevel 1 goto failed
where npm >nul 2>nul
if errorlevel 1 (
 echo Khong tim thay npm. Hay cai lai Node.js 24.x kem npm.
 goto failed
)
echo Dang cai dependency theo package-lock.json...
call npm ci
if errorlevel 1 goto failed
echo Dang tao Prisma Client...
call npm run db:generate
if errorlevel 1 goto failed
echo Dang build giao dien tu source hien tai...
call npm run build
if errorlevel 1 goto failed
echo Dang khoi dong Co va Khoi...
call npm start
if errorlevel 1 goto failed
exit /b 0
:failed
echo.
echo Khoi dong chua hoan tat. Doc loi o buoc phia tren roi thu lai.
pause
exit /b 1
