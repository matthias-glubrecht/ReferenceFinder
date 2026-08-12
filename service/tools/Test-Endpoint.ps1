<#
.SYNOPSIS
    Testet den bereitgestellten ReferenceFinder-Endpunkt gegen eine Testfarm.

.DESCRIPTION
    Läuft bewusst auf dem HOST, nicht in der VM: Aus einer PowerShell-Direct-Sitzung heraus
    scheitert jeder Webaufruf am fehlenden Netzwerktoken (Doppelsprung).

    Erwartet die Testinhalte, die Probe-Setup.ps1 und Probe-SetupPublishing.ps1 anlegen,
    in den Websitesammlungen /sites/dev und /sites/publishing unterhalb von -Root.

    Aufruf:  .\Test-Endpoint.ps1 -Root https://<host> -Cred $cred
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [System.Management.Automation.PSCredential] $Cred,

    [Parameter(Mandatory = $true)]
    [string] $Root
)

$ErrorActionPreference = 'Stop'
$Root = $Root.TrimEnd('/')

function Invoke-Endpoint {
    param(
        [string] $Titel,
        [string] $Url,
        [string] $Method = 'GET',
        [int] $Erwartet = 200
    )

    Write-Host ''
    Write-Host "### $Titel" -ForegroundColor Cyan

    $r = Invoke-WebRequest -Uri $Url -Method $Method -Credential $Cred -UseBasicParsing `
        -SkipCertificateCheck -SkipHttpErrorCheck -TimeoutSec 60

    $ok = if ($r.StatusCode -eq $Erwartet) { 'OK  ' } else { 'FEHL' }
    Write-Host ("  [{0}] HTTP {1} (erwartet {2})" -f $ok, $r.StatusCode, $Erwartet)

    if (-not $r.Content) { return }

    try { $json = $r.Content | ConvertFrom-Json } catch { Write-Host "  $($r.Content)"; return }

    # Fehlerhuelle auf Anfrageebene
    if ($json.PSObject.Properties.Name -contains 'error' -and $json.error -is [string]) {
        Write-Host ("  Fehler: {0}" -f $json.error) -ForegroundColor Yellow
        if ($json.PSObject.Properties.Name -contains 'code') { Write-Host ("  Code  : {0}" -f $json.code) }
        return
    }

    foreach ($block in $json.value) {
        Write-Host ("  ZIEL: {0}" -f $block.target.ServerRelativeUrl)
        if ($block.error) {
            Write-Host ("    Fehler: {0} [{1}]" -f $block.error.message, $block.error.code) -ForegroundColor Yellow
            continue
        }

        foreach ($richtung in @('backward', 'forward')) {
            $d = $block.$richtung
            if (-not $d) { continue }

            Write-Host ("    {0}: {1} Zeile(n), roh={2}, gefiltert={3}, gekuerzt={4}" -f `
                $richtung, $d.value.Count, $d.totalLinkCount, $d.trimmedCount, $d.truncated)

            foreach ($row in $d.value) {
                $defekt = if ($row.Links | Where-Object { $_.IsBroken }) { ' DEFEKT' } else { '' }
                Write-Host ("      [{0}] {1}  (x{2}){3}" -f $row.Kind, $row.Title, $row.OccurrenceCount, $defekt)
                Write-Host ("            {0}" -f $row.Url)
                if ($row.EditUrl) { Write-Host ("            edit: {0}" -f $row.EditUrl) }
            }
        }
    }
}

$pub = "$Root/sites/publishing"
$dev = "$Root/sites/dev"
$ep  = '_vti_bin/ReferenceFinder/FindReferences.ashx'

$bildDev = [uri]::EscapeDataString('/sites/dev/Freigegebene Dokumente/RF-Test-Bild.png')

Invoke-Endpoint -Titel '1 Publishing-Bild, Standard (pagesOnly=true)' `
    -Url "$pub/$ep`?file=/sites/publishing/PublishingImages/RF-Test-Bild.png"

Invoke-Endpoint -Titel '2 Dev-Bild: erscheint das Listenelement?' `
    -Url "$dev/$ep`?file=$bildDev"

Invoke-Endpoint -Titel '3 Dev-Bild ohne pagesOnly: alles anzeigen' `
    -Url "$dev/$ep`?file=$bildDev&pagesOnly=false"

Invoke-Endpoint -Titel '4 Falscher Kontext: Wurzelendpunkt mit Datei aus /sites/dev' `
    -Url "$Root/$ep`?file=$bildDev" -Erwartet 400

Invoke-Endpoint -Titel '5 Stapel mit drei Dateien, eine davon nicht vorhanden' `
    -Url "$pub/$ep`?file=/sites/publishing/PublishingImages/RF-Test-Bild.png&file=/sites/publishing/Seiten/Eine-Seite.aspx&file=/sites/publishing/Seiten/RF-Gibt-Es-Nicht.aspx"

Invoke-Endpoint -Titel '6 Forward Links der Publishing-Seite (defekter Verweis)' `
    -Url "$pub/$ep`?file=/sites/publishing/Seiten/Eine-Seite.aspx&direction=forward"

Invoke-Endpoint -Titel '7 Ohne file-Parameter' `
    -Url "$pub/$ep" -Erwartet 400

Invoke-Endpoint -Titel '8 POST statt GET' `
    -Url "$pub/$ep`?file=/sites/publishing/PublishingImages/RF-Test-Bild.png" -Method 'POST' -Erwartet 405

Write-Host ''
Write-Host 'Testlauf beendet.' -ForegroundColor Green
