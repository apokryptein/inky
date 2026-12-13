param(
    [switch]$Network,
    [string]$HostAddr = $(if ($env:HOST) { $env:HOST } else { "127.0.0.1" }),
    [int]$Port = $(if ($env:PORT) { [int]$env:PORT } else { 8765 })
)

$ErrorActionPreference = "Stop"

if ($Network) {
    $HostAddr = "0.0.0.0"
}

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RootDir "backend"
$VenvUvicorn = Join-Path $BackendDir ".venv\Scripts\uvicorn.exe"

if (-not (Test-Path $VenvUvicorn)) {
    Write-Error "Virtual environment not found at $VenvUvicorn. Run:`n  cd backend; python -m venv .venv; .venv\Scripts\pip install -r requirements.txt"
    exit 1
}

Write-Host "Starting Inky on http://${HostAddr}:${Port} ..."
if ($HostAddr -eq "0.0.0.0") {
    $lanIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.PrefixOrigin -ne "WellKnown" } |
        Select-Object -First 1 -ExpandProperty IPAddress)
    if ($lanIp) {
        Write-Host "  LAN / phone / tablet: http://${lanIp}:${Port}"
    }
}

if (-not $env:INKY_API_BASE) {
    Write-Host "  Tip: set `$env:INKY_API_BASE = 'http://127.0.0.1:8080/v1' to connect to llama-server or vLLM."
}

Set-Location $BackendDir
& $VenvUvicorn server:app --host $HostAddr --port $Port
