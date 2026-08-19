<#
.SYNOPSIS
    Legt Testseiten in der Seitenbibliothek einer Veröffentlichungswebsite an.

.DESCRIPTION
    Läuft IN der VM. Erzeugt die Seiten über die Veröffentlichungsinfrastruktur, damit es echte
    Publishing-Seiten der Vorlage 850 werden und nicht bloß leere .aspx-Dateien - solche füllen
    zwar die Verweistabelle, rendern aber nichts.

    Bereits vorhandene Seiten werden übersprungen, der Aufruf ist also wiederholbar.

    Aufruf:  .\New-Testseiten.ps1 -WebUrl https://<host>/sites/<website> -Anzahl 220
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string] $WebUrl,

    [int] $Anzahl = 220,

    [string] $Praefix = 'RF-Last'
)

$ErrorActionPreference = 'Stop'

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue | Out-Null
[void][Reflection.Assembly]::LoadWithPartialName('Microsoft.SharePoint.Publishing')

$web = Get-SPWeb $WebUrl
$web.AllowUnsafeUpdates = $true
try {
    $pubWeb = [Microsoft.SharePoint.Publishing.PublishingWeb]::GetPublishingWeb($web)

    # Ein Layout ohne Pflichtfelder - sonst bliebe jede Seite als Entwurf hängen.
    $layout = $pubWeb.GetAvailablePageLayouts() |
        Where-Object { $_.Name -eq 'BlankWebPartPage.aspx' } | Select-Object -First 1
    if (-not $layout) {
        $layout = $pubWeb.GetAvailablePageLayouts() | Select-Object -First 1
    }
    if (-not $layout) { throw 'Kein Seitenlayout verfügbar. Ist die Veröffentlichungsinfrastruktur aktiviert?' }
    Write-Output ("Seitenlayout : {0}" -f $layout.Name)

    $ordnerUrl = $pubWeb.PagesList.RootFolder.ServerRelativeUrl
    $angelegt = 0
    $vorhanden = 0

    for ($i = 1; $i -le $Anzahl; $i++) {
        $name = '{0}-{1:D3}.aspx' -f $Praefix, $i

        if ($web.GetFile($ordnerUrl + '/' + $name).Exists) {
            $vorhanden++
            continue
        }

        $seite = $pubWeb.AddPublishingPage($name, $layout)
        $seite.Title = '{0} {1:D3}' -f $Praefix, $i
        $seite.Update()

        $datei = $seite.ListItem.File
        if ($datei.CheckOutType -ne [Microsoft.SharePoint.SPFile+SPCheckOutType]::None) {
            $datei.CheckIn('Testdaten')
        }
        # Veröffentlichen und Genehmigen scheitern, wenn die Bibliothek das nicht verlangt.
        try { $datei.Publish('Testdaten') } catch { $null = $_ }
        try { $datei.Approve('Testdaten') } catch { $null = $_ }

        $angelegt++
    }

    Write-Output ("Angelegt     : {0}" -f $angelegt)
    Write-Output ("Schon da     : {0}" -f $vorhanden)

    # ItemCount am zwischengespeicherten Listenobjekt bliebe auf dem Stand von vor der Schleife.
    $frisch = $web.Lists[$pubWeb.PagesList.ID]
    Write-Output ("Bibliothek   : {0} Elemente in {1}" -f $frisch.ItemCount, $ordnerUrl)
}
finally {
    $web.AllowUnsafeUpdates = $false
    $web.Dispose()
}
