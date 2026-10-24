param(
  [Parameter(Mandatory=$true)]
  [string]$PayloadRoot
)
$ErrorActionPreference='Stop'
Write-Host 'Installing Auralis for Windows (UWP/MSIX package)'
$cert = Get-ChildItem -LiteralPath $PayloadRoot -Recurse -File -Filter 'Auralis_Development.cer' | Select-Object -First 1
if (-not $cert) { throw 'Auralis development signing certificate was not included in the build.' }
$pkg = Get-ChildItem -LiteralPath $PayloadRoot -Recurse -File |
  Where-Object { $_.Extension -in '.msixbundle','.appxbundle','.msix','.appx' -and $_.Name -notmatch '\.(resources|scale)-' } |
  Sort-Object @{Expression={ switch ($_.Extension) { '.msixbundle' { 0 } '.appxbundle' { 1 } '.msix' { 2 } '.appx' { 3 } default { 9 } } }} |
  Select-Object -First 1
if (-not $pkg) { throw 'No MSIX/AppX package found. Nothing was installed.' }

Write-Host "Installer package: $($pkg.FullName)"
Write-Host 'Importing the Auralis development signing certificate into LocalMachine TrustedPeople.'
Write-Host 'This is a self-signed DEVELOPMENT certificate, NOT a public code-signing certificate.'
Import-Certificate -FilePath $cert.FullName -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople' | Out-Null

$deps = @(Get-ChildItem -LiteralPath $PayloadRoot -Recurse -File |
  Where-Object { $_.FullName -match '[\\/]Dependencies[\\/]' -and $_.Extension -in '.appx','.msix' -and $_.Name -match 'x64|neutral' } |
  Select-Object -ExpandProperty FullName)
if ($deps.Count -gt 0) {
  Write-Host "Installing package with $($deps.Count) dependencies."
  Add-AppxPackage -Path $pkg.FullName -DependencyPath $deps
} else {
  Add-AppxPackage -Path $pkg.FullName
}
Write-Host 'Auralis was installed successfully. Find Auralis in the Windows Start menu.'
