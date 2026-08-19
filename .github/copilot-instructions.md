# Anweisungen für Copilot in diesem Repository

## Sprache und Schreibweise

**Deutsche Umlaute und ß werden ausgeschrieben — niemals transliteriert.** Also `ä ö ü Ä Ö Ü ß`,
nicht `ae oe ue ss`. Das gilt für Kommentare, Doku, Meldungstexte, Zeichenkettenliterale und
Commit-Beschreibungen gleichermaßen, auch für einen „nur schnell" hingeschriebenen Kommentar.
Alle Quelldateien sind UTF-8, echte Umlaute sind technisch unproblematisch.

**Vor dem Abschluss einer Änderung, die deutschsprachigen Text enthält, ist diese Suche über die
geänderten Dateien Pflicht:**

```
Faellt|faellt|fuer|Fuer|ueber|Ueber|zurueck|zaehl|gehoert|Buendel|Pruef|pruef|Laeuft|laeuft|
zusaetz|naechst|schliess|Schluessel|groess|Groess|muess|haett|haelt|koenn|Loesch|loesch|
moeglich|waehl|erklaer|ausfuehr|Ausfuehr|Aender|aender|vollstaend|urspruen|oeffn|Oeffn|
geruest|oertlich|ausdruecklich|Anfuehrung
```

Die einzige Ausnahme sind Felder, die technisch ASCII verlangen: Bezeichner, URLs und
insbesondere `solution.name` in `webpart/config/package-solution.json` — dieser Wert landet als
`Name`-Attribut im App-Manifest und wird gegen ein Schema-Muster geprüft, Umlaute lassen den
Upload in den App-Katalog scheitern. `solution.title` und `preconfiguredEntries.title` dürfen
dagegen Umlaute tragen.

Weitere sprachliche Vorgaben:

- **„on premises"**, nie „on premise". `premise` heißt Prämisse und ist der falsche Begriff.
- **„die Workbench"** (feminin), **„ergibt Sinn"** statt „macht Sinn".
- Keine erfundenen Schlagwort-Komposita und kein Framework-Jargon, der im Kontext nicht stimmt.

## Kodierung

`.ps1` und `.cs` werden als **UTF-8 mit BOM** gespeichert. Windows PowerShell 5.1 liest Skripte
ohne BOM als ANSI und verstümmelt dann jeden Umlaut. Prüfen: die ersten drei Bytes müssen
`EF BB BF` sein.

## Versionen

- Versionsnummern **nie von selbst hochzählen** — nur auf ausdrückliche Anweisung.
- Die vierte Stelle bleibt immer `0`. Ein Sprung geht auf die dritte Stelle: `1.0.0.0` → `1.0.1.0`.
- Dienst und Web Part dürfen **unterschiedliche** Versionen haben; sie erscheinen gemeinsam in
  einem Release.
- Die `AssemblyVersion` des Dienstes bleibt dauerhaft `1.0.0.0`, weil sie in die
  `@ WebHandler`-Direktive der `.ashx` eingesetzt wird und die Assembly signiert im globalen
  Assemblycache liegt. Gezählt wird bei Bedarf die `AssemblyFileVersion`.

## Werkzeugkette

Das Web-Part-Projekt ist SPFx 1.4.1 mit TypeScript 2.4.2 und **Node 8.17.0**. Alle Node-Aufrufe
laufen über `fnm exec --using=8.17.0 --`, und unter Windows ist die Endung `.cmd` zwingend:

```powershell
fnm exec --using=8.17.0 -- gulp.cmd bundle --ship
fnm exec --using=8.17.0 -- npm.cmd install
```

**In `webpart/` nichts nachinstallieren.** Ein `npm install` unter neuerem Node hat die
`node_modules` dieses Projekts schon einmal unbrauchbar gemacht. Der Seitenwirt in
`webpart/pagehost/` benutzt deshalb bewusst nur das, was ohnehin da ist: `tsc` 2.4.2 und
webpack 3.6.

