# ReferenceFinder — Plan und Stand

> Stand: 18.08.2026. Diese Datei hält den Entwurf und den Arbeitsstand fest, damit die Arbeit
> nach einer Unterbrechung ohne Rückfragen fortgesetzt werden kann. Sie darf jederzeit
> überschrieben werden — sie veraltet planmäßig.
>
> **Nachgemessenes Wissen steht dagegen in [`Interesting-Facts.md`](Interesting-Facts.md)**:
> Befunde an der laufenden Farm, widerlegte Annahmen, Fallstricke der Werkzeugkette. Das veraltet
> nicht und gehört deshalb nicht hierher.

**Ein** Ziel: Redakteure sollen Dateien **sicher löschen** können. Sie durchsuchen die
Websitesammlung, wählen Dateien aus, sehen welche Seiten noch darauf verweisen, und löschen erst
nach ausdrücklicher Warnung.

Das ist die Lücke neben „Websiteinhalt und -struktur" (`sitemanager.aspx`): Der Site Manager
zeigt den Baum und kann kopieren, verschieben und löschen, beantwortet die Verwendungsfrage aber
nicht. Also **kein Ersatz** für den Site Manager, sondern die fehlende Auskunft daneben.

## Aufgabenteilung

Das ist die zentrale Architekturentscheidung und der Grund, warum das Projekt zweigeteilt ist.

