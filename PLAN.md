# ReferenceFinder — Plan und Stand

> Stand: 11.08.2026. Diese Datei hält den Entwurf und den Arbeitsstand fest, damit die Arbeit
> nach einer Unterbrechung ohne Rückfragen fortgesetzt werden kann.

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
   löst die Oberflächensprache auf SharePoint 2019 sonst nicht zuverlässig auf und fällt auf
   `en-us` zurück.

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

`GET <websitesammlungsUrl>/_vti_bin/ReferenceFinder/FindReferences.ashx`

| Parameter | Beschreibung |
|---|---|
| `file` | **wiederholbar, 1 bis 50.** Serverrelativ oder absolut. Muss in der aufgerufenen Websitesammlung liegen, sonst 400. |
| `direction` | `backward` (Vorgabe), `forward` oder `both`. |
| `pagesOnly` | Vorgabe `true`; beschränkt auf `.aspx`. Gilt nie für Forward Links. |
| `rowlimit` | Je Ziel und Richtung, Obergrenze 5000. |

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
zum Scheitern bringt.

## Verifizierte Erkenntnisse

### Aus der Assembly (11.08.2026, Reflexion)

- `SPLink` hat **genau sieben** Eigenschaften: `IsBroken`, `IsInternal`, `IsToFolder`,
  `ServerRelativeUrl`, `Url`, `UrlParameter`, `WebId`. **Kein** `ItemId`, `ListId`, `SiteId` oder
  `Type` — die MSDN-Liste von 2010 war abgeschnitten und legte das Gegenteil nahe. Nachgewiesen
  per Reflexion über `Microsoft.SharePoint.dll` 16.0.0.0. Listen- und Elementangaben müssen
  deshalb über das Auflösen der verweisenden Datei ermittelt werden.
- `SPLinkCollection` erbt von `SPBaseCollection`, bietet `Count` und einen `Int32`-Indexer und
  ist mit `foreach` durchlaufbar.
- `SPListItem` besitzt ebenfalls `BackwardLinks` und `ForwardLinks`.

### Aus der laufenden Farm (11.08.2026)

Gemessen an eigens angelegten Testinhalten. **Das sind die Antworten auf die offenen Fragen:**

1. **Wikiseiten werden erfasst.** Eine Seite in `SitePages`, die ein Bild einbettet, erscheint in
   `BackwardLinks` des Bildes.
2. **Publishing-Seiten werden erfasst.** Bibliotheksvorlage ist bestätigt **850**, der Ordner
   heißt auf einer deutschen Website `Seiten`.
3. **Listenelemente werden erfasst — aber anders als angenommen.** Ein Bild im Rich-Text-Feld
   eines Listenelements erscheint als `/sites/dev/Lists/<Liste>/1_.000`, **nicht** als
   `DispForm.aspx?ID=`. Das hat zwei Fehler im Handler aufgedeckt, siehe unten.
4. **`IsBroken` funktioniert.** Ein absichtlich defekter Link wird zuverlässig gemeldet.
5. **Mehrfachverweise erzeugen mehrere Zeilen.** Ein `<img src>` und ein `<a href>` auf dieselbe
   Datei ergeben zwei `SPLink`-Einträge — die Gruppierung nach `OccurrenceCount` ist also richtig
   und notwendig.
6. **`WebId` ist `Guid.Empty`** bei nicht-internen **und** bei defekten Verweisen.
7. **`GetFile('…/1_.000')` löst auf** (`Exists=True`), aber `InDocumentLibrary` ist **`False`**.
   `SPFile.Item` liefert trotzdem ID, Titel und Liste. Die Anreicherung darf deshalb **nicht**
   über `InDocumentLibrary` gehen.
8. **Publishing-Seiten schleppen Infrastrukturverweise mit**: `~TemplatePageUrl`,
   `~masterurl/custom.master`, `_catalogs/masterpage/PageFromDocLayout.aspx`. Alle mit
   `IsBroken=False`, sie stören den Bericht über defekte Verweise also nicht.
9. **Moderne Seiten werden erfasst** (nachgewiesen 12.08.2026): Das Titelbild einer modernen
   Seite steht in der Verweistabelle. Wird das Bild gelöscht, meldet der Bericht über defekte
   Verweise die Seite in der Bibliothek `SitePages`.

