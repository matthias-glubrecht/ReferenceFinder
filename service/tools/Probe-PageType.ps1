param([string] $WebUrl)
if (-not $WebUrl) { throw 'Bitte -WebUrl angeben, z. B. https://<host>/sites/<website>' }

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue | Out-Null

$web = Get-SPWeb $WebUrl
$pages = $web.Lists | Where-Object { $_.RootFolder.Name -eq 'SitePages' }

foreach ($item in $pages.Items) {
    Write-Output ('=== {0}' -f $item.Url)
    Write-Output ('    ContentType   : {0}' -f $item.ContentType.Name)
    foreach ($feld in @('ClientSideApplicationId', 'PageLayoutType', 'WikiField', 'CanvasContent1')) {
        $wert = $null
        try { $wert = $item[$feld] } catch { $wert = '<Feld fehlt>' }
        if ($null -eq $wert) { $wert = '<leer>' }
        $text = [string]$wert
        if ($text.Length -gt 90) { $text = $text.Substring(0, 90) + ' …' }
        Write-Output ('    {0,-24}: {1}' -f $feld, $text)
    }
}

Write-Output ''
Write-Output '=== Wiki-Vorlage im Katalog vorhanden? ==='
$root = $web.Site.RootWeb
foreach ($p in @('/_catalogs/masterpage/wkpstd.aspx')) {
    $f = $root.GetFile($root.ServerRelativeUrl.TrimEnd('/') + $p)
    Write-Output ('    {0} -> Exists={1}' -f $p, $f.Exists)
}
$root.Dispose()
$web.Dispose()
