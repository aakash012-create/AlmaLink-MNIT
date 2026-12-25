# Launch AlmaLink MNIT backend for physical phone testing (over same Wi-Fi)
# Finds your active IPv4 address (e.g. 10.78.140.218) and binds Django ASGI to 0.0.0.0:8000.
$wifiIp = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
    $_.InterfaceAlias -match "Wi-Fi|Wireless" -and $_.IPAddress -notlike "169.254.*"
} | Select-Object -First 1 -ExpandProperty IPAddress)

if (-not $wifiIp) {
    $wifiIp = Read-Host "Could not auto-detect Wi-Fi IP. Enter your PC IPv4 from ipconfig"
}

Write-Host "Using Wi-Fi IP: $wifiIp" -ForegroundColor Cyan
Write-Host "API URL for phone: http://${wifiIp}:8000/api/v1" -ForegroundColor Green
Write-Host "Web URL for phone: http://${wifiIp}:3000" -ForegroundColor Green

$env:DJANGO_DEBUG = "true"
$env:DJANGO_ALLOWED_HOSTS = "localhost,127.0.0.1,$wifiIp"
$env:CORS_ALLOWED_ORIGINS = "http://localhost:3000,http://127.0.0.1:3000,http://${wifiIp}:3000"

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\backend'; python manage.py migrate; uvicorn config.asgi:application --host 0.0.0.0 --port 8000 --reload"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$PSScriptRoot\web'; `$env:NEXT_PUBLIC_API_BASE_URL='http://${wifiIp}:8000/api/v1'; `$env:NEXT_PUBLIC_WS_BASE_URL='ws://${wifiIp}:8000/ws/chat'; npm run dev -- -H 0.0.0.0 -p 3000"

Write-Host "`nTo install/run the Flutter Android app on a USB-connected phone:" -ForegroundColor Yellow
Write-Host "  cd android"
Write-Host "  flutter run --dart-define=API_BASE_URL=http://${wifiIp}:8000/api/v1 --dart-define=WS_BASE_URL=ws://${wifiIp}:8000/ws/chat"
