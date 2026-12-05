@echo off
chcp 65001 >nul
title 市場對數通道報告 - 本機測試
cd /d "%~dp0"

echo ============================================================
echo   市場對數通道報告 - 本機測試 (測試完先用 deploy.bat 上載)
echo ============================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [錯誤] 搵唔到 Python。
    echo 請先去 https://www.python.org/downloads/ 下載並安裝 Python，
    echo 安裝嗰陣記得剔選 "Add python.exe to PATH" 呢個選項。
    echo.
    pause
    exit /b 1
)

echo [1/2] 檢查/安裝所需套件 (第一次可能要幾分鐘)...
python -m pip install --upgrade pip --quiet
python -m pip install yfinance pandas numpy --quiet

echo.
echo [2/2] 下載數據並產生報告，完成後會自動開瀏覽器...
echo       (保持呢個視窗開住，搜尋股票同短炒掃描先用得到；撳 Ctrl+C 停止)
echo ============================================================
echo.

python market_channels.py

echo.
echo 程式已經結束。
pause
