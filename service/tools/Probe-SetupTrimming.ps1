param(
    [string] $WebUrl,
    [string] $Konto,
    [string] $GruppenName
)
if (-not $WebUrl -or -not $Konto -or -not $GruppenName) {
    throw 'Bitte -WebUrl, -Konto (z. B. DOMAENE\benutzer) und -GruppenName angeben.'
}

Add-PSSnapin Microsoft.SharePoint.PowerShell -ErrorAction SilentlyContinue | Out-Null

$web = Get-SPWeb $WebUrl
$web.AllowUnsafeUpdates = $true

$pages = $web.Lists | Where-Object { [int]$_.BaseTemplate -eq 850 }
$item = $pages.Items | Where-Object { $_.Name -eq 'Eine-Seite.aspx' } | Select-Object -First 1

# Eigene Berechtigungen für die Seite, damit der Entzug nur sie betrifft.
if (-not $item.HasUniqueRoleAssignments) {
    $item.BreakRoleInheritance($true)
    $item = $pages.GetItemById($item.ID)
}

$gruppe = $web.SiteGroups | Where-Object { $_.Name -eq $GruppenName }
if ($gruppe) {
    $vorhanden = $item.RoleAssignments | Where-Object { $_.Member.Name -eq $gruppe.Name }
    if ($vorhanden) {
        $item.RoleAssignments.Remove($gruppe)
        Write-Output "ENTZOGEN: Gruppe '$($gruppe.Name)' hat kein Recht mehr auf Eine-Seite.aspx"
    }
    else {
        Write-Output "Gruppe '$($gruppe.Name)' hatte ohnehin kein direktes Recht auf der Seite"
    }
}
else {
    Write-Output "WARNUNG: Gruppe '$GruppenName' nicht gefunden"
}

$item = $pages.GetItemById($item.ID)
Write-Output ''
Write-Output "Berechtigungen auf Eine-Seite.aspx (eigene: $($item.HasUniqueRoleAssignments)):"
foreach ($ra in $item.RoleAssignments) {
    $rollen = ($ra.RoleDefinitionBindings | ForEach-Object { $_.Name }) -join ', '
    Write-Output ("   {0} -> {1}" -f $ra.Member.Name, $rollen)
}

# Gegenprobe: Darf das Konto das Bild noch lesen, die Seite aber nicht?
$benutzer = $web.EnsureUser($Konto)
$bild = $web.GetFile($web.ServerRelativeUrl.TrimEnd('/') + '/PublishingImages/RF-Test-Bild.png')

Write-Output ''
Write-Output ("{0} darf Bild lesen : {1}" -f $Konto, $bild.Item.DoesUserHavePermissions($benutzer, [Microsoft.SharePoint.SPBasePermissions]::ViewListItems))
Write-Output ("{0} darf Seite lesen: {1}" -f $Konto, $item.DoesUserHavePermissions($benutzer, [Microsoft.SharePoint.SPBasePermissions]::ViewListItems))

$web.AllowUnsafeUpdates = $false
$web.Dispose()
