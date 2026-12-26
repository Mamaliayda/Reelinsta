@echo off
REM نصب پیش‌نیازها روی ویندوز: Node، پکیج‌ها، و بررسی FFmpeg
where node >nul 2>nul || (echo Node.js نصب نیست: https://nodejs.org & exit /b 1)
where ffmpeg >nul 2>nul || (echo FFmpeg در PATH نیست: https://www.gyan.dev/ffmpeg/builds/ & exit /b 1)
where python >nul 2>nul || (echo Python 3 لازم است & exit /b 1)
call npm install || exit /b 1
echo آماده است. برای پیش‌نمایش: render.bat preview
