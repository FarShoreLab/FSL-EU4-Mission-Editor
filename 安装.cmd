@echo off
chcp 65001 >nul
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 (
    python -X utf8 src\build.py
) else (
    py -3 -X utf8 src\build.py
)
if errorlevel 1 echo 请确认已安装 Python 3.10 或更高版本，并选择原版 1.1.8 的目录。
pause