### Daraus folgende Codekorrekturen (umgesetzt, übersetzt sauber)

- `IsAspxPage` → `IsPageOrListItemUrl`: akzeptiert `.aspx` **und** `_.000`. Ohne diesen Zweig
  hätte `pagesOnly=true` Verweise aus Listenelementen stillschweigend verworfen — der Redakteur
  hätte „keine Verweise" gesehen, obwohl das Bild verwendet wird.
- Neuer Helfer `TryGetItem(SPFile)`, der **nicht** über `InDocumentLibrary` prüft.
  `ResolveTitle` und `BuildTarget` nutzen ihn ebenfalls.
- Neues Feld **`Kind`** je Zeile: `page`, `listItem` oder `file`, damit die Oberfläche
  Listenelemente anders darstellen kann.
- Listenelemente bekommen brauchbare Adressen: `Url` zeigt auf `DispForm.aspx?ID=<id>`,
  `EditUrl` auf `EditForm.aspx?ID=<id>` statt auf die wertlose Rohadresse `1_.000`.

## Stand

### Fertig und gebaut

- `service\dist\ReferenceFinder.wsp` — übersetzt fehlerfrei, `PublicKeyToken=de52fd6456f504ea`.
  Das CAB enthält `manifest.xml`, die DLL und `FindReferences.ashx`.
- `webpart\sharepoint\solution\reference-finder.sppkg` — Build und Bundle ohne Fehler **und ohne
  tslint-Warnungen**.
- Web Part: Navigationsbaum, Dateiliste mit Spalte „Verweise", Verweis-Panel, Löschdialog mit
  Bestätigungspflicht, Registerkarte „Defekte Verweise".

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

Die Aufbauskripte liegen unter `service\tools\`: `Probe-Setup.ps1`,
`Probe-SetupPublishing.ps1`, `Probe-Links.ps1`, `Probe-ListItemUrl.ps1`, `Test-Endpoint.ps1`.

### Noch nicht verifiziert

1. Das Löschen samt Papierkorb wurde noch nicht durchgespielt.

### Geklärt: Bearbeitungsadressen

| Art | Adresse | Trägt |
|---|---|---|
| Publishing-Seite (850) | `?ControlMode=Edit&DisplayMode=Design` | ja |
| Listenelement | `EditForm.aspx?ID=<id>` | ja |
| **Wikiseite (119)** | — | **nein** |

**Wikiseiten lassen sich nicht per URL in den Bearbeitungsmodus bringen** (am 12.08.2026 im
Browser geprüft). `?ControlMode=Edit` führt nur auf die Seite selbst; von dort muss der Redakteur
selbst umschalten. Es ist kein Kniff bekannt.

Deshalb wurde die Spalte „Aktion" wieder entfernt: Sie wäre bei Wikiseiten — dem häufigsten Fall
in Teamwebsites — dauerhaft leer geblieben. Der Bearbeiten-Link steht jetzt klein unter dem
Namen, und zwar nur dort, wo er auch trägt.

## Sicherheitsfilter verifiziert (12.08.2026) — zwei Fehler gefunden

Geprüft mit zwei Konten gegen dasselbe Bild in `/sites/publishing`. Das zweite Konto ist
Besucher der Website, hat aber auf der verweisenden Seite `Seiten/Eine-Seite.aspx` kein
Leserecht (eigene Berechtigungen, Besuchergruppe entfernt).

| Konto | Zeilen | `trimmedCount` |
|---|---|---|
| darf die Seite lesen | 1 | 0 |
| darf sie nicht lesen | 0 | **1** |

Dabei kamen zwei ernste Fehler zutage.

### Fehler 1: Gesperrte Datei meldet `Exists = False` statt einer Ausnahme

Ohne `HttpContext` — also in PowerShell — liefert `SPFile.Exists` für eine gesperrte Datei
kommentarlos `False`. Der Handler hat das als veralteten Eintrag der Verweistabelle gewertet und
den Verweis **stillschweigend verworfen**; `trimmedCount` blieb 0. Ein Redakteur hätte „keine
Verweise" gesehen, obwohl das Bild in Gebrauch ist — der gefährlichste denkbare Fehler für
dieses Werkzeug.

**Behoben über `SPLink.IsBroken`**, das aus der Verweistabelle stammt und benutzerunabhängig ist:

- `Exists = False` **und** `IsBroken = False` → Datei existiert, ist nur gesperrt → zählen.
- `Exists = False` **und** `IsBroken = True` → wirklich veralteter Eintrag → still verwerfen.

Das kommt ohne jede Rechteerhöhung aus.

### Fehler 2: `ThreadAbortException` durch die Zugriffsverweigert-Umleitung

**Im Webkontext verhält sich SharePoint völlig anders** als in PowerShell. Der ULS-Eintrag:

```
System.IO.FileNotFoundException
  at SPUtility.RedirectToAccessDeniedPage(HttpContext context)
  at SPUtility.HandleAccessDenied(...)

