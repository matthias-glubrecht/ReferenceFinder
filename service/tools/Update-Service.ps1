<#
.SYNOPSIS
    Überträgt das gebaute WSP auf die VM und aktualisiert die Farmloesung.

.DESCRIPTION
    Läuft auf dem HOST. Öffnet die PowerShell-Direct-Sitzung selbst und schließt sie
    wieder, damit kein Zustand an einer Terminalsitzung haengt.

    Aufruf:  .\Update-Service.ps1 -VMName '<Name der VM>' -Cred $cred
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [System.Management.Automation.PSCredential] $Cred,

    [Parameter(Mandatory = $true)]
    [string] $VMName,

    [string] $Wsp = (Join-Path $PSScriptRoot '..\dist\ReferenceFinder.wsp'),
    [string] $ZielOrdner = 'C:\Deploy\ReferenceFinder'
)

$ErrorActionPreference = 'Stop'
$Wsp = (Resolve-Path $Wsp).Path

$sitzung = New-PSSession -VMName $VMName -Credential $Cred
try {
    Invoke-Command -Session $sitzung -ScriptBlock {
        param($ordner)
        New-Item -ItemType Directory -Force -Path $ordner | Out-Null
    } -ArgumentList $ZielOrdner

    $ziel = Join-Path $ZielOrdner 'ReferenceFinder.wsp'
    Copy-Item -ToSession $sitzung -Path $Wsp -Destination $ziel -Force
    Write-Host "WSP übertragen: $ziel"

    $ergebnis = Invoke-Command -Session $sitzung -ScriptBlock {
        param($pfad)
        Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue | Out-Null

        Update-SPSolution -Identity 'referencefinder.wsp' -LiteralPath $pfad -GACDeployment -Confirm:$false

        # Meldet "administration service is running ..." als Fehler, obwohl es nur ein Hinweis ist.
        Start-SPAdminJob -Confirm:$false -ErrorAction SilentlyContinue

        $sol = Get-SPSolution -Identity 'referencefinder.wsp'
        $dll = Get-ChildItem 'C:\Windows\Microsoft.NET\assembly\GAC_MSIL\ReferenceFinder' `
            -Recurse -Filter '*.dll' -ErrorAction SilentlyContinue | Select-Object -First 1

        [PSCustomObject]@{
            Ergebnis  = $sol.LastOperationResult
            Deployed  = $sol.Deployed
            JobOffen  = $sol.JobExists
            DllZeit   = if ($dll) { $dll.LastWriteTime.ToString('HH:mm:ss') } else { '<keine>' }
        }
    } -ArgumentList $ziel

    Write-Host ("Ergebnis : {0}" -f $ergebnis.Ergebnis)
    Write-Host ("Deployed : {0}" -f $ergebnis.Deployed)
    Write-Host ("Job offen: {0}" -f $ergebnis.JobOffen)
    Write-Host ("GAC-DLL  : {0}" -f $ergebnis.DllZeit)
}
finally {
    Remove-PSSession $sitzung
}
