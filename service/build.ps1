<#
.SYNOPSIS
    Baut ReferenceFinder.dll, stellt das Paket bereit und erzeugt dist\ReferenceFinder.wsp.

.DESCRIPTION
    Ablauf:
      1. Schlüssel für den starken Namen (ReferenceFinder.snk) erzeugen, falls nicht vorhanden.
      2. ReferenceFinder.csproj mit MSBuild übersetzen (Release).
      3. Das tatsächliche PublicKeyToken aus der gebauten Assembly auslesen.
      4. Ordner build\ mit manifest.xml, der DLL und FindReferences.ashx füllen; dabei wird das
         Token in die Handlerdirektive eingesetzt.
      5. Alles mit makecab zu dist\ReferenceFinder.wsp packen.

    Auf einem Rechner ausführen, auf dem SharePoint installiert ist, damit Microsoft.SharePoint.dll
    aufgelöst wird - oder eine Kopie unter refs\Microsoft.SharePoint.dll ablegen.
#>
[CmdletBinding()]
param(
    [string] $Configuration = 'Release'
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$snkPath   = Join-Path $PSScriptRoot 'ReferenceFinder.snk'
$csproj    = Join-Path $PSScriptRoot 'ReferenceFinder.csproj'
$outDll    = Join-Path $PSScriptRoot ("bin\{0}\ReferenceFinder.dll" -f $Configuration)
$buildDir  = Join-Path $PSScriptRoot 'build'
$distDir   = Join-Path $PSScriptRoot 'dist'
$ashxDir   = Join-Path $PSScriptRoot 'package\ISAPI\ReferenceFinder'
$layoutDir = Join-Path $PSScriptRoot 'package\LAYOUTS\ReferenceFinder'
$featDir   = Join-Path $PSScriptRoot 'package\FEATURES'
$manifest  = Join-Path $PSScriptRoot 'package\manifest.xml'
$ddf       = Join-Path $PSScriptRoot 'package\ReferenceFinder.ddf'

# --- 1. Schlüssel für den starken Namen ---------------------------------
if (-not (Test-Path $snkPath)) {
    Write-Host 'Erzeuge Schlüssel für den starken Namen: ReferenceFinder.snk ...'
    $rsa = New-Object System.Security.Cryptography.RSACryptoServiceProvider(2048)
    try {
        # ExportCspBlob($true) liefert ein CryptoAPI-PRIVATEKEYBLOB - genau das .snk-Format.
        [IO.File]::WriteAllBytes($snkPath, $rsa.ExportCspBlob($true))
    }
    finally {
        $rsa.Clear()
    }
}

# --- 2. MSBuild suchen ---------------------------------------------------
function Get-MSBuild {
    $cmd = Get-Command msbuild.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (Test-Path $vswhere) {
        $path = & $vswhere -latest -prerelease -products * `
            -requires Microsoft.Component.MSBuild `
            -find 'MSBuild\**\Bin\MSBuild.exe' | Select-Object -First 1
        if ($path -and (Test-Path $path)) { return $path }
    }

    $fallback = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\MSBuild.exe'
    if (Test-Path $fallback) { return $fallback }

    throw 'MSBuild.exe wurde nicht gefunden. Visual Studio Build Tools oder das .NET Framework installieren.'
}

$msbuild = Get-MSBuild
Write-Host "Verwende MSBuild: $msbuild"

# --- 3. Übersetzen -------------------------------------------------------
& $msbuild $csproj /nologo /verbosity:minimal /p:Configuration=$Configuration
if ($LASTEXITCODE -ne 0) { throw "MSBuild ist mit Exitcode $LASTEXITCODE fehlgeschlagen." }
if (-not (Test-Path $outDll)) { throw "Buildergebnis nicht gefunden: $outDll" }

# --- 4. Tatsächliches PublicKeyToken auslesen ----------------------------
$asmName = [System.Reflection.AssemblyName]::GetAssemblyName($outDll)
$tokenBytes = $asmName.GetPublicKeyToken()
if (-not $tokenBytes -or $tokenBytes.Length -eq 0) {
    throw 'Die gebaute Assembly hat keinen starken Namen. ReferenceFinder.snk und die Signierung prüfen.'
}
$publicKeyToken = -join ($tokenBytes | ForEach-Object { $_.ToString('x2') })
Write-Host "PublicKeyToken: $publicKeyToken"

$assemblyVersion = $asmName.Version.ToString()
Write-Host "AssemblyVersion: $assemblyVersion"

# --- 5. Paket zusammenstellen --------------------------------------------
if (Test-Path $buildDir) { Remove-Item $buildDir -Recurse -Force }
New-Item -ItemType Directory -Path $buildDir | Out-Null
New-Item -ItemType Directory -Path (Join-Path $buildDir 'ISAPI\ReferenceFinder') | Out-Null

Copy-Item $manifest (Join-Path $buildDir 'manifest.xml') -Force
Copy-Item $outDll   (Join-Path $buildDir 'ReferenceFinder.dll') -Force

# Jeden Handler bereitstellen und die tatsächliche Version samt PublicKeyToken in die Direktive einsetzen.
foreach ($ashxFile in Get-ChildItem -Path $ashxDir -Filter '*.ashx') {
    $ashx = (Get-Content $ashxFile.FullName -Raw).Replace('{PUBLICKEYTOKEN}', $publicKeyToken).Replace('{VERSION}', $assemblyVersion)
    Set-Content -Path (Join-Path $buildDir ('ISAPI\ReferenceFinder\{0}' -f $ashxFile.Name)) -Value $ashx -NoNewline
}

# Anwendungsseite und Feature unverändert übernehmen.
New-Item -ItemType Directory -Path (Join-Path $buildDir 'TEMPLATE\LAYOUTS\ReferenceFinder') | Out-Null
Copy-Item (Join-Path $layoutDir '*') (Join-Path $buildDir 'TEMPLATE\LAYOUTS\ReferenceFinder') -Recurse -Force
Copy-Item $featDir (Join-Path $buildDir 'FEATURES') -Recurse -Force

# --- 6. WSP packen -------------------------------------------------------
if (Test-Path $distDir) { Remove-Item $distDir -Recurse -Force }
New-Item -ItemType Directory -Path $distDir | Out-Null

& makecab.exe /f $ddf | Out-Null
if ($LASTEXITCODE -ne 0) { throw "makecab ist mit Exitcode $LASTEXITCODE fehlgeschlagen." }

# makecab legt setup.inf und setup.rpt neben der Ausgabe ab; diese Stördateien entfernen.
Remove-Item (Join-Path $PSScriptRoot 'setup.inf'), (Join-Path $PSScriptRoot 'setup.rpt') -ErrorAction SilentlyContinue

$wsp = Join-Path $distDir 'ReferenceFinder.wsp'
if (-not (Test-Path $wsp)) { throw "Das WSP wurde nicht erzeugt: $wsp" }
Write-Host ""
Write-Host "Fertig. Paket: $wsp"
