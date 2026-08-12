<#
.SYNOPSIS
    Sucht die letzte FindReferences-Anfrage im ULS und gibt deren Fehlereintraege aus.

.DESCRIPTION
    Ermittelt zuerst die Korrelations-ID der juengsten Anfrage an den Handler und gibt
    anschließend die Zeilen dieser Korrelation aus, die auf einen Fehler hindeuten.

    SharePoint hält die Protokolldatei zum Schreiben offen - sie laesst sich nur mit
    FileShare.ReadWrite lesen, ein einfacher StreamReader scheitert daran.
#>

$dir = 'C:\Program Files\Common Files\Microsoft Shared\Web Server Extensions\16\LOGS'
$logs = Get-ChildItem $dir -Filter '*.log' | Sort-Object LastWriteTime -Descending | Select-Object -First 2

$alle = New-Object System.Collections.Generic.List[string]

foreach ($log in $logs) {
    $fs = New-Object System.IO.FileStream($log.FullName, [System.IO.FileMode]::Open,
        [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    $sr = New-Object System.IO.StreamReader($fs)
    try {
        while (-not $sr.EndOfStream) { $alle.Add($sr.ReadLine()) }
    }
    finally {
        $sr.Dispose()
        $fs.Dispose()
    }
}

# Korrelations-ID der juengsten Handler-Anfrage steht als letztes Feld der Zeile.
$korrelation = $null
foreach ($z in $alle) {
    if ($z -like '*FindReferences.ashx*') {
        $teile = $z -split "`t"
        $letztes = ($teile[$teile.Count - 1]).Trim()
        if ($letztes -match '^[0-9a-f]{8}-') { $korrelation = $letztes }
    }
}

if (-not $korrelation) {
    Write-Output 'KEINE KORRELATIONS-ID GEFUNDEN'
    return
}

Write-Output "Korrelation: $korrelation"

$relevant = @($alle | Where-Object {
    $_ -like "*$korrelation*" -and ($_ -like '*Exception*' -or $_ -like '*ReferenceFinder.FindReferences*')
})

Write-Output ("Fehlerzeilen: {0}" -f $relevant.Count)

if ($relevant.Count -eq 0) { return }

foreach ($z in ($relevant | Select-Object -Last 4)) {
    $i = $z.IndexOf('Exception')
    if ($i -lt 0) { $i = 0 } else { $i = [Math]::Max(0, $i - 120) }
    Write-Output '---'
    Write-Output $z.Substring($i, [Math]::Min(1300, $z.Length - $i))
}
