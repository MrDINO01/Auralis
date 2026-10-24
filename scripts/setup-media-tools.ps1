$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# Run this script from the Auralis project root. It downloads the Windows media
# executables into src-tauri/resources so Tauri can bundle them into the installer.
$projectRoot = (Get-Location).Path
$resources = Join-Path $projectRoot 'src-tauri\resources'
if (-not (Test-Path (Join-Path $projectRoot 'src-tauri\tauri.conf.json'))) {
    throw "Run this script from the Auralis project root (the folder containing src-tauri\tauri.conf.json). Current folder: $projectRoot"
}
New-Item -ItemType Directory -Force -Path $resources | Out-Null
$temp = Join-Path ([System.IO.Path]::GetTempPath()) ('auralis-media-tools-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $temp | Out-Null

function Download-File([string]$Url, [string]$Destination) {
    Write-Host "Downloading $([System.IO.Path]::GetFileName($Destination)) ..." -ForegroundColor Cyan
    Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $Destination
    if (-not (Test-Path $Destination) -or (Get-Item $Destination).Length -lt 1024) {
        throw "Download appears incomplete: $Destination"
    }
}

try {
    $ytDlpPath = Join-Path $resources 'yt-dlp.exe'
    $denoPath = Join-Path $resources 'deno.exe'
    $ffmpegPath = Join-Path $resources 'ffmpeg.exe'
    $ffprobePath = Join-Path $resources 'ffprobe.exe'

    # If another Auralis version in the same parent folder already contains a
    # tool, copy it first. This avoids re-downloading large binaries when making
    # a new release from an existing local checkout.
    $projectParent = Split-Path -Parent $projectRoot
    function Reuse-SiblingTool([string]$Name, [long]$MinimumBytes) {
        $target = Join-Path $resources $Name
        if ((Test-Path $target) -and (Get-Item $target).Length -ge $MinimumBytes) { return }
        $siblings = Get-ChildItem -LiteralPath $projectParent -Directory -ErrorAction SilentlyContinue |
            Where-Object { $_.FullName -ne $projectRoot -and $_.Name -like 'auralis-*' } |
            Sort-Object LastWriteTime -Descending
        foreach ($sibling in $siblings) {
            $candidatePaths = @(
                (Join-Path $sibling.FullName (Join-Path 'src-tauri' (Join-Path 'resources' $Name))),
                (Join-Path $sibling.FullName (Join-Path 'src-tauri' (Join-Path 'target' (Join-Path 'release' (Join-Path 'resources' $Name)))) )
            )
            foreach ($candidate in $candidatePaths) {
                if ((Test-Path $candidate) -and (Get-Item $candidate).Length -ge $MinimumBytes) {
                    Copy-Item -LiteralPath $candidate -Destination $target -Force
                    Write-Host "Reused $Name from $($sibling.Name)" -ForegroundColor Green
                    return
                }
            }
        }
    }
    Reuse-SiblingTool 'yt-dlp.exe' 5MB
    Reuse-SiblingTool 'deno.exe' 20MB
    Reuse-SiblingTool 'ffmpeg.exe' 5MB
    Reuse-SiblingTool 'ffprobe.exe' 5MB

    # Reuse valid executables already in the project. This matters for users on
    # metered/slow connections and means an interrupted build doesn't redownload
    # the large FFmpeg archive on the next attempt.
    if (-not (Test-Path $ytDlpPath) -or (Get-Item $ytDlpPath).Length -lt 5MB) {
        Download-File 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe' $ytDlpPath
    } else { Write-Host 'Reusing existing yt-dlp.exe' -ForegroundColor Green }
    $ytLicense = Join-Path $resources 'yt-dlp-LICENSE.txt'
    if (-not (Test-Path $ytLicense)) { try { Download-File 'https://raw.githubusercontent.com/yt-dlp/yt-dlp/master/LICENSE' $ytLicense } catch { Write-Warning "Couldn't download yt-dlp license text: $_" } }

    # Deno is only downloaded if its executable is missing/obviously incomplete.
    if (-not (Test-Path $denoPath) -or (Get-Item $denoPath).Length -lt 20MB) {
        $denoZip = Join-Path $temp 'deno.zip'
        Download-File 'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip' $denoZip
        $denoDir = Join-Path $temp 'deno'
        Expand-Archive -LiteralPath $denoZip -DestinationPath $denoDir -Force
        $denoExe = Get-ChildItem -LiteralPath $denoDir -Filter 'deno.exe' -Recurse | Select-Object -First 1
        if (-not $denoExe) { throw 'Could not find deno.exe inside the official Deno archive.' }
        Copy-Item -LiteralPath $denoExe.FullName -Destination $denoPath -Force
    } else { Write-Host 'Reusing existing deno.exe' -ForegroundColor Green }
    $denoLicense = Join-Path $resources 'deno-LICENSE.txt'
    if (-not (Test-Path $denoLicense)) { try { Download-File 'https://raw.githubusercontent.com/denoland/deno/main/LICENSE.md' $denoLicense } catch { Write-Warning "Couldn't download Deno license text: $_" } }

    # Only fetch the ~100 MB FFmpeg archive if either required binary is missing.
    $needFfmpeg = -not (Test-Path $ffmpegPath) -or (Get-Item $ffmpegPath).Length -lt 5MB
    $needFfprobe = -not (Test-Path $ffprobePath) -or (Get-Item $ffprobePath).Length -lt 5MB
    if ($needFfmpeg -or $needFfprobe) {
        $ffmpegZip = Join-Path $temp 'ffmpeg.zip'
        Download-File 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' $ffmpegZip
        $ffmpegDir = Join-Path $temp 'ffmpeg'
        Expand-Archive -LiteralPath $ffmpegZip -DestinationPath $ffmpegDir -Force
        $ffmpegExe = Get-ChildItem -LiteralPath $ffmpegDir -Filter 'ffmpeg.exe' -Recurse | Select-Object -First 1
        if (-not $ffmpegExe) { throw 'Could not find ffmpeg.exe inside the FFmpeg archive.' }
        $binDir = $ffmpegExe.Directory.FullName
        $foundFfprobe = Join-Path $binDir 'ffprobe.exe'
        if (-not (Test-Path $foundFfprobe)) { throw 'Could not find ffprobe.exe beside ffmpeg.exe.' }
        if ($needFfmpeg) { Copy-Item -LiteralPath $ffmpegExe.FullName -Destination $ffmpegPath -Force } else { Write-Host 'Reusing existing ffmpeg.exe' -ForegroundColor Green }
        if ($needFfprobe) { Copy-Item -LiteralPath $foundFfprobe -Destination $ffprobePath -Force } else { Write-Host 'Reusing existing ffprobe.exe' -ForegroundColor Green }
        $license = Get-ChildItem -LiteralPath $ffmpegDir -File -Recurse | Where-Object { $_.Name -match '^(LICENSE|COPYING)(\.txt|\.md)?$' } | Select-Object -First 1
        if ($license -and -not (Test-Path (Join-Path $resources 'FFMPEG-LICENSE.txt'))) { Copy-Item -LiteralPath $license.FullName -Destination (Join-Path $resources 'FFMPEG-LICENSE.txt') -Force }
    } else { Write-Host 'Reusing existing ffmpeg.exe and ffprobe.exe' -ForegroundColor Green }

    Write-Host ''
    Write-Host 'Media tools staged in src-tauri\resources:' -ForegroundColor Green
    Get-ChildItem -LiteralPath $resources -File | Where-Object { $_.Name -match '^(yt-dlp|deno|ffmpeg|ffprobe)\.exe$' } | Select-Object Name, @{Name='SizeMB';Expression={[math]::Round($_.Length / 1MB, 1)}} | Format-Table -AutoSize
    Write-Host 'Next: run npm.cmd run build, then npx.cmd tauri build --bundles nsis (or use npm.cmd run build:windows).' -ForegroundColor Green
}
finally {
    Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
}
