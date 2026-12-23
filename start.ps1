# CausalX AI — One-Command Local Startup Script (Windows PowerShell)
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"

Write-Host "Starting CausalX AI Backend (FastAPI + LangGraph) on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$BackendDir'; python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

Start-Sleep -Seconds 2

Write-Host "Starting CausalX AI Frontend (React + Vite) on http://localhost:5173 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$FrontendDir'; npm run dev"

Write-Host ""
Write-Host "CausalX AI is launching!" -ForegroundColor Green
Write-Host "  Frontend UI : http://localhost:5173"
Write-Host "  Backend API : http://127.0.0.1:8000/docs"
Write-Host "  Safety Mode : STRICT READ-ONLY (No auto-remediation)"
