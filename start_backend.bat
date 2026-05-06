@echo off
title Freight Flick Backend
cd /d "%~dp0backend"
echo =======================================
echo   Freight Flick Backend Starting...
echo   URL: http://127.0.0.1:8000
echo   Docs: http://127.0.0.1:8000/docs
echo   Press CTRL+C to stop
echo =======================================
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
pause
