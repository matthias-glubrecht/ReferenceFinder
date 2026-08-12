param(
    [string] $WebUrl,
    [string] $Konto
)
if (-not $WebUrl -or -not $Konto) {
    throw 'Bitte -WebUrl und -Konto (z. B. DOMAENE\benutzer) angeben.'
}

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue | Out-Null

# Bildet nach, was der Handler tut - aber mit dem Token des angegebenen Kontos.
$web = Get-SPWeb $WebUrl
$benutzer = $web.EnsureUser($Konto)
$token = $benutzer.UserToken
$basis = $web.ServerRelativeUrl.TrimEnd('/')
$web.Dispose()

$site = New-Object Microsoft.SharePoint.SPSite($WebUrl, $token)
$w = $site.OpenWeb()

$bild = $w.GetFile("$basis/PublishingImages/RF-Test-Bild.png")
Write-Output ("Bild lesbar: {0}" -f $bild.Exists)
Write-Output ("BackwardLinks: {0}" -f $bild.BackwardLinks.Count)

foreach ($l in $bild.BackwardLinks) {
    Write-Output ''
    Write-Output ("--- Verweis: {0}" -f $l.ServerRelativeUrl)

    # Schritt 1: Web über WebId öffnen
    try {
        $lw = $site.OpenWeb($l.WebId)
        Write-Output ("    OpenWeb   : OK ({0})" -f $lw.Url)
    }
    catch {
        Write-Output ("    OpenWeb   : {0} :: {1}" -f $_.Exception.GetType().FullName, $_.Exception.Message)
        continue
    }

    # Schritt 2: Datei holen
    try {
        $f = $lw.GetFile($l.ServerRelativeUrl)
        Write-Output ("    GetFile   : OK")
    }
    catch {
        Write-Output ("    GetFile   : {0} :: {1}" -f $_.Exception.GetType().FullName, $_.Exception.Message)
        continue
    }

    # Schritt 3: Exists abfragen - hier wird die Verweigerung erwartet
    try {
        Write-Output ("    Exists    : {0}" -f $f.Exists)
    }
    catch {
        Write-Output ("    Exists    : {0} :: {1}" -f $_.Exception.GetType().FullName, $_.Exception.Message)
        continue
    }

    # Schritt 4: Item abfragen
    try {
        $it = $f.Item
        Write-Output ("    Item      : ID={0}" -f $it.ID)
    }
    catch {
        Write-Output ("    Item      : {0} :: {1}" -f $_.Exception.GetType().FullName, $_.Exception.Message)
    }
}

$w.Dispose()
$site.Dispose()