System.Threading.ThreadAbortException: Thread was being aborted.
  at Microsoft.SharePoint.SPFile.get_Exists()
  at ReferenceFinder.FindReferencesHandler.BuildLinkBlock(...)
```

Bei fehlender Berechtigung versucht SharePoint, die **gesamte Anfrage** auf die
Zugriffsverweigert-Seite umzuleiten. Der dabei ausgelöste `ThreadAbortException` lässt sich nicht
abfangen — er wird nach jedem `catch` automatisch erneut ausgelöst. Ergebnis: HTTP 500.

**Behoben mit `SPSecurity.CatchAccessDeniedException = false`** um die Verarbeitung herum, im
`finally` wieder zurückgesetzt. Damit kommt statt der Umleitung eine normale
`UnauthorizedAccessException`, die sich sauber abfangen lässt.

> Lehre für künftige Proben: Ein PowerShell-Versuch mit `SPUserToken` bildet den Webkontext
> **nicht** ab. Berechtigungsverhalten muss über HTTP geprüft werden.

## Endpunkttests bestanden (12.08.2026)

Alle acht Fälle in `service\tools\Test-Endpoint.ps1` laufen grün. Aufruf **vom Host**:

```powershell
& .\service\tools\Test-Endpoint.ps1 -Cred $cred
```

Bestätigt im laufenden Betrieb:

- Publishing-Bild: eine Zeile aus zwei Rohverweisen (`x2`), `EditUrl` mit `ControlMode=Edit`.
- Dev-Bild: **das Listenelement erscheint** als `[listItem] RF Test Meldung` mit der Adresse
  `…/DispForm.aspx?ID=1` und `EditForm.aspx?ID=1`. Die gestrige Korrektur wirkt.
- Stapel mit drei Dateien: drei Blöcke in Reihenfolge, nur der fehlende trägt `error`.
- `direction=forward`: der absichtlich defekte Verweis wird als defekt gemeldet.
- Negativtests: kein `file` → 400, `POST` → 405.

### Dabei gefundener und behobener Fehler: Stammwebsitesammlung

Der Aufruf des **Wurzelendpunkts** mit einer Datei aus `/sites/dev` lieferte `200` mit
„not found" statt `400` mit Hinweis. Ursache: Für die Stammwebsitesammlung ist
`ServerRelativeUrl` gleich `/`, der Präfixvergleich lautete damit faktisch „beginnt mit `/`" —
und das trifft auf jede URL zu. Verwaltete Pfade wie `/sites/…` sind aber eigene
Websitesammlungen.

Behoben in `IsInsideSiteCollection`: Bei der Stammwebsitesammlung werden die verwalteten Pfade
aus `site.WebApplication.Prefixes` geprüft und alles darunter abgewiesen.

### Beobachtung ohne Handlungsbedarf

Publishing-Seiten liefern bei `direction=forward` auch Platzhalter wie `~TemplatePageUrl` und
`~masterurl/custom.master` sowie das Seitenlayout. Alle mit `IsBroken=False`, der Bericht über
defekte Verweise filtert ohnehin darauf. Der Dienst gibt die Rohdaten bewusst unverändert weiter.

## Browsertest, erste Runde (12.08.2026) — zwei Befunde am Web Part

### HTTP 406 bei allen REST-Aufrufen

`SPHttpClient.configurations.v1` sendet von sich aus `OData-Version: 4.0`. Die REST-Schnittstelle
von SharePoint 2019 spricht OData **3.0** und lehnt das mit **406** ab. Die Meldung führt in die
Irre — sie lautet „Die HTTP-Kopfzeile ACCEPT fehlt oder ihr Wert ist ungültig", obwohl Accept
stimmt: Unter OData 4 hieße es `odata.metadata=none` statt `odata=nometadata`.

Gegenprobe mit identischem Accept-Header: `4.0` → 406, `3.0` → 200, ohne Header → 200.

**Behoben** mit `'odata-version': '3.0'` in `SharePointService`. Ein leerer Wert geht nicht, den
prüft `SPHttpClient` und wirft noch vor dem Absenden. Auf SharePoint Online fällt das nie auf,
deshalb steht es in keiner SPFx-Anleitung.

### Navigationsbaum lag im falschen Reiter

Der Baum steckte im Pivot-Reiter „Inhalte". Auf dem Reiter „Defekte Verweise" war damit nicht
erkennbar, **welche** Bibliothek geprüft wird — und ein „keine defekten Verweise gefunden" ohne
diesen Bezug ist wertlos bis irreführend.

**Behoben**: Der Baum steht jetzt dauerhaft links, der Pivot wechselt nur die rechte Seite — wie
in Site Content and Structure. Zusätzlich nennt der Bericht die geprüfte Bibliothek samt Pfad und
die Zahl der geprüften Seiten.

### Testseite dreimal falsch angelegt

Bis eine Wikiseite entstand, die auch angezeigt wird:

1. Leere `.aspx` + `WikiField` → Verweistabelle wird gefüllt, Seite rendert nichts.
2. `Home.aspx` als Vorlage kopiert → die ist eine **moderne** Seite; ohne
   `ClientSideApplicationId` und `CanvasContent1` kommt `NoComponentId`.
3. `AddTemplateFile` aufgerufen → gibt es nicht. Richtig ist
   **`Files.Add(url, [SPTemplateFileType]::WikiPage)`**.

## Ein Benutzer mit Leserecht sah einen leeren Baum (12.08.2026)

Gemeldet als „HTTP 401" in einem roten Balken, Baum ohne jede Bibliothek. Dahinter steckten drei
verschiedene Dinge, die man auseinanderhalten muss.

### Die Berechtigungsstufe „Lesen" enthält `BrowseDirectories` nicht

Am Server mit dem Token eines Lesers nachgemessen:

```
Effektive Rechte: ViewListItems, OpenItems, ViewVersions, ViewFormPages, Open, ViewPages,
                  CreateSSCSite, BrowseUserInfo, UseClientIntegration, UseRemoteAPIs, CreateAlerts
   BrowseDirectories      False

