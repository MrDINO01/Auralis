param(
  [Parameter(Mandatory = $true)]
  [string]$PayloadRoot
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$logDirectory = Join-Path $env:ProgramData 'Auralis'
$logPath = Join-Path $logDirectory 'install.log'
$errorPath = Join-Path $logDirectory 'install-error.txt'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
Remove-Item -LiteralPath $errorPath -Force -ErrorAction SilentlyContinue
$started = Get-Date
$transcriptStarted = $false
try {
  Start-Transcript -Path $logPath -Append -ErrorAction Stop | Out-Null
  $transcriptStarted = $true
  Write-Host 'Installing Auralis for Windows (self-signed UWP/MSIX preview)...'
  Write-Host "Log file: $logPath"
  Write-Host "Windows: $([System.Environment]::OSVersion.VersionString)"
  Write-Host "Package folder: $PayloadRoot"

  $cert = Get-ChildItem -LiteralPath $PayloadRoot -Recurse -File -Filter 'Auralis_Development.cer' |
    Select-Object -First 1
  if (-not $cert) {
    throw 'The development signing certificate is missing from the installer.'
  }

  # Prefer the signed x64 application MSIX in AppPackages. Never select a
  # localization, scale, framework dependency, or resource-only MSIX.
  $pkg = Get-ChildItem -LiteralPath $PayloadRoot -Recurse -File -Filter '*_x64.msix' |
    Where-Object { $_.FullName -match '[\\/]AppPackages[\\/]' } |
    Select-Object -First 1
  if (-not $pkg) {
    $pkg = Get-ChildItem -LiteralPath $PayloadRoot -Recurse -File -Filter '*_x64.msixbundle' |
      Where-Object { $_.FullName -match '[\\/]AppPackages[\\/]' } |
      Select-Object -First 1
  }
  if (-not $pkg) {
    throw 'The signed x64 Auralis installation package was not found.'
  }

  $dependencies = @(Get-ChildItem -LiteralPath $PayloadRoot -Recurse -File |
    Where-Object {
      $_.FullName -match '[\\/]Dependencies[\\/]x64[\\/]' -and
      $_.Extension -in '.appx', '.msix'
    } | Select-Object -ExpandProperty FullName)

  Write-Host "Selected application package: $($pkg.FullName)"
  Write-Host "Dependency packages: $($dependencies.Count)"
  $dependencies | ForEach-Object { Write-Host "  $_" }

  Write-Host 'Trusting the included Auralis development signing certificate for this computer.'
  $added = Import-Certificate -FilePath $cert.FullName -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople' -ErrorAction Stop
  Write-Host "Certificate thumbprint: $($added.Thumbprint)"

  Write-Host 'Deploying Auralis as the current Windows user...'
  if ($dependencies.Count -gt 0) {
    Add-AppxPackage -Path $pkg.FullName -DependencyPath $dependencies -ErrorAction Stop
  } else {
    Add-AppxPackage -Path $pkg.FullName -ErrorAction Stop
  }

  Write-Host 'SUCCESS: Auralis installed. Check the Windows Start menu.'
  if ($transcriptStarted) { Stop-Transcript | Out-Null }
  exit 0
} catch {
  $details = ($_ | Format-List * -Force | Out-String)
  $message = "Auralis installation failed: $($_.Exception.Message)"
  Write-Host $message -ForegroundColor Red
  Write-Host "Full diagnostics: $logPath" -ForegroundColor Yellow
  $lines = @($message, '', 'PowerShell diagnostic details:', $details)
  try {
    $events = @(Get-WinEvent -FilterHashtable @{
      LogName='Microsoft-Windows-AppXDeploymentServer/Operational'
      StartTime=$started.AddMinutes(-1)
    } -MaxEvents 30 -ErrorAction Stop)
    if ($events.Count -gt 0) {
      $eventText = $events | Select-Object TimeCreated,Id,LevelDisplayName,Message |
        Format-List | Out-String -Width 160
      $lines += @('', 'Recent Windows AppX deployment events:', $eventText)
    }
  } catch {
    $lines += @('', 'Windows AppX event log unavailable.')
  }
  $lines | Set-Content -Path $errorPath -Encoding UTF8 -ErrorAction SilentlyContinue
  Write-Host "Error report: $errorPath" -ForegroundColor Yellow
  if ($transcriptStarted) { try { Stop-Transcript | Out-Null } catch {} }
  exit 1
}
