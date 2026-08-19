# Einbau in eine Farm

Gilt für SharePoint Server 2019 und Subscription Edition, on premises. Es werden zwei Pakete
aufgespielt: die Farmlösung `ReferenceFinder.wsp` und das clientseitige Paket
`reference-finder.sppkg`. Das WSP ist Pflicht, das `.sppkg` nur, wenn das Web Part auf Seiten
gesetzt werden soll — die Anwendungsseite unter `_layouts` kommt mit dem WSP.

Beide Dateien hängen am Release. Wer sie selbst bauen will, findet die Schritte weiter unten.

## Voraussetzungen

- Ein Konto, das **Farmadministrator** ist und lokal am SharePoint-Server anmelden darf.
- Die SharePoint-Verwaltungsshell oder eine erhöhte Windows PowerShell 5.1, die das Snap-In
  `Microsoft.SharePoint.PowerShell` laden kann. Auf Subscription Edition sind die Cmdlets bereits
  als Modul vorhanden; ein zusätzliches `Add-PSSnapin` scheitert dort.
- Für das Web Part: ein **App-Katalog** in der Webanwendung.

## 1. Farmlösung aufspielen

`ReferenceFinder.wsp` auf den Server kopieren, dann als Farmadministrator:

```powershell
Add-SPSolution -LiteralPath C:\Deploy\ReferenceFinder.wsp
Install-SPSolution -Identity ReferenceFinder.wsp -GACDeployment
```

`Install-SPSolution` reiht nur einen Zeitgeberauftrag ein. Läuft er nicht an:

```powershell
Start-SPAdminJob -Confirm:$false
```

Erfolg prüfen — `Deployed` muss `True` sein und `JobExists` `False`:

```powershell
Get-SPSolution -Identity ReferenceFinder.wsp | Select-Object Deployed, JobExists, LastOperationResult
```

Damit liegen in der Farm:

| Datei | Ziel | Erreichbar unter |
|---|---|---|
| `ReferenceFinder.dll` | globaler Assemblycache | — |
| `FindReferences.ashx` | `{Hive}\ISAPI\ReferenceFinder\` | `/<website>/_vti_bin/ReferenceFinder/FindReferences.ashx` |
| `Default.aspx` samt Bündel und Stylesheet | `{Hive}\TEMPLATE\LAYOUTS\ReferenceFinder\` | `/<website>/_layouts/15/ReferenceFinder/Default.aspx` |
| Feature `ReferenceFinderSiteLink` | `{Hive}\TEMPLATE\FEATURES\` | siehe Schritt 2 |

### Aktualisieren einer bereits vorhandenen Lösung

```powershell
Update-SPSolution -Identity ReferenceFinder.wsp -LiteralPath C:\Deploy\ReferenceFinder.wsp -GACDeployment
```

> **Falle:** `Update-SPSolution` kann einer bestehenden Lösung **keine neuen Features und keine
> neuen Dateien** hinzufügen. Es meldet Erfolg, und die Datei fehlt trotzdem. Wenn sich der
> Umfang des Pakets geändert hat, den vollen Weg gehen: `Uninstall-SPSolution`,
> `Remove-SPSolution`, dann `Add-SPSolution` und `Install-SPSolution`.

## 2. Verweis in den Websiteeinstellungen aktivieren

Die Anwendungsseite ist nach Schritt 1 überall erreichbar, aber noch nirgends verlinkt. Das
Feature hat den Geltungsbereich **Webanwendung**, es genügt also ein Aufruf je Webanwendung:

```powershell
Enable-SPFeature -Identity 26050847-6E06-451E-BFBC-423B28DA9353 -Url https://<host>
```

Danach steht in jeder Website unter **Websiteeinstellungen → Websiteverwaltung** der Eintrag
**„Verweise und Referenzen"**. Er erscheint nur bei Benutzern, die mindestens irgendwo löschen
dürfen; reine Leser sehen ihn nicht.

Rückgängig: `Disable-SPFeature` mit derselben Kennung.

## 3. Web Part bereitstellen (nur wenn gewünscht)

Mit PnP, auf dem SharePoint-Server unter Windows PowerShell 5.1:

```powershell
Import-Module SharePointPnPPowerShell2019 -DisableNameChecking
Connect-PnPOnline -Url https://<host>/sites/<appkatalog> -Credentials (Get-Credential)
Add-PnPApp -Path <pfad>\reference-finder.sppkg -Publish -Overwrite -ErrorAction Stop
```

`-Overwrite` ist beim Update einer bereits vorhandenen App nötig, `-Publish` entspricht dem
Knopf **Bereitstellen** im Vertrauensdialog.

> **`-SkipFeatureDeployment` bitte nicht setzen.** Der Schalter stellt die App in der **ganzen
> Webanwendung** bereit. Dieses Web Part soll nicht überall sichtbar sein, sondern gezielt je
> Website hinzugefügt werden.

Danach auf jeder Zielwebsite:

1. **Websiteinhalte → Eine App hinzufügen → „Inhalte und Verweise"**.
2. Das Web Part auf eine Seite setzen.

Der Upload über den Browser funktioniert natürlich weiterhin: Paket nach
`https://<host>/sites/<appkatalog>` → Bibliothek **„Apps für SharePoint"** ziehen und im
Vertrauensdialog auf **Bereitstellen** klicken.