- **ReferenceFinder-Dienst** (C#, Handler im `_vti_bin`-Ordner) macht ausschließlich das, was nur
  das Server-Objektmodell kann: die **Verweistabelle** von SharePoint lesen
  (`SPFile.BackwardLinks` und `SPFile.ForwardLinks`). Dafür gibt es **kein** Gegenstück in REST
  oder CSOM. Der Dienst ist streng **nur lesend**.
- **Alles Übrige läuft über normales SharePoint-REST** aus dem Web Part heraus: das Durchsuchen
  von Websites, Bibliotheken, Ordnern und Dateien sowie das Löschen. Gleiche Websitesammlung,
  gleicher Origin, den Digest übernimmt `SPHttpClient`.

Daraus folgt: Der Dienst braucht keinen Schreibpfad, keine Rechteerhöhung und keine zusätzliche
Überwachungsfläche.

## Aufbau

```
c:\Source\LZPD\ReferenceFinder\
  service\    C#-Farmlösung  → dist\ReferenceFinder.wsp
  webpart\    SPFx 1.4.1     → sharepoint\solution\reference-finder.sppkg
  PLAN.md     diese Datei
```

Vorlage für den Dienst ist `c:\source\Bundeswehr\SPDataAccess` — dort stehen die Muster für
Build, Bereitstellung und Handleraufbau.

## Feste Entscheidungen

1. **Geltungsbereich ist eine Websitesammlung** — derselbe Bereich, den auch `sitemanager.aspx`
   hat. Die Dokumentation zu `BackwardLinks` sagt ausdrücklich: „Pages that link to the current
   file from another Web site or site collection are not included."
   **Akzeptiertes Restrisiko, gehört in die README**: Ein Bild, das aus einer *anderen*
   Websitesammlung verwendet wird, zeigt hier keinen Verweis. Es kann also gelöscht werden,
   und die fremde Seite bricht.
2. **`SPContext.Current.Site` verwenden** — niemals ein `SPSite` erzeugen, niemals ein
   `SPUserToken`. Der Kontext ist bereits als aufrufender Benutzer geöffnet. Daraus folgt: Die
   Websitesammlung ergibt sich aus der **Endpunkt-URL**. Das Web Part muss deshalb
   `<site.absoluteUrl>/_vti_bin/…` aufrufen und **niemals** `location.origin/_vti_bin/…`.
3. `pagesOnly` steht standardmäßig auf `true` und wirkt nur auf Backward-Treffer.
   `trimmedCount` wird immer mitgeliefert.
4. Gelöscht wird im Web Part über REST **`recycle()`** — Papierkorb, also umkehrbar. Nicht
   `deleteObject()`.
5. Die Verweisprüfung läuft **auf Anforderung für die getroffene Auswahl** als Stapelabfrage,
   nicht je Zeile der Dateiliste.
6. In Version 1 enthalten: Backward Links, Warndialog vor dem Löschen, ForwardLinks-Ansicht und
   ein Bericht über defekte Verweise.
7. Die Oberfläche ist deutsch, `de-de` ist in `config/config.json` fest verdrahtet. SPFx 1.4.1
   löst die Oberflächensprache auf SharePoint 2019 und Subscription Edition sonst nicht
   zuverlässig auf und fällt auf `en-us` zurück.

## Bewusst nicht enthalten

- Suche über Websitesammlungen hinweg oder farmweit.
- Textsuche in `CanvasContent1` oder in Rich-Text-Feldern als Ersatzverfahren.
- Listenelemente als **Löschziele**. Dokumente und Bilder sind über `SPFile` ohnehin abgedeckt;
  reine Listen sind ein seltener Fall von `DispForm.aspx?ID=`-Direktverweisen. Als
  **Verweisquelle** kommen Listenelemente über `BackwardLinks` kostenlos mit — die Oberfläche
  muss `DispForm.aspx`-Treffer also sinnvoll darstellen.
- Jeglicher Schreibzugriff im Dienst, Reparatur von Verweisen, endgültiges Löschen.
- Umbenennen und Verschieben mit Linkfixup — Kandidat für eine spätere Version.

## Dienstvertrag

`GET` **oder** `POST` auf `<websitesammlungsUrl>/_vti_bin/ReferenceFinder/FindReferences.ashx`

Beide Verfahren nehmen dieselben Werte entgegen, prüfen sie gleich und liefern dieselben
Fehlercodes — der Unterschied ist nur, wo die Werte stehen.

| Parameter | Beschreibung |
|---|---|
| `file` (`files` im Rumpf) | **wiederholbar, 1 bis 50.** Serverrelativ oder absolut. Muss in der aufgerufenen Websitesammlung liegen, sonst 400. |
| `direction` | `backward` (Vorgabe), `forward` oder `both`. |
| `pagesOnly` | Vorgabe `true`; beschränkt auf `.aspx` und Listenelemente. Gilt nie für Forward Links. |
| `rowlimit` | Je Ziel und Richtung, Obergrenze 5000. |

**Für Listen von Dateien ist `POST` Pflicht, nicht Geschmackssache.** Rund 50 serverrelative
Pfade ergeben etwa 6000 Zeichen. Die IIS-Anfragefilterung lässt standardmäßig 2048 Byte zu und
beantwortet alles darüber mit **HTTP 404** — der Handler läuft dabei nie an. Am 18.08.2026
nachgemessen: 5934 Zeichen Abfragezeichenfolge ergaben 404. Wer daraus „Dienst nicht
bereitgestellt" schließt, sucht an der falschen Stelle. Web Part und Anwendungsseite benutzen
deshalb ausschließlich `POST`; `GET` bleibt für Einzelabfragen und Handproben erhalten.

```json
POST …/FindReferences.ashx
Content-Type: application/json

{ "files": ["/sites/x/Bilder/logo.png"], "direction": "backward", "pagesOnly": true }
```

Die Antwort enthält einen Block je angefragter Datei **in der Reihenfolge der Anfrage**:

```json
{
  "value": [
    {
      "target":   { "ServerRelativeUrl": "…", "Url": "…", "Title": "…", "Exists": true },
      "backward": { "value": [], "totalLinkCount": 7, "trimmedCount": 1, "truncated": false },
      "forward":  { "value": [], "totalLinkCount": 3, "trimmedCount": 0, "truncated": false },
      "error":    null
    }
  ]
}
```

Jeder Block hat ein **eigenes `error`-Feld**, damit eine fehlerhafte Datei nie den ganzen Stapel
zum Scheitern bringt. Fehler auf Anfrageebene tragen **dasselbe Objekt**:

```json
{ "error": { "code": "Kennung", "message": "English description", "value": "auslösender Wert" } }
```

Die Meldungstexte sind englisch und dienen der Diagnose; ein Client wertet den `code` aus und
lokalisiert selbst. Die vollständige Code-Matrix steht in `service\ReferenceFinder-usage.md`.

## Verifizierte Erkenntnisse

Die Befunde aus Assembly-Reflexion und laufender Farm stehen in
[`Interesting-Facts.md`](Interesting-Facts.md) — kurz: `SPLink` hat genau sieben Eigenschaften,
Listenelemente erscheinen als `<ID>_.000`, Wiki-, Publishing- und moderne Seiten werden alle
erfasst, und `SPFile.Exists` liefert bei fehlender Berechtigung `False` statt einer Ausnahme.

### Daraus folgende Codekorrekturen

`IsAspxPage` wurde zu `IsPageOrListItemUrl` (akzeptiert `.aspx` **und** `_.000`), `TryGetItem`
prüft nicht mehr über `InDocumentLibrary`, jede Zeile trägt ein Feld `Kind`
(`page`/`listItem`/`file`), und Listenelemente bekommen `DispForm.aspx?ID=` beziehungsweise
`EditForm.aspx?ID=` statt der wertlosen Rohadresse `1_.000`.

Ohne die erste Korrektur hätte `pagesOnly=true` Verweise aus Listenelementen stillschweigend
verworfen — der Redakteur hätte „keine Verweise" gesehen, obwohl das Bild verwendet wird.

## Stand

### Fertig und gebaut

- `service\dist\ReferenceFinder.wsp` — übersetzt fehlerfrei, `PublicKeyToken=de52fd6456f504ea`.
  Das CAB enthält `manifest.xml`, die DLL, `FindReferences.ashx` und die Anwendungsseite.
- `webpart\sharepoint\solution\reference-finder.sppkg` — Build und Bündel ohne Fehler **und ohne
  tslint-Warnungen**.
- Web Part und Anwendungsseite: Navigationsbaum, Dateiliste mit Spalte „Verweise", Verweis-Panel,
  Löschdialog mit Bestätigungspflicht, Registerkarte „Defekte Verweise".
- Der Dienst nimmt **POST mit JSON-Rumpf** und liefert Fehler mit stabilem `code`; das Web Part
  bildet jeden Code auf einen deutschen Ressourcentext ab.
- Baum und Listen liegen in eigenen Scrollbereichen mit stehender Kopfzeile, damit Dateiliste
  und Befehlsleiste beim Blättern im Baum sichtbar bleiben.
- Anzeigegrenze je Ordner (Vorgabe 200, harte Obergrenze 5000) mit ehrlichem Warnbalken und
  „Alle anzeigen"; der Bericht über defekte Verweise ebenso mit „Alle prüfen" und Fortschritt.
- Die Anwendungsseite hängt an `~masterurl/default.master` und trägt damit dieselbe Umgebung wie
  die Websiteeinstellungen: Schnellstart, Oberlinks, Suiteleiste, „Freigeben" und „Folgen".
- Rechter Bereich in beiden Registerkarten gleich aufgebaut: Pfad, Registerkarten, ein Satz zur
  Aufgabe, dann der Inhalt. Der Pfad steht außerhalb der Registerkarten und bleibt beim Wechsel.
- Ziehbare Baumbreite (Maus und Pfeiltasten), gemerkt unter einem gemeinsamen Schlüssel im
  lokalen Speicher. Die Höhen der Scrollbereiche werden gemessen, nicht abgezogen.
- Im Baum haben Name und Aufklapp-Pfeil getrennte Aufgaben — siehe
  [`Interesting-Facts.md`](Interesting-Facts.md), Abschnitt zu `Nav`.
- Leerzustände sind ruhige Flächen mit Symbol, keine Hinweisbalken in Signalfarbe.

### In der Farm bereitgestellt

- `referencefinder.wsp`: **Deployed=True**, `DeploymentSucceeded`, Handler liegt unter
  `…\Web Server Extensions\16\ISAPI\ReferenceFinder\FindReferences.ashx`.
- **Wichtig:** `Install-SPSolution` reiht nur einen Zeitgeberauftrag ein. Er lief erst nach
  `Start-SPAdminJob -Confirm:$false`. Ohne das bleibt `Deployed=False` bei `JobExists=True`.
- Quelle auf der VM: `C:\Deploy\ReferenceFinder\`.

### Auf der VM angelegte Testinhalte (aufräumbar)

`/sites/dev`:
- `Freigegebene Dokumente/RF-Test-Bild.png`
- `SitePages/RF-Test-Seite.aspx` — verweist zweimal auf das Bild, dazu ein defekter Link
- Liste `RF-Test-Meldungen` mit einem Element, dessen Rich-Text-Feld das Bild einbettet

`/sites/publishing`:
- `PublishingImages/RF-Test-Bild.png`
- **`Seiten/Eine-Seite.aspx` wurde verändert**: Das Feld `PublishingPageContent` ist mit
  Testinhalt überschrieben worden. Falls dort vorher etwas Wichtiges stand, aus der
  Versionsgeschichte zurückholen.
- `Seiten/RF-Last-001.aspx` bis `RF-Last-220.aspx` — Lasttest für die Anzeigegrenze und das
  Nachladen der Liste, angelegt mit `service\tools\New-Testseiten.ps1`.

Die Aufbauskripte liegen unter `service\tools\`: `Probe-Setup.ps1`,
`Probe-SetupPublishing.ps1`, `Probe-Links.ps1`, `Probe-ListItemUrl.ps1`, `Test-Endpoint.ps1`.

### Verifiziert

- **Sicherheitsfilter** (12.08.2026), geprüft mit zwei Konten gegen dasselbe Bild: Wer die
  verweisende Seite lesen darf, sieht 1 Zeile bei `trimmedCount` 0; wer nicht, sieht 0 Zeilen bei
  `trimmedCount` **1**. Dabei kamen zwei ernste Fehler zutage — `SPFile.Exists` und die
  Zugriffsverweigert-Umleitung, beide in [`Interesting-Facts.md`](Interesting-Facts.md) beschrieben.
- **Endpunkt**: 20 Vertragsprüfungen grün, siehe unten.
- **Oberfläche**: Baum, Dateiliste, Verweis-Panel, Bericht über defekte Verweise und die
  Scrollbereiche in beiden Wirten.

### Noch nicht verifiziert

1. Das Löschen samt Papierkorb wurde noch nicht durchgespielt.

### Entscheidungen aus dem Browsertest

- **Der Baum steht dauerhaft links**, der Pivot wechselt nur die rechte Seite — wie in Site
  Content and Structure. Vorher steckte er im Reiter „Inhalte", und auf dem Reiter „Defekte
  Verweise" war damit nicht erkennbar, **welche** Bibliothek geprüft wird. Ein „keine defekten
  Verweise gefunden" ohne diesen Bezug ist wertlos bis irreführend.
- **Keine Spalte „Aktion"** in der Verweisliste. Wikiseiten lassen sich nicht per URL in den
  Bearbeitungsmodus bringen (siehe `Interesting-Facts.md`), die Spalte wäre also im häufigsten
  Fall dauerhaft leer geblieben. Der Bearbeiten-Link steht jetzt klein unter dem Namen, und zwar
  nur dort, wo er auch trägt.
- **Der Löschbefehl wird ohne Löschrecht nicht angeboten.** Lässt sich das Recht nicht ermitteln,
  bleibt er sichtbar — dann endet ein Klick mit der Berechtigungsmeldung, was verständlicher ist
  als ein Knopf, der ohne Begründung fehlt.

## Endpunkttests bestanden (12.08.2026, auf 20 Fälle erweitert am 18.08.2026)

Alle Fälle in `service\tools\Test-Endpoint.ps1` laufen grün. Das Skript prüft je Fall Status,
exakten Fehlercode und nichtleeren Meldungstext und **beendet sich mit Exitcode 1**, sobald eine
Zusicherung verletzt ist. Aufruf **vom Host**:

```powershell
& .\service\tools\Test-Endpoint.ps1 -Root https://<host> -Cred $cred
```

Bestätigt im laufenden Betrieb:

- Publishing-Bild: eine Zeile aus zwei Rohverweisen (`x2`), `EditUrl` mit `ControlMode=Edit`.
- Dev-Bild: **das Listenelement erscheint** als `[listItem] RF Test Meldung` mit der Adresse
  `…/DispForm.aspx?ID=1` und `EditForm.aspx?ID=1`.
- Stapel mit drei Dateien: drei Blöcke in Reihenfolge, nur der fehlende trägt `error`.
- `direction=forward`: der absichtlich defekte Verweis wird als defekt gemeldet.
- **60 Dateien per POST** ergeben `TooManyFileParameters` mit HTTP 400 — nicht den
  irreführenden 404 der Längengrenze.
- Negativtests: kein `file` → 400, leerer POST-Rumpf, kaputtes JSON, ungültige Werte für
  `direction`, `pagesOnly` und `rowlimit`, Datei außerhalb der Websitesammlung.

## Web Part: Bereitstellung mit PnP

Das Paket geht **ohne Oberfläche** in den App-Katalog. Auf der VM liegt
`SharePointPnPPowerShell2019` (3.29) unter Windows PowerShell 5.1:

```powershell
Connect-PnPOnline -Url https://<host>/sites/appcatalog -Credentials $cred
Add-PnPApp -Path <pfad>\reference-finder.sppkg -Publish -Overwrite -ErrorAction Stop
```

**Ohne `-SkipFeatureDeployment`.** Der Schalter ist keine Formsache, sondern eine
Reichweitenentscheidung: Er stellt die App sofort in der ganzen Webanwendung bereit. Dieses Web
Part soll nicht überall sichtbar sein, es wird je Website hinzugefügt.

Was **nicht** funktioniert: `Import-SPAppPackage` scheitert mit `-Source ObjectModel` wie mit
`-Source CorporateCatalog` an „Client Side Solutions cannot be used in this location", und ein
roher Upload über das Objektmodell legt die Datei zwar ab, löst aber die Verarbeitung nicht aus —
in `ClientSideAssets` landet dann nichts.

Danach noch von Hand: auf `/sites/dev` und `/sites/publishing` unter „Websiteinhalte" →
„Eine App hinzufügen" → **Inhalte und Verweise**, dann das Web Part auf eine Seite setzen.

### Zugang zur VM

- VS Code **erhöht** starten, weil PowerShell Direct lokale Adminrechte auf dem Host braucht.
- Die Anmeldeinformationen legt **der Benutzer selbst** an: `$cred = Get-Credential` im Terminal,
  Kennwort direkt eintippen. Kennwörter dürfen nicht durch das Sprachmodell laufen. Wichtig: Die
  Variable muss in **derselben** Terminalsitzung liegen, in der die Befehle laufen.
- Sitzung: `$s = New-PSSession -VMName '<Name der VM>' -Credential $cred`.
  Damit funktionieren `Invoke-Command -Session $s -FilePath …` und `Copy-Item -ToSession $s`.

## Prüfliste nach der Bereitstellung

1. `GET https://<host>/sites/x/_vti_bin/ReferenceFinder/FindReferences.ashx?file=/sites/x/Images/logo.png`
   → Die Treffer decken sich mit `$w.GetFile('…').BackwardLinks` in der Verwaltungsshell.
2. **Falscher Kontext**: Wurzel-Endpunkt mit einer Datei aus `/sites/x/…` → **400** mit
   Hinweistext. Niemals ein falsches oder leeres Ergebnis.
3. Stapel mit drei Dateien, davon eine nicht vorhanden → drei Blöcke in Reihenfolge, nur der
   fehlerhafte trägt ein `error`.
4. Sicherheitsfilter: als Benutzer ohne Zugriff auf eine verweisende Seite → die Zeile fehlt und
   `trimmedCount` steht auf 1.
5. Negativtests: kein `file` → 400; 51 Dateien → 400; `PUT` → 405; anonym → 403.
6. Ende zu Ende: verwiesenes Bild → Warnung → Bestätigung → die Datei liegt im **Papierkorb** und
   ist wiederherstellbar. Eine nicht verwiesene Datei wird ohne Warnung gelöscht.

## Offene Kleinigkeiten

- Der Web-Part-Titel lautet derzeit „Inhalte und Verweise" in `solution.name` und in
  `preconfiguredEntries.title`.
- Zeigt der Baum auch **Listen**? In Version 1 nur Bibliotheken.
- Die Symbole fehlen noch: App-Paket **exakt 96×96 Pixel als PNG**, Toolbox-Symbol **40×28**
  im Querformat.
- Der Bericht über defekte Verweise arbeitet clientseitig in Blöcken zu 50. Falls das zu langsam
  ist, wäre ein serverseitiger Modus „Bibliothek prüfen" die Antwort für Version 2. Seit dem
  18.08.2026 zeigt er wenigstens seinen Fortschritt an und meldet, wenn er nur einen Teil des
  Ordners berücksichtigt hat.

### Barrierefreiheit des Baums — bekannter Befund, noch offen

Am Quelltext von Fabric 5.21 nachgesehen, nicht vermutet. **Vorhanden**: `Nav` liegt in einer
`FocusZone` mit senkrechter Richtung, also ein Tabstopp und Pfeiltasten statt eines Tabstopps je
Eintrag; jeder Eintrag ist ein echter `<button>`; der Aufklapp-Schalter trägt `aria-expanded` und
die Beschriftung aus `expandButtonAriaLabel`; der vollständige Name steht im `title`; das
Nachladen wird angesagt, weil `Spinner` mit `role="status"` und `aria-live="polite"` rendert.
Der Ziehbalken ist mit `role="separator"`, `aria-valuenow`/`-min`/`-max` und Pfeiltasten sauber.

**Es fehlt:**

- Der Baum ist semantisch eine flache Liste: `<nav>` → `<ul role="list">` → `<li role="listitem">`.
  Kein `role="tree"`, kein `treeitem`, kein `aria-level`. Die Einrückung ist reines `padding-left`
  (14 Pixel je Ebene) und damit für eine Sprachausgabe unsichtbar.
- Der gewählte Knoten hat nur die Klasse `is-selected`, kein `aria-current`.
- Kein Auf- und Zuklappen mit den Pfeiltasten links und rechts.
- Alle Aufklapp-Schalter tragen dieselbe Beschriftung; Fabric kennt dafür nur eine Zeichenkette.

Billig nachrüstbar wäre `ariaLabel` an `<Nav>` und — über `getNativeProps`, das jedes `aria-*`
vom `INavLink` durchreicht — ein `aria-current` je Knoten. Echte Baum-Semantik ginge nur mit
einem eigenen Steuerelement anstelle von `Nav`.

## Die Testfarm

Entwickelt und geprüft gegen eine SharePoint-Subscription-Edition-Farm mit einer Webanwendung
und fünf Websitesammlungen, darunter eine Teamwebsite (STS#3), eine Veröffentlichungswebsite
(BLANKINTERNET#0, Seitenbibliothek `Seiten` mit Vorlage 850 und `PublishingImages` mit Vorlage
851) und einen App-Katalog. Beide Inhaltswebsites laufen mit LCID 1031.

Die Adressen, Kontennamen und Aufrufe dieser Umgebung stehen in `Testumgebung.local.md`. Die
Datei ist bewusst aus dem Repository ausgeschlossen, damit hier nichts über ein konkretes
Netzwerk steht. Alle Werkzeuge in `service\tools\` erwarten die Adresse deshalb als Parameter.

## Bekannte Fallstricke der Werkzeugkette

Stehen in [`Interesting-Facts.md`](Interesting-Facts.md) — Reflexion nur mit Windows PowerShell
5.1, alle Node-Aufrufe über `fnm exec` mit der Endung `.cmd`, `.ps1` als UTF-8 mit BOM,
HTTP-Tests vom Host statt aus der virtuellen Maschine, und `gulp clean` vor jedem Release.
