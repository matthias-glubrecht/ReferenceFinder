<#
.SYNOPSIS
    Prüft den Sicherheitsfilter: derselbe Aufruf mit zwei Konten.

.DESCRIPTION
    Läuft auf dem HOST. Erwartet wird:
      - Konto MIT Leserecht auf der verweisenden Seite  -> 1 Zeile, trimmedCount 0
      - Konto OHNE Leserecht auf der verweisenden Seite -> 0 Zeilen, trimmedCount 1

    Aufruf:  .\Test-Trimming.ps1 -Web https://<host>/sites/<website> -Cred $cred -CredOhneZugriff $cred2
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)] [string] $Web,
    [Parameter(Mandatory = $true)] [System.Management.Automation.PSCredential] $Cred,
    [Parameter(Mandatory = $true)] [System.Management.Automation.PSCredential] $CredOhneZugriff,
    [string] $Datei = 'PublishingImages/RF-Test-Bild.png'
)

$Web = $Web.TrimEnd('/')
$pfad = ([uri]$Web).AbsolutePath.TrimEnd('/') + '/' + $Datei.TrimStart('/')
$url = "$Web/_vti_bin/ReferenceFinder/FindReferences.ashx?file=" + [uri]::EscapeDataString($pfad)

$faelle = @(
    @{ Name = 'Konto MIT Leserecht auf der Seite';  Cred = $Cred;            Zeilen = 1; Trimmed = 0 },
    @{ Name = 'Konto OHNE Leserecht auf der Seite'; Cred = $CredOhneZugriff; Zeilen = 0; Trimmed = 1 }
)

foreach ($f in $faelle) {
    Write-Host ''
    Write-Host "### $($f.Name)" -ForegroundColor Cyan

    $r = Invoke-WebRequest -Uri $url -Credential $f.Cred -UseBasicParsing `
        -SkipCertificateCheck -SkipHttpErrorCheck -TimeoutSec 60

    Write-Host ("  HTTP {0}" -f $r.StatusCode)
    if ($r.StatusCode -ne 200) {
        Write-Host ("  {0}" -f $r.Content) -ForegroundColor Yellow
        continue
    }

    $block = ($r.Content | ConvertFrom-Json).value[0]
    if ($block.error) {
        Write-Host ("  Zielfehler: {0}" -f $block.error.message) -ForegroundColor Yellow
        continue
    }

    $b = $block.backward
    $okZeilen  = if ($b.value.Count -eq $f.Zeilen)   { 'OK  ' } else { 'FEHL' }
    $okTrimmed = if ($b.trimmedCount -eq $f.Trimmed) { 'OK  ' } else { 'FEHL' }

    Write-Host ("  [{0}] Zeilen       = {1} (erwartet {2})" -f $okZeilen, $b.value.Count, $f.Zeilen)
    Write-Host ("  [{0}] trimmedCount = {1} (erwartet {2})" -f $okTrimmed, $b.trimmedCount, $f.Trimmed)
    Write-Host ("       totalLinkCount = {0} (Rohverweise)" -f $b.totalLinkCount)

    foreach ($row in $b.value) {
        Write-Host ("       [{0}] {1} (x{2})" -f $row.Kind, $row.Title, $row.OccurrenceCount)
    }
}
