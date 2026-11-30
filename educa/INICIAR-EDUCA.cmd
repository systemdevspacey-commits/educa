@echo off
cd /d "%~dp0"
echo.
echo Educa - Curriculo e formacao
echo Acesse http://127.0.0.1:5174 no navegador.
echo Entre com seu e-mail e senha. Novos usuarios sao criados pelo administrador.
echo Instalacao sem administrador: execute npm.cmd run admin:create com o banco ativo.
echo Mantenha esta janela aberta enquanto usa a plataforma.
echo.
call npm.cmd run local
pause