## Zwei Bauläufe für eine Änderung

Die React-Komponenten unter `webpart/src/webparts/referenceFinder/` werden von **beiden**
Artefakten benutzt. Eine Änderung daran muss zweimal gebaut werden:

```powershell
# Web Part
cd webpart
fnm exec --using=8.17.0 -- gulp.cmd clean
fnm exec --using=8.17.0 -- gulp.cmd bundle --ship
fnm exec --using=8.17.0 -- gulp.cmd package-solution --ship

# Layouts-Seite (erzeugt das Bündel in service/package/LAYOUTS/ReferenceFinder/)
.\pagehost\build.ps1

# WSP
cd ..\service
.\build.ps1
```

**`gulp clean` ist vor einem Release Pflicht, nicht Kosmetik.** `temp\deploy` sammelt die
Bündel aller bisherigen Bauläufe, und `package-solution` packt den ganzen Ordner nach
`ClientSideAssets`. Ohne Clean wuchs das `.sppkg` in einer Arbeitssitzung von 102 KB auf über
2 MB — mit sechsundzwanzig veralteten Bündeldateien darin.

## Architektur — die Regeln, die nicht verhandelbar sind

- Der Dienst ist **streng nur lesend**. Kein Schreibpfad, keine Rechteerhöhung.
- Gelesen wird über `SPContext.Current.Site`. **Niemals** ein `SPSite` selbst erzeugen, niemals
  ein `SPUserToken` verwenden. Die Websitesammlung ergibt sich aus der Endpunkt-URL.
- Gelöscht wird ausschließlich mit `recycle()` (Papierkorb, umkehrbar), nie mit `deleteObject()`.
- Die Verweistabelle ist **nicht** rechtegefiltert. Jede gefundene Zeile muss als aufrufender
  Benutzer erneut aufgelöst werden; was nicht lesbar ist, zählt in `trimmedCount`.

## Bereitstellung — zwei bekannte Fallen

- `Update-SPSolution` kann einer bestehenden Lösung **keine neuen Features und keine neuen
  RootFiles** hinzufügen. Es meldet Erfolg, und die Datei fehlt trotzdem. Bei solchen Änderungen
  den vollen Zyklus aus `service/deploy.ps1` fahren.
- Das `.sppkg` geht **mit PnP** in den App-Katalog — auf der VM liegt
  `SharePointPnPPowerShell2019` unter Windows PowerShell 5.1:
  `Connect-PnPOnline -Url <AppCatalogUrl> -Credentials $cred`, dann
  `Add-PnPApp -Path <datei>.sppkg -Publish -Overwrite -ErrorAction Stop`.
  **Ohne `-SkipFeatureDeployment`** — dieser Schalter stellt die App farmweit bereit, und das Web
  Part soll nicht überall sichtbar sein. Was **nicht** funktioniert: `Import-SPAppPackage` (lehnt
  clientseitige Lösungen ab) und ein roher Upload über das Objektmodell (legt die Datei ab, löst
  die Verarbeitung aber nicht aus).

## Keine Angaben zur Laborumgebung im Repository

Hostnamen, Websitepfade und Kontennamen gehören nicht in eingecheckte Dateien. Alle Skripte
unter `service/tools/` erwarten die Adresse als Parameter. Örtliche Werte gehören in
`Testumgebung.local.md`, das über `.gitignore` ausgeschlossen ist.

## Arbeitsweise

- **KISS.** Keine Abstraktion und keine Abhängigkeit ohne messbaren Nutzen. Die eine Ausnahme im
  Projekt ist `IHttpClient` — sie trägt, weil es tatsächlich zwei Wirte gibt.
- Befunde am Server **nachmessen statt vermuten**. Dieses Projekt hat mehrfach gezeigt, dass
  naheliegende Annahmen falsch waren (Listenelemente als `<ID>_.000`, `Exists = False` statt
  Ausnahme, OData 3.0 gegen 4.0, `type`-loses `<button>` in der `CommandBar`).