web.Lists (Bibliotheken)  : OK, 15 Stück
web.Webs                  : Access is denied (0x80070005)
Ordner.SubFolders         : OK, 3 Stück
```

Das Aufzählen von **Unterwebsites** braucht `BrowseDirectories`, und dieses Recht steckt erst ab
„Mitwirken" in der Stufe. Bibliotheken und Ordner sind davon nicht betroffen.

### Der eigentliche Fehler war die Verkettung, nicht das fehlende Recht

`getLibraries().then(() => getSubWebs())` verwarf bei einem Fehlschlag des zweiten Aufrufs auch
das **erfolgreiche Ergebnis des ersten**. Deshalb blieb der Baum leer, obwohl alle 15
Bibliotheken lesbar waren. Die Unterwebsites sind jetzt ein optionaler Zusatz mit `.catch()`;
scheitert der Aufruf, bleiben die Bibliotheken stehen — ohne Warnbalken, denn das Recht fehlt
jedem Leser per Definition und ein Dauerhinweis wäre nur Rauschen.

### Verweigerte REST-Aufrufe kommen als `401` mit **leerem** Rumpf

Das ist der Grund, warum überhaupt „HTTP 401" im Balken stand: Die Fehlerauswertung liest
üblicherweise `error.message.value` aus der Antwort, und dieser Weg lief ins Leere — es blieb der
reine Statuscode-Rückfall. Zu unterscheiden sind also drei Ebenen:

| Was ankommt | Woher | Was angezeigt wird |
|---|---|---|
| JSON mit `error.message.value` | SharePoint-REST bei fachlichen Fehlern | die Meldung des Servers, bereits lokalisiert |
| `401` oder `403`, Rumpf leer | SharePoint-REST bei verweigertem Zugriff | „Dafür fehlen Ihnen die nötigen Berechtigungen." |
| `404` | der Dienst fehlt in der Farm | Hinweis auf die nicht bereitgestellte Farmlösung |
| alles Übrige | — | `HTTP <Code>` als letzter Rückfall |

Der Handler des Dienstes gibt seine Fehler dagegen **auf Englisch** und teilweise mit einem
`code`-Feld zurück. Das ist bewusst so — ein Serverdienst bleibt sprachneutral —, aber das Web
Part reicht `error.message` bisher unverändert durch. Sauber wäre, im Handler durchgängig einen
`code` zu liefern und ihn im Web Part auf einen Ressourcentext abzubilden. Offen.

### Der Löschbefehl wird ohne Löschrecht nicht mehr angeboten

`/_api/web/effectivebasepermissions` liefert `{"High":"…","Low":"…"}`; `DeleteListItems` ist Bit 3
der unteren 32 Bit. Das Ergebnis wird je Website einmal geholt und gemerkt. Lässt es sich nicht
ermitteln, bleibt der Befehl sichtbar — dann endet ein Klick mit der Berechtigungsmeldung, was
verständlicher ist als ein Knopf, der ohne Begründung fehlt.

## Serverrelative Ressourcenverweise der Anwendungsseite (18.08.2026, Dienst 1.0.1.0)

Die Anwendungsseite band ihr Bündel und ihr Stylesheet **serverrelativ** ein:

```html
<link rel="stylesheet" href="/_layouts/15/ReferenceFinder/reference-finder-page.css" />
<script src="/_layouts/15/ReferenceFinder/reference-finder-page.js"></script>
```

Eine mit `/` beginnende Adresse zeigt auf die **Wurzel der Webanwendung**, nicht auf die
Websitesammlung, in der die Seite steht. Drei Lagen, in denen das schiefgehen kann:

1. **Es gibt keine Websitesammlung an der Wurzel.** `https://host/sites/x` kann existieren,
   während `https://host/` ins Leere zeigt. Dann fehlt der Anfrage der Websitekontext.
