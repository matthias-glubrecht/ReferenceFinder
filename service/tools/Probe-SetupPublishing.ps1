param([string] $WebUrl)
if (-not $WebUrl) { throw 'Bitte -WebUrl angeben, z. B. https://<host>/sites/<website>' }

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue | Out-Null

$web = Get-SPWeb $WebUrl
$web.AllowUnsafeUpdates = $true

# --- Bild in die Publishing-Bildbibliothek legen ---------------------------
$imgLib = $web.Lists | Where-Object { $_.RootFolder.Name -eq 'PublishingImages' }
$png = [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
$imgUrl = $imgLib.RootFolder.ServerRelativeUrl + '/RF-Test-Bild.png'

$existing = $web.GetFile($imgUrl)
if ($existing.Exists) { $existing.Delete() }

$imgFile = $imgLib.RootFolder.Files.Add($imgUrl, $png, $true)
if ($imgFile.CheckOutType -ne [Microsoft.SharePoint.SPFile+SPCheckOutType]::None) {
    $imgFile.CheckIn('RF Test')
}
try { $imgFile.Publish('RF Test') } catch { }
try { $imgFile.Approve('RF Test') } catch { }
Write-Output ("BILD  : {0} (Level={1})" -f $imgFile.ServerRelativeUrl, $imgFile.Level)

# --- Publishing-Seite auf das Bild verweisen lassen ------------------------
$pagesLib = $web.Lists | Where-Object { [int]$_.BaseTemplate -eq 850 }
$pageItem = $pagesLib.Items | Where-Object { $_.Name -eq 'Eine-Seite.aspx' } | Select-Object -First 1
$pageFile = $pageItem.File

if ($pageFile.CheckOutType -eq [Microsoft.SharePoint.SPFile+SPCheckOutType]::None) {
    $pageFile.CheckOut()
}

$html = '<p>Testinhalt für ReferenceFinder.</p>' +
        '<p><img src="' + $imgUrl + '" alt="Testbild" /></p>' +
        '<p><a href="' + $imgUrl + '">Link auf dasselbe Bild</a></p>' +
        '<p><a href="/sites/publishing/Seiten/RF-Gibt-Es-Nicht.aspx">Absichtlich defekter Link</a></p>'

$pageItem['PublishingPageContent'] = $html
$pageItem.Update()

$pageFile.CheckIn('RF Test')
try { $pageFile.Publish('RF Test') } catch { }
try { $pageFile.Approve('RF Test') } catch { }
Write-Output ("SEITE : {0} (Level={1})" -f $pageFile.ServerRelativeUrl, $pageFile.Level)

$web.AllowUnsafeUpdates = $false
$web.Dispose()
Write-Output 'SETUP FERTIG'
