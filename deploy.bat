@echo off
chcp 65001 >nul
title 上載到 GitHub (自動更新網站)
cd /d "%~dp0"
set REPO_URL=https://github.com/anthonyongggg/kc-code.git

echo ============================================================
echo   自動上載: 本機檔案 -^> GitHub -^> 自動生成報告 -^> Netlify 部署
echo ============================================================
echo.

where git >nul 2>nul
if errorlevel 1 (
    echo [錯誤] 搵唔到 Git。請先去 https://git-scm.com/downloads 安裝，
    echo 裝完重開呢個檔案。
    pause
    exit /b 1
)

REM ---- D: 碟等唔記錄擁有者嘅檔案系統，Git 會報 "dubious ownership"，所以先信任呢個資料夾 ----
set "SAFEDIR=%CD:\=/%"
git config --global --get-all safe.directory | findstr /c:"%SAFEDIR%" >nul
if errorlevel 1 git config --global --add safe.directory "%SAFEDIR%"

REM ---- 第一次使用 (或者上次連接做到一半): 將呢個資料夾連去你個 GitHub repo，唔會郁你本機檔案 ----
git rev-parse --verify HEAD >nul 2>nul
if errorlevel 1 (
    echo 第一次使用: 連接 GitHub repo ...
    git init -b main
    git remote remove origin >nul 2>nul
    git remote add origin %REPO_URL%
    git fetch origin
    if errorlevel 1 (
        echo [錯誤] 連唔到 GitHub。如果彈出登入視窗，請登入你個 GitHub 帳號再試。
        pause
        exit /b 1
    )
    git reset origin/main
    REM 還原 GitHub 上有、但本機冇嘅檔案 (例如 site/index.html)，避免之後同步出現衝突
    for /f "delims=" %%f in ('git ls-files --deleted') do git checkout -- "%%f"
)

REM ---- 如果未設定名同 email，用預設 (只影響呢個資料夾) ----
git config user.name >nul 2>nul
if errorlevel 1 git config user.name "kc-deploy"
git config user.email >nul 2>nul
if errorlevel 1 git config user.email "kc-deploy@users.noreply.github.com"

REM ---- 只加入指定檔案 (唔會誤刪 GitHub 上面 site/index.html 呢個生成咗嘅報告) ----
git add market_channels.py report_template.html netlify netlify.toml .github run_market_channels.bat deploy.bat

git diff --cached --quiet
if errorlevel 1 (
    git commit -m "Update %date% %time%"
) else (
    echo 冇新改動，檢查有冇之前未成功上載嘅 commit ...
)

git pull --rebase --autostash origin main
if errorlevel 1 (
    echo [錯誤] 同 GitHub 同步失敗，請將上面紅字截圖畀我。
    pause
    exit /b 1
)

set AHEAD=0
for /f %%n in ('git rev-list --count origin/main..HEAD') do set AHEAD=%%n
if "%AHEAD%"=="0" (
    echo 本機同 GitHub 已經完全一致，冇嘢要上載。
    pause
    exit /b 0
)

git push origin main
if errorlevel 1 (
    echo [錯誤] 上載失敗，請將上面紅字截圖畀我。
    echo 如果彈出過 GitHub 登入視窗，請登入完成，唔好關閉。
    pause
    exit /b 1
)

echo.
echo ============================================================
echo   上載完成！
echo   GitHub 會自動生成新報告 (約 1-2 分鐘)，之後 Netlify 自動部署。
echo   進度: https://github.com/anthonyongggg/kc-code/actions
echo ============================================================
start https://github.com/anthonyongggg/kc-code/actions
pause