> Was **nicht** funktioniert: `Import-SPAppPackage` lehnt clientseitige Lösungen mit „Client Side
> Solutions cannot be used in this location" ab, und ein roher Upload über das Objektmodell legt
> die Datei zwar ab, löst die Verarbeitung aber nicht aus — `ClientSideAssets` bleibt dann leer
> und das Web Part lädt nicht.

## 4. Prüfen, ob alles läuft

```powershell
# Endpunkt antwortet und liefert JSON
Invoke-WebRequest -Uri "https://<host>/<website>/_vti_bin/ReferenceFinder/FindReferences.ashx?file=/<website>/<bibliothek>/<datei>" -UseDefaultCredentials
```

Erwartete Antworten des Endpunkts:

| Aufruf | Ergebnis |
|---|---|
| gültige Datei | `200` mit einem Block je Datei |
| `POST` mit JSON-Rumpf `{"files":[…]}` | `200` mit einem Block je Datei |
| Datei aus einer **anderen** Websitesammlung | `400` mit Code `FileOutsideSiteCollection` |
| ohne `file` | `400` mit Code `MissingFileParameter` |
| mehr als 50 Dateien | `400` mit Code `TooManyFileParameters` |
| `PUT` oder ein anderes Verfahren | `405` mit Code `MethodNotAllowed` |
| anonym | `403` mit Code `AnonymousDenied` |

Den vollständigen Satz Vertragsprüfungen fährt `service\tools\Test-Endpoint.ps1` — **vom Host
aus**, nicht per `Invoke-Command` in der virtuellen Maschine (Doppelsprung).

Im Browser: die Anwendungsseite öffnen, im Baum eine Bibliothek wählen, Dateien markieren,
**Verweise prüfen** klicken. Die Spalte „Verweise" füllt sich; ein Klick auf die Zahl öffnet die
Liste der verweisenden Seiten.

## Selbst bauen

Erforderlich: Visual Studio Build Tools (MSBuild), Node **8.17.0** und
[fnm](https://github.com/Schniz/fnm).

Die Assembly wird signiert; der Schlüssel `service\ReferenceFinder.snk` liegt **im Repository**
und muss dort bleiben. Er ist kein Geheimnis, sondern Teil der Assembly-Identität: Sein
öffentliches Token steht in der `@ WebHandler`-Direktive der `FindReferences.ashx` und adressiert
die Assembly im globalen Assemblycache.

> **Niemals einen neuen Schlüssel erzeugen.** Das ergäbe ein anderes `PublicKeyToken`, damit eine
> andere Assembly-Identität — und jede bereits ausgelieferte `.ashx` zeigte ins Leere. Ein
> kompatibles Update wäre dann nicht mehr möglich.

```powershell
# Web Part und Bündel für die Anwendungsseite
cd webpart
fnm exec --using=8.17.0 -- npm.cmd install        # nur beim ersten Mal
fnm exec --using=8.17.0 -- gulp.cmd clean
fnm exec --using=8.17.0 -- gulp.cmd bundle --ship
fnm exec --using=8.17.0 -- gulp.cmd package-solution --ship
.\pagehost\build.ps1

# Farmlösung
cd ..\service
.\build.ps1
```

Ergebnisse: `webpart\sharepoint\solution\reference-finder.sppkg` und
`service\dist\ReferenceFinder.wsp`.

> `gulp clean` vor einem Release nicht auslassen. `temp\deploy` sammelt die Bündel aller
> bisherigen Bauläufe, und `package-solution` packt den ganzen Ordner ins `.sppkg`.

## Entfernen

```powershell
Disable-SPFeature -Identity 26050847-6E06-451E-BFBC-423B28DA9353 -Url https://<host>
Uninstall-SPSolution -Identity ReferenceFinder.wsp -Confirm:$false
# warten, bis JobExists auf False steht
Remove-SPSolution -Identity ReferenceFinder.wsp -Confirm:$false
```

Das Web Part wird je Website unter „Websiteinhalte" entfernt, danach das Paket im App-Katalog
löschen.
