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

$script:FehlerZahl = 0

function Invoke-Endpoint {
    param(
        [string] $Titel,
        [string] $Url,
        [string] $Method = 'GET',
        [int] $Erwartet = 200,
        [string] $Body,
        [string] $ErwarteterCode
    )

    Write-Host ''
    Write-Host "### $Titel" -ForegroundColor Cyan

    $argumente = @{
        Uri                  = $Url
        Method               = $Method
        Credential           = $Cred
        UseBasicParsing      = $true
        SkipCertificateCheck = $true
        SkipHttpErrorCheck   = $true
        TimeoutSec           = 60
    }

    if ($PSBoundParameters.ContainsKey('Body')) {
        $argumente['Body'] = $Body
        $argumente['ContentType'] = 'application/json'
    }

    $r = Invoke-WebRequest @argumente

    Write-Ergebnis ($r.StatusCode -eq $Erwartet) ("HTTP {0} (erwartet {1})" -f $r.StatusCode, $Erwartet)

    if (-not $r.Content) {
        if ($ErwarteterCode) { Write-Ergebnis $false "Kein Rumpf, erwartet wurde Code '$ErwarteterCode'" }
        return
    }

    try { $json = $r.Content | ConvertFrom-Json } catch { Write-Host "  $($r.Content)"; return }

    # Fehlerhülle auf Anfrageebene: { "error": { "code", "message", ggf. "value" } }
    if ($json.PSObject.Properties.Name -contains 'error' -and $null -ne $json.error -and
        $json.error.PSObject.Properties.Name -contains 'code') {

        Write-Host ("  Fehler: {0}" -f $json.error.message) -ForegroundColor Yellow
        Write-Host ("  Code  : {0}" -f $json.error.code)
        if ($json.error.PSObject.Properties.Name -contains 'value') {
            Write-Host ("  Wert  : {0}" -f $json.error.value)
        }

        Write-Ergebnis ([bool]$json.error.message) 'Meldungstext ist nicht leer'
        if ($ErwarteterCode) {
            Write-Ergebnis ($json.error.code -eq $ErwarteterCode) `
                ("Code '{0}' (erwartet '{1}')" -f $json.error.code, $ErwarteterCode)
        }
        return
    }

    if ($ErwarteterCode) {
        Write-Ergebnis $false "Erfolgsantwort statt Fehlercode '$ErwarteterCode'"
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

            Write-Host ("    {0}: {1} Zeile(n), roh={2}, gefiltert={3}, gekürzt={4}" -f `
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

function Write-Ergebnis {
    param(
        [bool] $Zutreffend,
        [string] $Text
    )

    if ($Zutreffend) {
        Write-Host ("  [OK  ] {0}" -f $Text)
    }
    else {
        Write-Host ("  [FEHL] {0}" -f $Text) -ForegroundColor Red
        $script:FehlerZahl++
    }
}

function New-Rumpf {
    param(
        [string[]] $Dateien,
        [string] $Richtung = 'backward',
        $SeitenNur
    )

    $inhalt = [ordered]@{ files = $Dateien; direction = $Richtung }
    if ($null -ne $SeitenNur) { $inhalt['pagesOnly'] = $SeitenNur }
    return ($inhalt | ConvertTo-Json -Compress)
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
    -Url "$Root/$ep`?file=$bildDev" -Erwartet 400 -ErwarteterCode 'FileOutsideSiteCollection'

Invoke-Endpoint -Titel '5 Stapel mit drei Dateien, eine davon nicht vorhanden' `
    -Url "$pub/$ep`?file=/sites/publishing/PublishingImages/RF-Test-Bild.png&file=/sites/publishing/Seiten/Eine-Seite.aspx&file=/sites/publishing/Seiten/RF-Gibt-Es-Nicht.aspx"

Invoke-Endpoint -Titel '6 Forward Links der Publishing-Seite (defekter Verweis)' `
    -Url "$pub/$ep`?file=/sites/publishing/Seiten/Eine-Seite.aspx&direction=forward"

Invoke-Endpoint -Titel '7 Ohne file-Parameter' `
    -Url "$pub/$ep" -Erwartet 400 -ErwarteterCode 'MissingFileParameter'

# Ohne erwarteten Code: IIS weist PUT ab, bevor die .ashx-Zuordnung greift - die Antwort ist leer
# und trägt IIS-eigene Kopfzeilen (Allow: GET,HEAD,OPTIONS,TRACE). Der Zweig MethodNotAllowed im
# Handler bleibt als Sicherheitsnetz, ist über HTTP aber nicht zu sehen: HEAD erreicht ihn zwar,
# eine HEAD-Antwort trägt jedoch nie einen Rumpf.
Invoke-Endpoint -Titel '8 PUT wird abgelehnt' `
    -Url "$pub/$ep`?file=/sites/publishing/PublishingImages/RF-Test-Bild.png" `
    -Method 'PUT' -Erwartet 405

# --- POST mit JSON-Rumpf: der Weg, den das Web Part benutzt --------------------------------

Invoke-Endpoint -Titel '9 POST mit einer Datei' `
    -Url "$pub/$ep" -Method 'POST' `
    -Body (New-Rumpf -Dateien @('/sites/publishing/PublishingImages/RF-Test-Bild.png'))

Invoke-Endpoint -Titel '10 POST mit drei Dateien, eine davon nicht vorhanden' `
    -Url "$pub/$ep" -Method 'POST' `
    -Body (New-Rumpf -Dateien @(
        '/sites/publishing/PublishingImages/RF-Test-Bild.png',
        '/sites/publishing/Seiten/Eine-Seite.aspx',
        '/sites/publishing/Seiten/RF-Gibt-Es-Nicht.aspx'))

# Kern des Umbaus: Als Abfragezeichenfolge wären das rund 6000 Zeichen, und die
# IIS-Anfragefilterung antwortete mit einem irreführenden 404. Als Rumpf erreicht die Anfrage
# den Handler, der sie mit seinem eigenen Code ablehnt.
$viele = 1..60 | ForEach-Object { "/sites/publishing/PublishingImages/RF-Test-Bild-$_.png" }
Invoke-Endpoint -Titel '11 POST mit 60 Dateien: Grenze greift, kein 404' `
    -Url "$pub/$ep" -Method 'POST' -Body (New-Rumpf -Dateien $viele) `
    -Erwartet 400 -ErwarteterCode 'TooManyFileParameters'

Invoke-Endpoint -Titel '12 POST ohne Rumpf' `
    -Url "$pub/$ep" -Method 'POST' -Body '' -Erwartet 400 -ErwarteterCode 'EmptyRequestBody'

Invoke-Endpoint -Titel '13 POST mit kaputtem JSON' `
    -Url "$pub/$ep" -Method 'POST' -Body '{"files":[' -Erwartet 400 -ErwarteterCode 'MalformedRequestBody'

Invoke-Endpoint -Titel '14 POST mit leerem files-Feld' `
    -Url "$pub/$ep" -Method 'POST' -Body '{"files":[]}' `
    -Erwartet 400 -ErwarteterCode 'MissingFileParameter'

# --- Vertragsfälle der Parameterprüfung ---------------------------------------------------

Invoke-Endpoint -Titel '15 Leerer Dateiwert' `
    -Url "$pub/$ep" -Method 'POST' -Body '{"files":["  "]}' `
    -Erwartet 400 -ErwarteterCode 'EmptyFileParameter'

Invoke-Endpoint -Titel '16 Weder absolute noch serverrelative URL' `
    -Url "$pub/$ep" -Method 'POST' -Body '{"files":["Bilder/logo.png"]}' `
    -Erwartet 400 -ErwarteterCode 'InvalidFileParameter'

Invoke-Endpoint -Titel '17 Datei außerhalb der Websitesammlung' `
    -Url "$pub/$ep" -Method 'POST' -Body (New-Rumpf -Dateien @('/sites/dev/Freigegebene Dokumente/RF-Test-Bild.png')) `
    -Erwartet 400 -ErwarteterCode 'FileOutsideSiteCollection'

Invoke-Endpoint -Titel '18 Ungültige Richtung' `
    -Url "$pub/$ep" -Method 'POST' `
    -Body (New-Rumpf -Dateien @('/sites/publishing/PublishingImages/RF-Test-Bild.png') -Richtung 'seitwärts') `
    -Erwartet 400 -ErwarteterCode 'InvalidDirectionParameter'

Invoke-Endpoint -Titel '19 Ungültiges pagesOnly' `
    -Url "$pub/$ep`?file=/sites/publishing/PublishingImages/RF-Test-Bild.png&pagesOnly=vielleicht" `
    -Erwartet 400 -ErwarteterCode 'InvalidPagesOnlyParameter'

Invoke-Endpoint -Titel '20 Ungültiges rowlimit' `
    -Url "$pub/$ep`?file=/sites/publishing/PublishingImages/RF-Test-Bild.png&rowlimit=abc" `
    -Erwartet 400 -ErwarteterCode 'InvalidRowLimitParameter'

Write-Host ''
if ($script:FehlerZahl -eq 0) {
    Write-Host 'Testlauf beendet: alle Prüfungen erfüllt.' -ForegroundColor Green
    exit 0
}
else {
    Write-Host ("Testlauf beendet: {0} Prüfung(en) fehlgeschlagen." -f $script:FehlerZahl) -ForegroundColor Red
    exit 1
}
