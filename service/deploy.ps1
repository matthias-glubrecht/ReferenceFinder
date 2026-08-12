<#
.SYNOPSIS
    Stellt dist\ReferenceFinder.wsp in der lokalen SharePoint-Farm bereit oder erneuert es.

.DESCRIPTION
    Farmweite Lösung: Die Assembly geht in den globalen Assemblycache, FindReferences.ashx in den
    ISAPI-Ordner (_vti_bin) jedes Servers. Eine Zuordnung zu Webanwendungen ist nicht nötig.

    Muss in der SharePoint-Verwaltungsshell ausgeführt werden - oder in einer erhöhten PowerShell,
    die Microsoft.SharePoint.PowerShell laden kann - und zwar von einem Farmadministrator.
#>
[CmdletBinding()]
param(
    [string] $WspPath = (Join-Path $PSScriptRoot 'dist\ReferenceFinder.wsp')
)

$ErrorActionPreference = 'Stop'

# Subscription Edition lädt die SharePoint-Cmdlets als Modul; ein zusätzliches Add-PSSnapin
# scheitert dann mit "An item with the same key has already been added".
if (-not (Get-Command Get-SPSolution -ErrorAction SilentlyContinue)) {
    Add-PSSnapin Microsoft.SharePoint.PowerShell
}

if (-not (Test-Path $WspPath)) { throw "WSP nicht gefunden: $WspPath  (zuerst build.ps1 ausführen)" }
$WspPath = (Resolve-Path $WspPath).Path
$name = [IO.Path]::GetFileName($WspPath)

function Wait-ForSolution([string] $solutionName) {
    do {
        Start-Sleep -Seconds 3
        $s = Get-SPSolution -Identity $solutionName -ErrorAction SilentlyContinue
    } while ($s -and $s.JobExists)
}

$existing = Get-SPSolution -Identity $name -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "Vorhandene Lösung gefunden - wird zuerst zurückgezogen und entfernt ..."
    if ($existing.Deployed) {
        Uninstall-SPSolution -Identity $name -Confirm:$false
        Wait-ForSolution $name
    }
    Remove-SPSolution -Identity $name -Confirm:$false
}

Write-Host "Lösung wird hinzugefügt ..."
Add-SPSolution -LiteralPath $WspPath | Out-Null

Write-Host "Wird installiert (Bereitstellung im globalen Assemblycache) ..."
Install-SPSolution -Identity $name -GACDeployment
Wait-ForSolution $name

$final = Get-SPSolution -Identity $name
Write-Host ""
Write-Host ("Lösung '{0}' Deployed = {1}" -f $name, $final.Deployed)
Write-Host "Wird der Handler nicht sofort erkannt, den Anwendungspool der Webanwendung neu starten oder 'iisreset' ausführen."
