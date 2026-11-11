# Inhalte und Verweise — SPFx-Web-Part

Web Part für SharePoint 2019 und Subscription Edition (on premises), mit dem Redakteure Dateien
durchsuchen, deren Verweise prüfen und sie anschließend sicher löschen können. Es ist die
Oberfläche zum ReferenceFinder-Dienst im Ordner [`..\service`](../service).

## Voraussetzungen

| Werkzeug | Version | Anmerkung |
|---|---|---|
| Node.js | **8.17.0** | Zwingend. Neuere Versionen brechen `node-sass`. |
| SPFx | 1.4.x | Ergibt sich aus der Generatorvorlage `onprem19`. |
| TypeScript | 2.4.2 | Kommt mit SPFx 1.4.1. Kein `?.`, kein `??`. |
| React | 15.6.2 | Mit Office UI Fabric React 5.21. |

Node wird über [fnm](https://github.com/Schniz/fnm) festgelegt. **Jeder** Befehl muss über
`fnm exec` laufen, damit auch untergeordnete Prozesse Node 8 verwenden — sonst übersetzt
`node-sass` gegen die falsche Node-Version:

```powershell
fnm exec --using=8.17.0 -- npm.cmd install
```

Unter Windows ist die Endung `.cmd` zwingend: `fnm exec` startet den Prozess ohne Shell und
findet `npm` beziehungsweise `gulp` sonst nicht.

## Bauen

```powershell
fnm exec --using=8.17.0 -- npm.cmd install
fnm exec --using=8.17.0 -- gulp.cmd build
fnm exec --using=8.17.0 -- gulp.cmd bundle --ship
fnm exec --using=8.17.0 -- gulp.cmd package-solution --ship
```

Das Ergebnis liegt in `sharepoint\solution\reference-finder.sppkg`.

Zur Gegenprobe: Der Build meldet am Ende `Node version: v8.17.0` und
`Build tools version: 3.2.7`. Steht dort eine andere Node-Version, lief der Befehl nicht unter
Node 8.

## SBOM-Evidenz beim Release

Für die Erfassung der Bundle-Evidenz den Pfad zu den gemeinsamen SBOM-Werkzeugen setzen und
den Release sauber mit `--sbom` bauen:

```powershell
$env:SPFX_SBOM_TOOLS = '<Pfad zum Ordner SpfxSbomTools>'
fnm exec --using=8.17.0 -- gulp.cmd clean
fnm exec --using=8.17.0 -- gulp.cmd bundle --ship --sbom
fnm exec --using=8.17.0 -- gulp.cmd package-solution --ship
```

Der Hook ist nur mit `--sbom` aktiv und benötigt `--ship`. Die Erzeugung und Prüfung der SBOM
aus Paket und Evidenz sind in der README der gemeinsamen Werkzeuge beschrieben.

## Bereitstellen

1. `reference-finder.sppkg` mit `Add-PnPApp -Publish -Overwrite` in den App-Katalog bringen —
   **ohne** `-SkipFeatureDeployment`, sonst wird das Web Part farmweit sichtbar.
2. Die App auf der Zielwebsite unter „Websiteinhalte" hinzufügen.
3. Das Web Part auf eine Seite setzen. Es erscheint in der Gruppe „Other" unter dem Namen
   **Inhalte und Verweise**.

Der ReferenceFinder-Dienst muss in der Farm bereitgestellt sein, sonst meldet das Web Part beim
Prüfen der Verweise einen Fehler 404.

## Einstellungen

| Einstellung | Vorgabe | Bedeutung |
|---|---|---|
| Dateien pro Ordner | 200 | Obergrenze für die Anzeige je Ordner. |
| Ausgeblendete Bibliotheken anzeigen | aus | Bezieht auch versteckte Bibliotheken in den Baum ein. |

## Aufbau

```
src\webparts\referenceFinder\
  ReferenceFinderWebPart.ts      Einstiegspunkt und Eigenschaftenbereich
  components\
    ReferenceFinder.tsx          Zustand und Zusammenspiel der Teile
    NavigationTree.tsx           Baum aus Websites, Bibliotheken und Ordnern
    Splitter.tsx                 ziehbare Breite des Baums, gemerkt im lokalen Speicher
    LeerHinweis.tsx              ruhige Fläche, wenn nichts ausgewählt oder nichts vorhanden ist
    ReferencePanel.tsx           Verweise zu einer Datei
    DeleteDialog.tsx             Warnung und Bestätigung vor dem Löschen
    BrokenLinksView.tsx          Bericht über defekte Verweise
  services\
    SharePointService.ts         Durchsuchen und Löschen über SharePoint-REST
    ReferenceService.ts          Zugriff auf den ReferenceFinder-Dienst
  models\                        Typen für beide Dienste
  loc\                           Oberflächentexte, fest auf de-de
```

## Zwei Stolperfallen

**Der Endpunkt wird aus `pageContext.site.absoluteUrl` gebildet, nicht aus `location.origin`.**
Der Dienst entnimmt die Websitesammlung der URL, unter der er aufgerufen wird. `location.origin`
zeigt auf die Stammwebsitesammlung, und dann findet der Dienst die Datei nicht.

**Die Sprache ist in `config/config.json` fest auf `de-de` verdrahtet.** SPFx 1.4.1 löst die
Oberflächensprache auf SharePoint 2019 und Subscription Edition nicht zuverlässig auf und fällt
sonst auf `en-us` zurück, obwohl Farm, Profil und Browser auf Deutsch stehen.
