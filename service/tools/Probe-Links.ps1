param([string] $WebUrl)
if (-not $WebUrl) { throw 'Bitte -WebUrl angeben, z. B. https://<host>/sites/<website>' }

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue

function Show-Links {
    param($File, $Direction)

    $links = if ($Direction -eq 'back') { $File.BackwardLinks } else { $File.ForwardLinks }
    Write-Output ("--- {0} [{1}] : {2} Verweis(e)" -f $File.ServerRelativeUrl, $Direction, $links.Count)
    foreach ($l in $links) {
        Write-Output ("    Srv=[{0}] Param=[{1}] Broken={2} Internal={3} ToFolder={4} WebId={5}" -f `
            $l.ServerRelativeUrl, $l.UrlParameter, $l.IsBroken, $l.IsInternal, $l.IsToFolder, $l.WebId)
    }
}

$web = Get-SPWeb $WebUrl
$basis = $web.ServerRelativeUrl.TrimEnd('/')

# Kernfrage 1 und 2: Wird das Bild von Wikiseite UND Listenelement referenziert?
Show-Links -File $web.GetFile("$basis/Freigegebene Dokumente/RF-Test-Bild.png") -Direction 'back'

# Kernfrage 5: Wird der absichtlich defekte Link als IsBroken gemeldet?
Show-Links -File $web.GetFile("$basis/SitePages/RF-Test-Seite.aspx") -Direction 'fwd'

# Gegenprobe: hat das Listenelement selbst ausgehende Verweise?
$list = $web.Lists.TryGetList('RF-Test-Meldungen')
if ($list -and $list.Items.Count -gt 0) {
    $item = $list.Items[0]
    Write-Output ("--- Listenelement {0} [fwd] : {1} Verweis(e)" -f $item.Url, $item.ForwardLinks.Count)
    foreach ($l in $item.ForwardLinks) {
        Write-Output ("    Srv=[{0}] Broken={1} Internal={2}" -f $l.ServerRelativeUrl, $l.IsBroken, $l.IsInternal)
    }
}

$web.Dispose()
