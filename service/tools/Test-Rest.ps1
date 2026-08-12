<#
.SYNOPSIS
    Prüft, welcher REST-Aufruf des Web Parts HTTP 406 liefert.

.DESCRIPTION
    Läuft auf dem HOST. Vergleicht dieselben Aufrufe mit verschiedenen Accept-Headern,
    um einzugrenzen, ob odata=nometadata die Ursache ist.

    Aufruf:  .\Test-Rest.ps1 -Web https://<host>/sites/<website> -Cred $cred
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)] [System.Management.Automation.PSCredential] $Cred,
    [Parameter(Mandatory = $true)] [string] $Web
)

$accepts = @(
    'application/json;odata=nometadata',
    'application/json;odata=minimalmetadata',
    'application/json;odata=verbose',
    'application/json'
)

$aufrufe = [ordered]@{
    'webs'   = "$Web/_api/web/webs?`$select=Id,Title,ServerRelativeUrl,Url&`$orderby=Title"
    'lists'  = "$Web/_api/web/lists?`$select=Id,Title,RootFolder/ServerRelativeUrl&`$expand=RootFolder&`$filter=" +
               [uri]::EscapeDataString('BaseType eq 1 and Hidden eq false') + "&`$orderby=Title"
    'folder' = "$Web/_api/web/getfolderbyserverrelativeurl('" +
               [uri]::EscapeDataString('/sites/publishing/PublishingImages') +
               "')/files?`$select=Name,ServerRelativeUrl&`$top=5"
}

foreach ($name in $aufrufe.Keys) {
    Write-Host ''
    Write-Host "### $name" -ForegroundColor Cyan
    foreach ($accept in $accepts) {
        try {
            $r = Invoke-WebRequest -Uri $aufrufe[$name] -Credential $Cred -UseBasicParsing `
                -SkipCertificateCheck -SkipHttpErrorCheck -TimeoutSec 40 `
                -Headers @{ 'Accept' = $accept }

            $kurz = if ($r.Content.Length -gt 60) { $r.Content.Substring(0, 60) } else { $r.Content }
            Write-Host ("  {0,-42} -> {1}  {2}" -f $accept, $r.StatusCode, ($kurz -replace '\s+', ' '))
        }
        catch {
            Write-Host ("  {0,-42} -> FEHLER {1}" -f $accept, $_.Exception.Message)
        }
    }
}