2. **Die Wurzelwebsitesammlung ist gesperrt oder abweichend berechtigt.** Wer `/sites/x`
   administriert, hat auf `/` unter Umständen keinerlei Rechte.
3. **Hostbenannte Websitesammlungen.** Je nach Zugriffszuordnung könnte die Ressource auf einem
   anderen Hostnamen landen als die Seite selbst.

**Nicht nachgewiesen.** Ob SharePoint statische Dateien unterhalb von `_layouts` tatsächlich
gegen die Rechte an der Wurzelwebsitesammlung prüft, würde eine eigens gebaute Webanwendung ohne
Wurzelwebsitesammlung erfordern. Die Korrektur erfolgte, weil die Kopplung **unnötig** ist —
nicht, weil der Schaden gemessen wäre.

**Behoben** durch seitenrelative Verweise (`href="reference-finder-page.css"`,
`src="reference-finder-page.js"`). Der Browser löst sie gegen die Adresse der Seite auf, also
gegen `<website>/_layouts/15/ReferenceFinder/`. Belegt ist, dass SharePoint `_layouts`-Ressourcen
unter einem Websitepfad ausliefert: derselbe Pfad antwortete im Test mit HTTP 200 und 782 KB.

Die Lehre dahinter gilt allgemein: **Eine Seite unter `_layouts` sollte ihre eigenen Ressourcen
nie serverrelativ adressieren.** Sie weiß nicht, unter welcher Websitesammlung sie gerade
aufgerufen wird — genau das ist ja ihr Zweck.

## Web Part: Bereitstellung hängt an einem Schritt in der Oberfläche

Das Paket ist gültig — beim Probeupload meldete der Katalog `IsValidAppPackage=True`,
`Title=Inhalte und Verweise`, `AppVersion=1.0.0.0`, `AppMetadataLocale=1031` und
`PackageDefaultSkipFeatureDeployment=False`.

**Programmatisch geht es nicht weiter:** `Import-SPAppPackage` scheitert sowohl mit
`-Source ObjectModel` als auch mit `-Source CorporateCatalog` an
„Client Side Solutions cannot be used in this location". Ein Upload über das Objektmodell legt
die Datei zwar ab, löst aber die Verarbeitung nicht aus — in `ClientSideAssets` landet nichts.
Die Verarbeitung hängt am Vertrauensdialog, der nur beim Upload über die Oberfläche erscheint.

**Manuell auszuführen:**

