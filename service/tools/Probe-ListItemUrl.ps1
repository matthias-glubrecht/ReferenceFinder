param([string] $WebUrl)
if (-not $WebUrl) { throw 'Bitte -WebUrl angeben, z. B. https://<host>/sites/<website>' }

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue | Out-Null

$web = Get-SPWeb $WebUrl
$url = $web.ServerRelativeUrl.TrimEnd('/') + '/Lists/RFTestMeldungen/1_.000'

Write-Output '=== Laesst sich ein Listenelement-Pseudodokument als SPFile aufloesen? ==='
try {
    $f = $web.GetFile($url)
    Write-Output ("GetFile      : Exists={0}" -f $f.Exists)
    if ($f.Exists) {
        Write-Output ("  Name       : {0}" -f $f.Name)
        Write-Output ("  Title      : {0}" -f $f.Title)
        Write-Output ("  InDocLib   : {0}" -f $f.InDocumentLibrary)
        Write-Output ("  Level      : {0}" -f $f.Level)
        try {
            $it = $f.Item
            Write-Output ("  Item       : ID={0} Title='{1}' Liste='{2}'" -f $it.ID, $it['Title'], $it.ParentList.Title)
            Write-Output ("  ItemUrl    : {0}" -f $it.Url)
            Write-Output ("  DispForm   : {0}" -f $it.ParentList.DefaultDisplayFormUrl)
        } catch {
            Write-Output ("  Item       : FEHLER {0}" -f $_.Exception.GetType().Name)
        }
    }
} catch {
    Write-Output ("GetFile      : AUSNAHME {0} - {1}" -f $_.Exception.GetType().Name, $_.Exception.Message)
}

Write-Output ''
Write-Output '=== Gegenprobe: ListItemAllFields über die Liste ==='
$list = $web.Lists.TryGetList('RF-Test-Meldungen')
$item = $list.Items[0]
Write-Output ("Item.Url     : {0}" -f $item.Url)
Write-Output ("Item.File    : {0}" -f $(if ($item.File) { $item.File.ServerRelativeUrl } else { '<null>' }))
Write-Output ("FSObjType    : {0}" -f $item.FileSystemObjectType)

$web.Dispose()
