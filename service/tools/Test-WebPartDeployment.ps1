<#
.SYNOPSIS
    Prüft ohne Browser, ob das Web Part installiert und auslieferbar ist.

.DESCRIPTION
    Wird per Invoke-Command in der VM ausgefuehrt. Beantwortet:
      - Ist die App auf den Zielwebsites installiert und in welchem Status?
      - Liegen die clientseitigen Ressourcen im App-Katalog?
      - Steht das Web Part auf einer Seite?

    Aufruf über Invoke-Command -FilePath ... -ArgumentList <Websites>, <AppKatalog>
#>
param(
    [string[]] $Websites,
    [string] $AppKatalog
)

if (-not $Websites -or -not $AppKatalog) {
    throw 'Bitte -Websites und -AppKatalog angeben, z. B. https://<host>/sites/<website> und https://<host>/sites/appcatalog'
}

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue | Out-Null

Write-Output '=== App-Installationen ==='
foreach ($url in $Websites) {
    $web = Get-SPWeb $url
    $apps = @(Get-SPAppInstance -Web $web | Where-Object { $_.Title -like '*Verweise*' -or $_.Title -like '*reference*' })
    if ($apps.Count -eq 0) {
        Write-Output ("  {0} -> KEINE passende App gefunden" -f $url)
    }
    foreach ($a in $apps) {
        Write-Output ("  {0} -> '{1}' Status={2} Version={3}" -f $url, $a.Title, $a.Status, $a.App.VersionString)
    }
    $web.Dispose()
}

Write-Output ''
Write-Output '=== Clientseitige Ressourcen im App-Katalog ==='
$kat = Get-SPWeb $AppKatalog
$csa = $kat.Lists | Where-Object { $_.RootFolder.Name -eq 'ClientSideAssets' }
if ($csa) {
    $eigene = @($csa.Items | Where-Object { $_.Url -like '*reference-finder*' })
    Write-Output ("  Dateien gesamt: {0} | davon reference-finder: {1}" -f $csa.ItemCount, $eigene.Count)
    $eigene | Select-Object -First 8 | ForEach-Object { Write-Output ("    {0}" -f $_.Url) }
}
else {
    Write-Output '  KEINE ClientSideAssets-Bibliothek'
}
$kat.Dispose()

Write-Output ''
Write-Output '=== Seiten mit dem Web Part ==='
foreach ($url in $websites) {
    $web = Get-SPWeb $url
    foreach ($liste in $web.Lists) {
        if ($liste.BaseType -ne 'DocumentLibrary') { continue }
        foreach ($item in $liste.Items) {
            $datei = $item.File
            if (-not $datei -or $datei.Name -notlike '*.aspx') { continue }
            try {
                $mgr = $datei.GetLimitedWebPartManager([System.Web.UI.WebControls.WebParts.PersonalizationScope]::Shared)
                foreach ($wp in $mgr.WebParts) {
                    if ($wp.Title -like '*Verweise*' -or $wp.GetType().Name -like '*ClientSide*') {
                        Write-Output ("  {0} -> '{1}' ({2})" -f $datei.ServerRelativeUrl, $wp.Title, $wp.GetType().Name)
                    }
                }
                $mgr.Dispose()
            }
            catch { }
        }
    }
    $web.Dispose()
}