1. `webpart\sharepoint\solution\reference-finder.sppkg` im Browser nach
   `https://<host>/sites/appcatalog` → „Apps für SharePoint" hochladen und im
   Dialog auf **Bereitstellen** klicken.
2. Auf `/sites/dev` und `/sites/publishing` unter „Websiteinhalte" → „Eine App hinzufügen" →
   **Inhalte und Verweise** hinzufügen.
3. Das Web Part auf eine Seite setzen.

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
5. Negativtests: kein `file` → 400; 51 Dateien → 400; `POST` → 405; anonym → 403.
6. Ende zu Ende: verwiesenes Bild → Warnung → Bestätigung → die Datei liegt im **Papierkorb** und
   ist wiederherstellbar. Eine nicht verwiesene Datei wird ohne Warnung gelöscht.

## Offene Kleinigkeiten

- Der Web-Part-Titel lautet derzeit „Inhalte und Verweise" in `solution.name` und in
  `preconfiguredEntries.title`.
- Zeigt der Baum auch **Listen**? In Version 1 nur Bibliotheken.
- Die Symbole fehlen noch: App-Paket **exakt 96×96 Pixel als PNG**, Toolbox-Symbol **40×28**
  im Querformat.
- Der Bericht über defekte Verweise arbeitet clientseitig in Blöcken zu 50. Falls das zu langsam
  ist, wäre ein serverseitiger Modus „Bibliothek prüfen" die Antwort für Version 2.

## Die Testfarm

Entwickelt und geprüft gegen eine SharePoint-Subscription-Edition-Farm mit einer Webanwendung
und fünf Websitesammlungen, darunter eine Teamwebsite (STS#3), eine Veröffentlichungswebsite
(BLANKINTERNET#0, Seitenbibliothek `Seiten` mit Vorlage 850 und `PublishingImages` mit Vorlage
851) und einen App-Katalog. Beide Inhaltswebsites laufen mit LCID 1031.

Die Adressen, Kontennamen und Aufrufe dieser Umgebung stehen in `Testumgebung.local.md`. Die
Datei ist bewusst aus dem Repository ausgeschlossen, damit hier nichts über ein konkretes
Netzwerk steht. Alle Werkzeuge in `service\tools\` erwarten die Adresse deshalb als Parameter.

## Bekannte Fallstricke der Werkzeugkette

- **Reflexion über .NET-Framework-Assemblys** geht nur mit Windows PowerShell 5.1.
  PowerShell 7 wirft „ReflectionOnly loading is not supported on this platform". Dabei eine
  Skriptdatei übergeben, nicht `-Command "…"`, sonst frisst die äußere Shell die `$_`.
- **Fabric React 5.21 kennt kein `onLinkExpandClick`** am `Nav`, nur `onLinkClick`. Auswahl,
  Nachladen und Aufklappen müssen deshalb alle über `onLinkClick` laufen.
- Der SPFx-Generator schreibt `skipFeatureDeployment` als **Zeichenkette** `"false"`. Das muss
  ein boolesches `false` werden, sonst scheitert die Schemaprüfung beim Build.
- Alle Node-Befehle über `fnm exec --using=8.17.0 -- npm.cmd …` beziehungsweise `gulp.cmd`
  ausführen. Unter Windows ist die Endung `.cmd` zwingend.
- PowerShell 5.1 liest `.ps1` **ohne BOM als ANSI**. Skripte mit Umlauten müssen als UTF-8
  **mit** BOM gespeichert sein.
- **HTTP-Tests gehören auf den Host, nicht in die VM.** Aus einer PowerShell-Direct-Sitzung
  heraus scheitert jeder Webaufruf am fehlenden Netzwerktoken (Doppelsprung). Vom Host aus mit
  `-Credential $cred -SkipCertificateCheck` funktioniert es.
- **Lange `Invoke-Command`-Aufrufe werden abgebrochen** (`^C`). Kleine Befehle absetzen und bei
  Bedarf ein ausdrückliches Zeitlimit mitgeben.
- `Add-PSSnapin Microsoft.SharePoint.PowerShell` wirft in einer bereits genutzten Sitzung
  „An item with the same key has already been added" und setzt den Exitcode auf 1. Harmlos, aber
  mit `-ErrorAction SilentlyContinue | Out-Null` unterdrücken, sonst sieht jeder Aufruf nach
  Fehler aus.
