# Launch AlmaLink MNIT backend for physical phone testing (over same Wi-Fi, hotspot, or USB tethering)
# Auto-detects the active IPv4 address with a default gateway and binds Django ASGI to 0.0.0.0:8000.
$activeIp = (Get-NetIPConfiguration | Where-Object {
    $_.IPv4DefaultGateway -ne $null -and $_.IPv4Address.IPAddress -notlike "169.254.*"
} | Select-Object -First 1).IPv4Address.IPAddress

if (-not $activeIp) {
    $activeIp = Read-Host "Could not auto-detect active IP. Enter your PC IPv4 from ipconfig"
}

Write-Host "Using PC IP: $activeIp" -ForegroundColor Cyan
Write-Host "API URL for phone: http://${activeIp}:8000/api/v1" -ForegroundColor Green
Write-Host "Web URL for phone: http://${activeIp}:3000" -ForegroundColor Green

$allowedHosts = "localhost,127.0.0.1,$activeIp"
$corsOrigins = "http://localhost:3000,http://127.0.0.1:3000,http://${activeIp}:3000"

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\backend'; `$env:DJANGO_DEBUG='true'; `$env:DJANGO_ALLOWED_HOSTS='$allowedHosts'; `$env:CORS_ALLOWED_ORIGINS='$corsOrigins'; python manage.py migrate; python -m uvicorn config.asgi:application --host 0.0.0.0 --port 8000 --reload"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\web'; `$env:NEXT_PUBLIC_API_BASE_URL='http://${activeIp}:8000/api/v1'; `$env:NEXT_PUBLIC_WS_BASE_URL='ws://${activeIp}:8000/ws/chat'; npm run dev -- -H 0.0.0.0 -p 3000"

Write-Host "`nIn the Android app, tap 'Server URL Settings' on the login screen and set:" -ForegroundColor Yellow
Write-Host "  http://${activeIp}:8000/api/v1"
Write-Host "`nOr run/rebuild directly with Flutter:" -ForegroundColor Yellow
Write-Host "  cd android"
Write-Host "  flutter run --dart-define=API_BASE_URL=http://${activeIp}:8000/api/v1 --dart-define=WS_BASE_URL=ws://${activeIp}:8000/ws/chat"
