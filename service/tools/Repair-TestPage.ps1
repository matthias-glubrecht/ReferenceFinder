<#
.SYNOPSIS
    Legt die Wiki-Testseite so an, dass sie auch angezeigt wird.

.DESCRIPTION
    Zwei Fehlversuche vorher, zur Erinnerung:
      1. Leere .aspx anlegen und nur WikiField setzen -> Seite rendert nichts.
      2. Home.aspx als Vorlage kopieren -> Home.aspx ist eine MODERNE Seite; die Huelle braucht
         ClientSideApplicationId und CanvasContent1, sonst kommt der Fehler NoComponentId.

    Richtig ist AddTemplateFile mit SPTemplateFileType.WikiPage: Das erzeugt eine echte
    Wikiseite mitsamt Grundgerüst, deren Inhalt dann in WikiField gehört.
#>
param([string] $WebUrl)
if (-not $WebUrl) { throw 'Bitte -WebUrl angeben, z. B. https://<host>/sites/<website>' }

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue | Out-Null

$web = Get-SPWeb $WebUrl
$web.AllowUnsafeUpdates = $true

try {
    $pages = $web.Lists | Where-Object { $_.RootFolder.Name -eq 'SitePages' }
    $zielUrl = $pages.RootFolder.ServerRelativeUrl + '/RF-Test-Seite.aspx'
    $bildUrl = '/sites/dev/Freigegebene Dokumente/RF-Test-Bild.png'

    $alt = $web.GetFile($zielUrl)
    if ($alt.Exists) {
        $alt.Delete()
        Write-Output 'Kaputte Vorgaengerseite entfernt.'
    }

    # Nach dem Löschen frisch holen, sonst arbeitet man auf einer veralteten Auflistung.
    $pages = $web.Lists[$pages.ID]
    [Microsoft.SharePoint.SPFolder] $ordner = $pages.RootFolder
    [Microsoft.SharePoint.SPFileCollection] $dateien = $ordner.Files

    # Die Methode heisst Add(String, SPTemplateFileType) - ein AddTemplateFile gibt es nicht.
    $neu = $dateien.Add($zielUrl, [Microsoft.SharePoint.SPTemplateFileType]::WikiPage)

    $html = '<p>Testseite für ReferenceFinder.</p>' +
            '<p><img src="' + $bildUrl + '" alt="Testbild" /></p>' +
            '<p><a href="' + $bildUrl + '">Link auf dasselbe Bild</a></p>' +
            '<p><a href="/sites/dev/SitePages/RF-Gibt-Es-Nicht.aspx">Absichtlich defekter Link</a></p>'

    $item = $neu.Item
    $item['WikiField'] = $html
    $item['Title'] = 'RF Testseite'
    $item.Update()

    $neu = $web.GetFile($zielUrl)
    Write-Output ('Angelegt : {0}' -f $neu.ServerRelativeUrl)
    Write-Output ('Größe  : {0:N0} Bytes' -f $neu.Length)
    Write-Output ('CT       : {0}' -f $neu.Item.ContentType.Name)

    $bild = $web.GetFile($bildUrl)
    Write-Output ''
    Write-Output ('BackwardLinks am Bild: {0}' -f $bild.BackwardLinks.Count)
    foreach ($l in $bild.BackwardLinks) {
        Write-Output ('   {0}' -f $l.ServerRelativeUrl)
    }
}
finally {
    $web.AllowUnsafeUpdates = $false
    $web.Dispose()
}
