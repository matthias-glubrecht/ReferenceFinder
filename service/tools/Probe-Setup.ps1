param([string] $WebUrl)
if (-not $WebUrl) { throw 'Bitte -WebUrl angeben, z. B. https://<host>/sites/<website>' }

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue

$webUrl = $WebUrl
$web = Get-SPWeb $webUrl
$web.AllowUnsafeUpdates = $true

$docs  = $web.Lists | Where-Object { $_.RootFolder.Name -eq 'Freigegebene Dokumente' }
$pages = $web.Lists | Where-Object { $_.RootFolder.Name -eq 'SitePages' }

# --- 1. Testbild hochladen ------------------------------------------------
$pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
$png = [Convert]::FromBase64String($pngBase64)
$imgUrl = $docs.RootFolder.ServerRelativeUrl + '/RF-Test-Bild.png'
$imgFile = $web.Files.Add($imgUrl, $png, $true)
Write-Output "BILD  : $($imgFile.ServerRelativeUrl)"

# --- 2. Wikiseite, die das Bild verwendet und einen defekten Link enthält --
$pageUrl = $pages.RootFolder.ServerRelativeUrl + '/RF-Test-Seite.aspx'
$html = "<p>Testseite für ReferenceFinder.</p>" +
        "<p><img src=""$imgUrl"" alt=""Testbild"" /></p>" +
        "<p><a href=""$imgUrl"">Link auf dasselbe Bild</a></p>" +
        "<p><a href=""/sites/dev/SitePages/RF-Gibt-Es-Nicht.aspx"">Absichtlich defekter Link</a></p>"

$existing = $web.GetFile($pageUrl)
if ($existing.Exists) { $existing.Delete() }

$pageFile = $pages.RootFolder.Files.Add($pageUrl, [System.Text.Encoding]::UTF8.GetBytes(''), $true)
$pageItem = $pageFile.Item
$pageItem['WikiField'] = $html
$pageItem['Title'] = 'RF Testseite'
$pageItem.Update()
Write-Output "SEITE : $($pageFile.ServerRelativeUrl)"

# --- 3. Liste mit Rich-Text-Feld, das dasselbe Bild einbettet --------------
$listTitle = 'RF-Test-Meldungen'
$old = $web.Lists.TryGetList($listTitle)
if ($old) { $old.Delete() }

$listId = $web.Lists.Add($listTitle, 'Testliste für ReferenceFinder', [Microsoft.SharePoint.SPListTemplateType]::GenericList)
$list = $web.Lists[$listId]
$list.Fields.Add('Inhalt', [Microsoft.SharePoint.SPFieldType]::Note, $false)
$fld = $list.Fields['Inhalt']
$fld.RichText = $true
$fld.RichTextMode = [Microsoft.SharePoint.SPRichTextMode]::FullHtml
$fld.Update()
$list.Update()

$li = $list.Items.Add()
$li['Title'] = 'RF Test Meldung'
$li['Inhalt'] = "<p>Meldung mit eingebettetem Bild:</p><p><img src=""$imgUrl"" /></p>"
$li.Update()
Write-Output "LISTE : $($list.RootFolder.ServerRelativeUrl) (Element $($li.ID))"

$web.AllowUnsafeUpdates = $false
$web.Dispose()
Write-Output 'SETUP FERTIG'
