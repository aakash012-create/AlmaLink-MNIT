# Launch AlmaLink MNIT Backend (Django + ASGI WebSockets) & Web App (Next.js)
Write-Host "Starting AlmaLink MNIT backend on http://localhost:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\backend'; python manage.py migrate; python -m uvicorn config.asgi:application --reload --port 8000"

Write-Host "Starting AlmaLink MNIT web app on http://localhost:3000 ..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\web'; npm run dev"
