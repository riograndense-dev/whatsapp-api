
@echo off
setlocal
chcp 65001 >nul
title Atualizador GitHub - Windows

:: CONFIGURACOES
set "REPO=C:\App\whatsapp-api"
set "BRANCH=main"
set "SERVICO=WhatsAppAPI"

:: CORES ANSI
for /F %%a in ('echo prompt $E ^| cmd') do set "ESC=%%a"

echo.
echo %ESC%[96m========================================%ESC%[0m
echo         ATUALIZADOR WHATSAPP SERVICE
echo %ESC%[96m========================================%ESC%[0m
echo.

:: ENTRAR NO REPOSITORIO
cd /d "%REPO%" || goto erro

:: BAIXAR ATUALIZACOES
echo %ESC%[33m[1/4] Buscando atualizacoes...%ESC%[0m
git pull --ff-only origin %BRANCH%
if errorlevel 1 goto erro

:: PARAR SERVICO
echo %ESC%[33m[2/4] Parando %SERVICO%...%ESC%[0m
net stop "%SERVICO%"
if errorlevel 1 goto erro

:: EXCLUIR PASTA .data
echo %ESC%[33m[3/4] Excluindo pasta .data...%ESC%[0m
rmdir /s /q ".data"
if errorlevel 1 goto erro

:: INICIAR SERVICO
echo %ESC%[33m[4/4] Iniciando %SERVICO%...%ESC%[0m
net start "%SERVICO%"
if errorlevel 1 goto erro

echo.
echo %ESC%[92m[OK] Atualizacao concluida!%ESC%[0m
goto fim

:erro
echo.
echo %ESC%[91m[ERRO] Operacao interrompida!%ESC%[0m

:fim
echo.
pause
endlocal
