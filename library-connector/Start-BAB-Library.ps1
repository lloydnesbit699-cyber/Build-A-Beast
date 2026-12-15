# BAB Library Connector launcher - double-click "BAB Library" on the Desktop.
# Starts the library server on Harley if it is not already running, then
# opens Build-A-Beast in the browser with the Harley Library panel ready.
$ErrorActionPreference = 'SilentlyContinue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = 8791
$url = "http://localhost:$port/"

function Test-LibraryUp {
  try {
    $r = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 2
    return $r.ok -eq $true
  } catch { return $false }
}

if (-not (Test-LibraryUp)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
  Start-Process -FilePath $node -ArgumentList "`"$here\bab-library-server.mjs`"" `
    -WorkingDirectory $here -WindowStyle Hidden
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 700
    if (Test-LibraryUp) { break }
  }
}
Start-Process $url
