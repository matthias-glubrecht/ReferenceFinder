<#
.SYNOPSIS
    Erzeugt das Bündel und das Stylesheet für die Layouts-Seite.

.DESCRIPTION
    Benutzt bewusst nur die Werkzeuge, die im Web-Part-Projekt ohnehin liegen: TypeScript 2.4.2
    und webpack 3.6. Es wird nichts nachinstalliert - npm-Installationen haben in diesem
    SPFx-1.4.1-Projekt schon einmal die node_modules zerlegt.

    Voraussetzung: "gulp bundle" muss mindestens einmal gelaufen sein. Die SPFx-Werkzeugkette
    erzeugt daraus ReferenceFinder.module.scss.ts (die Klassennamen) und die zugehörige
    CSS-Datei. Beide werden hier weiterverwendet.

    Ergebnis: reference-finder-page.js und reference-finder-page.css in
    service\package\LAYOUTS\ReferenceFinder\. Von dort holt service\build.ps1 sie ins WSP.

    Aufruf:  .\build.ps1
#>
[CmdletBinding()]
param(
    [string] $NodeVersion = '8.17.0'
)

$ErrorActionPreference = 'Stop'

$webpart = Split-Path -Parent $PSScriptRoot
$ziel = Join-Path $webpart '..\service\package\LAYOUTS\ReferenceFinder'
$ziel = [IO.Path]::GetFullPath($ziel)

$cssQuelle = Join-Path $webpart 'lib\webparts\referenceFinder\components\ReferenceFinder.module.css'
if (-not (Test-Path $cssQuelle)) {
    throw "Nicht gefunden: $cssQuelle`nZuerst im Web-Part-Projekt 'gulp bundle --ship' ausführen."
}

Push-Location $webpart
try {
    Write-Host 'Übersetze den Seitenwirt ...'
    & fnm exec --using=$NodeVersion -- node.exe .\node_modules\typescript\bin\tsc -p .\pagehost\tsconfig.json
    if ($LASTEXITCODE -ne 0) { throw "tsc ist mit Exitcode $LASTEXITCODE fehlgeschlagen." }

    Write-Host 'Bündele ...'
    & fnm exec --using=$NodeVersion -- node.exe .\node_modules\webpack\bin\webpack.js --config .\pagehost\webpack.config.js -p
    if ($LASTEXITCODE -ne 0) { throw "webpack ist mit Exitcode $LASTEXITCODE fehlgeschlagen." }
}
finally {
    Pop-Location
}

# Die Klassennamen im Bündel tragen den Hash aus genau diesem gulp-Lauf; deshalb muss das
# Stylesheet aus demselben Lauf stammen.
#
# SPFx hinterlegt Themenfarben als Platzhalter "[theme:name, default: #wert]" und löst sie erst
# im Ladeprogramm des Web Parts auf. Die Layouts-Seite bindet die Datei dagegen unverändert per
# <link> ein - dort ist der Platzhalter ungültiges CSS, und der Browser verwirft die ganze
# Deklaration stillschweigend. Deshalb hier auf den Vorgabewert zurückschreiben.
$css = [IO.File]::ReadAllText($cssQuelle)
$css = [regex]::Replace($css, '"\[theme:[^,\]]+,\s*default:\s*([^\]]+)\]"', '$1')
[IO.File]::WriteAllText((Join-Path $ziel 'reference-finder-page.css'), $css, (New-Object Text.UTF8Encoding($false)))

Write-Host ''
foreach ($datei in @('reference-finder-page.js', 'reference-finder-page.css')) {
    $pfad = Join-Path $ziel $datei
    $info = Get-Item $pfad
    Write-Host ("{0,-28} {1,8:N0} KB" -f $info.Name, ($info.Length / 1KB))
}
