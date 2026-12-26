@echo off
REM render.bat            → نسخه نهایی 1080x1920 60fps
REM render.bat preview    → پیش‌نمایش 540x960 30fps
REM render.bat stills     → عکس‌های بازبینی
call python tools\audio_mix.py || exit /b 1
if /i "%1"=="preview" ( node render.mjs --preview & exit /b 0 )
if /i "%1"=="stills"  ( node render.mjs --stills 2,12,30,50 & exit /b 0 )
node render.mjs
