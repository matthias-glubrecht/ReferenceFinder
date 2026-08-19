# Interesting Facts

Nachgemessenes Wissen aus diesem Projekt. Alles hier ist **an einer laufenden Farm oder am
Quelltext belegt**, nicht vermutet. Anders als `PLAN.md` veraltet diese Datei nicht — sie wächst
nur an.

Was hier hineingehört: Befunde, widerlegte Annahmen, Fallstricke. Was nicht: der Stand des
Projekts, offene Aufgaben, Absichtserklärungen. Die stehen in `PLAN.md`.

---

## SharePoint-Objektmodell

### `SPLink` hat genau sieben Eigenschaften

Per Reflexion über `Microsoft.SharePoint.dll` 16.0.0.0 nachgewiesen: `IsBroken`, `IsInternal`,
`IsToFolder`, `ServerRelativeUrl`, `Url`, `UrlParameter`, `WebId`. **Kein** `ItemId`, `ListId`,
`SiteId` oder `Type` — die MSDN-Liste von 2010 ist abgeschnitten und legt das Gegenteil nahe.
Listen- und Elementangaben müssen deshalb über das Auflösen der verweisenden Datei ermittelt
werden.

`SPLinkCollection` erbt von `SPBaseCollection`, bietet `Count` und einen `Int32`-Indexer und ist
mit `foreach` durchlaufbar. `SPListItem` besitzt ebenfalls `BackwardLinks` und `ForwardLinks`.

### `SPFile.Exists` liefert bei fehlender Berechtigung `False` — ohne Ausnahme

Ohne `HttpContext`, also in PowerShell, meldet `SPFile.Exists` für eine gesperrte Datei
kommentarlos `False`. Wer daraus „Datei existiert nicht" schließt, verwirft gesperrte Verweise
stillschweigend — für ein Werkzeug, das vor dem Löschen warnen soll, der gefährlichste denkbare
Fehler.

**Unterscheidung ohne Rechteerhöhung** über `SPLink.IsBroken`, das aus der Verweistabelle stammt
und benutzerunabhängig ist:

| `Exists` | `IsBroken` | Bedeutung |
|---|---|---|
| `False` | `False` | Datei existiert, ist nur gesperrt → zählen |
| `False` | `True` | wirklich veralteter Eintrag → still verwerfen |

### Im Webkontext verhält sich SharePoint völlig anders als in PowerShell

Bei fehlender Berechtigung versucht SharePoint, die **gesamte Anfrage** auf die
Zugriffsverweigert-Seite umzuleiten:

```
System.IO.FileNotFoundException
  at SPUtility.RedirectToAccessDeniedPage(HttpContext context)
System.Threading.ThreadAbortException: Thread was being aborted.
  at Microsoft.SharePoint.SPFile.get_Exists()
```

Der dabei ausgelöste `ThreadAbortException` **lässt sich nicht abfangen** — er wird nach jedem
`catch` automatisch erneut ausgelöst. Ergebnis: HTTP 500.

**Abhilfe:** `SPSecurity.CatchAccessDeniedException = false` um die Verarbeitung herum, im
`finally` zurücksetzen. Dann kommt statt der Umleitung eine normale
`UnauthorizedAccessException`.

> Ein PowerShell-Versuch mit `SPUserToken` bildet den Webkontext **nicht** ab.
> Berechtigungsverhalten muss über HTTP geprüft werden.

### `SPFile.ModifiedBy` wirft, wenn das Konto nicht mehr auflöst

```
Microsoft.SharePoint.SPException: Der Benutzer kann nicht gefunden werden.
  bei Microsoft.SharePoint.SPUserCollection.get_Item(String loginName)
  bei Microsoft.SharePoint.SPFile.get_ModifiedBy()
```

`ModifiedBy` ist kein gespeicherter Text, sondern ein **Nachschlagen** des Anmeldenamens in der
Benutzersammlung. `SPUserCollection.get_Item` ist ein Indexer und kennt kein „nicht gefunden" —
er liefert oder wirft. Auslöser: gelöschte Verzeichniskonten, geänderte Claims-Kodierung nach
einer Migration, unvollständige Benutzerinformationsliste nach einer Wiederherstellung.

Eine einzige verwaiste Bearbeiterangabe auf **einer** verweisenden Seite kippte so die ganze
Anfrage in den Sammelfang → HTTP 500. `SPException` wird von keinem naheliegenden `catch`-Zweig
erfasst.

Das Feld `Editor` des Listenelements trägt den Anzeigenamen dagegen als Text bei sich
(`SPFieldUserValue.LookupValue`) und kommt ohne Nachschlagen aus — taugt also als Rückfall,
solange die Benutzerinformationsliste den Eintrag noch führt.

### Listenelemente erscheinen als `<ID>_.000`, nicht als `DispForm.aspx?ID=`

Ein Bild im Rich-Text-Feld eines Listenelements steht in der Verweistabelle als
`/sites/dev/Lists/<Liste>/1_.000`. Ein Filter auf `.aspx` verschluckt es.

`GetFile('…/1_.000')` löst auf (`Exists=True`), aber `InDocumentLibrary` ist **`False`**.
`SPFile.Item` liefert trotzdem ID, Titel und Liste — die Anreicherung darf deshalb **nicht** über
`InDocumentLibrary` gehen.

### Weitere Befunde zur Verweistabelle

- **Wikiseiten, Publishing-Seiten und moderne Seiten werden alle erfasst.** Publishing:
  Bibliotheksvorlage 850, der Ordner heißt auf einer deutschen Website `Seiten`.
- **`IsBroken` funktioniert** zuverlässig.
- **Mehrfachverweise erzeugen mehrere Zeilen.** Ein `<img src>` und ein `<a href>` auf dieselbe
  Datei ergeben zwei `SPLink`-Einträge — Gruppieren nach `OccurrenceCount` ist also nötig.
- **`WebId` ist `Guid.Empty`** bei nicht-internen **und** bei defekten Verweisen.
- **Publishing-Seiten schleppen Infrastrukturverweise mit**: `~TemplatePageUrl`,
  `~masterurl/custom.master`, `_catalogs/masterpage/PageFromDocLayout.aspx`. Alle mit
  `IsBroken=False`, sie stören den Bericht über defekte Verweise also nicht.
- **Die Stammwebsitesammlung hat `ServerRelativeUrl == "/"`.** Ein Präfixvergleich lautet damit
  faktisch „beginnt mit `/`" und trifft auf jede URL zu. Verwaltete Pfade wie `/sites/…` sind aber
  eigene Websitesammlungen — sie müssen über `site.WebApplication.Prefixes` ausgeschlossen werden.

### Bearbeitungsadressen

| Art | Adresse | Trägt |
|---|---|---|
| Publishing-Seite (850) | `?ControlMode=Edit&DisplayMode=Design` | ja |
| Listenelement | `EditForm.aspx?ID=<id>` | ja |
| **Wikiseite (119)** | — | **nein** |

**Wikiseiten lassen sich nicht per URL in den Bearbeitungsmodus bringen.** `?ControlMode=Edit`
führt nur auf die Seite selbst; von dort muss der Redakteur umschalten. Kein Kniff bekannt.

### Die Berechtigungsstufe „Lesen" enthält `BrowseDirectories` nicht

Am Server mit dem Token eines Lesers nachgemessen:

```
web.Lists (Bibliotheken)  : OK, 15 Stück
web.Webs                  : Access is denied (0x80070005)
Ordner.SubFolders         : OK, 3 Stück
```

Das Aufzählen von **Unterwebsites** braucht `BrowseDirectories`, und das steckt erst ab
„Mitwirken" in der Stufe. Bibliotheken und Ordner sind nicht betroffen. Wer beides in einer
Promise-Kette holt, muss den zweiten Aufruf optional machen — sonst verwirft ein Fehlschlag auch
das erfolgreiche Ergebnis des ersten.

### Testseiten richtig anlegen

`$folder.Files.Add($url, [Microsoft.SharePoint.SPTemplateFileType]::WikiPage)`. Ein
`AddTemplateFile` gibt es **nicht**. Enum-Werte: `StandardPage, WikiPage, FormPage,
ClientSidePage, Invalid`.

Was nicht funktioniert: eine leere `.aspx` mit `WikiField` (Verweistabelle wird gefüllt, die Seite
rendert nichts) und `Home.aspx` als Vorlage kopieren (das ist eine **moderne** Seite; ohne
`ClientSideApplicationId` und `CanvasContent1` kommt `NoComponentId`).

---

## SharePoint-REST

### SP2019 spricht OData 3.0 — `SPHttpClient` sendet 4.0

`SPHttpClient.configurations.v1` setzt von sich aus `OData-Version: 4.0`. Die REST-Schnittstelle
von SharePoint 2019 lehnt das mit **HTTP 406** ab.

Die Fehlermeldung führt in die Irre: „Die HTTP-Kopfzeile ACCEPT fehlt oder ihr Wert ist ungültig."
Schuld ist nicht Accept, sondern die Kombination — unter OData 4 hieße es `odata.metadata=none`
statt `odata=nometadata`. Gegenprobe mit identischem Accept: `4.0` → 406, `3.0` → 200, ohne Header
→ 200.

**Abhilfe:** `'odata-version': '3.0'` mitgeben. Ein **leerer** Wert geht nicht — den prüft
`SPHttpClient` und wirft noch vor dem Absenden. Auf SharePoint Online fällt das nie auf, deshalb
steht es in keiner SPFx-Anleitung.

### Verweigerte REST-Aufrufe kommen als `401` mit leerem Rumpf

Die übliche Fehlerauswertung liest `error.message.value` und läuft dann ins Leere. Drei Ebenen
sind zu unterscheiden:

| Was ankommt | Woher | Was anzuzeigen ist |
|---|---|---|
| JSON mit `error.message.value` | SharePoint-REST bei fachlichen Fehlern | die Meldung des Servers, bereits lokalisiert |
| `401`/`403`, Rumpf leer | SharePoint-REST bei verweigertem Zugriff | Hinweis auf fehlende Berechtigungen |
| `404` | der Dienst fehlt in der Farm | Hinweis auf die nicht bereitgestellte Farmlösung |
| alles Übrige | — | `HTTP <Code>` als letzter Rückfall |

### Dateisammlungen: `$skip` ja, Gesamtzahl nein

An der Farm gemessen für `getfolderbyserverrelativeurl(…)/files`:

| Weg | Ergebnis |
|---|---|
| `$skip` | **funktioniert** — ohne: Düsseldorf/Essen/Frankfurt, mit `$skip=3`: Göttingen/Hannover/Jena |
| `$inlinecount=allpages` | **unbrauchbar** — meldet die Zeilen der Seite, nicht die Gesamtzahl (`3` bei `$top=3` in einem Ordner mit 16 Dateien) |
| `/Files/$count` | **gibt es nicht** — 404, `ResourceNotFoundException` |
| `Folder.ItemCount` | billig, aber zählt Dateien **plus** Unterordner: `18` bei 16 Dateien und den Ordnern Willi, Otto, Forms. Die naheliegende Subtraktion 18 − 3 = 15 ist **falsch**, weil `ItemCount` das versteckte `Forms` nicht mitzählt, `/folders` es aber liefert. |

Wer wissen will, ob es mehr Dateien gibt, fordert deshalb `$top = Grenze + 1` an: Kommt die
Extrazeile zurück, gibt es weitere. Kostet keinen zusätzlichen Aufruf und ist immer korrekt.

### Effektive Rechte abfragen: `DeleteListItems` ist Bit 3 der unteren 32 Bit

`/_api/web/effectivebasepermissions` liefert `{"High":"…","Low":"…"}` — zwei Zeichenketten, weil
JavaScript 64 Bit nicht genau darstellt. `DeleteListItems` steckt in Bit 3 des unteren Wortes.

### Die Abfragezeichenfolge ist bei 2048 Byte zu Ende — und SharePoint antwortet mit 404

Rund 50 prozentkodierte serverrelative Pfade ergeben etwa 6000 Zeichen. Die IIS-Anfragefilterung
(`requestLimits/@maxQueryString`, Standard 2048) beantwortet das mit **HTTP 404** — der Handler
läuft dabei nie an. Nachgemessen: 5934 Zeichen ergaben 404.

Ein Client, der 404 als „Dienst nicht bereitgestellt" deutet, meldet dann etwas grundfalsches.
**Listen von Werten gehören in den Anfragerumpf, nicht in die URL.**

---

## Der ReferenceFinder-Dienst

### `MethodNotAllowed` ist über HTTP nicht beobachtbar

An der Farm gemessen:

| Verfahren | Antwort |
|---|---|
| `PUT`, `DELETE` | 405 von **IIS**, Rumpf leer, Kopfzeile `Allow: GET,HEAD,OPTIONS,TRACE` — die `.ashx`-Zuordnung greift gar nicht |
| `HEAD` | erreicht den Handler, aber eine HEAD-Antwort trägt per Definition **keinen Rumpf** |

Der Zweig im Handler bleibt als Sicherheitsnetz für abweichend eingerichtete Handlerzuordnungen,
ein Client bekommt den Code aber nie zu sehen.

### `SPRequestGuid` liegt jeder Antwort bei

Auch bei Fehlerantworten des eigenen Handlers, zusammen mit `request-id` (gleicher Wert). Ein
Client kann die Korrelations-ID also aus den Antwortkopfzeilen lesen und anzeigen, ohne dass der
Dienst etwas dafür tun müsste — nützlich genau dort, wo die Meldung absichtlich nichtssagend
bleiben muss.

---

## Fabric React 5.21

### `position: sticky` in einer `DetailsList` — zwei Hürden

**Erstens: die Liste wird selbst zum Scrollkasten.** `DetailsList` hat den Vorgabewert
`constrainMode: ConstrainMode.horizontalConstrained`, und der setzt
`.ms-DetailsList { overflow-x: auto; overflow-y: visible }`. Nach der CSS-Spezifikation gilt:
Sobald eine Achse nicht `visible` ist, behandelt der Browser die andere ebenfalls als `auto`. Ein
klebendes Element klebt aber immer am **nächstgelegenen scrollenden Vorfahren**.

**Zweitens — und das war die eigentliche Ursache: der Kopf hat keinen Weg.** Der Aufbau lautet:

```
<div class="ms-DetailsList">
  <div role="grid">
    <div role="presentation">   ← Hülle NUR um den Kopf, ohne Klasse
      <div class="ms-DetailsHeader">
    <div role="presentation">   ← Hülle um die Zeilen
```

Ein klebendes Element darf sich nur innerhalb seines eigenen Umgebungsblocks bewegen. Der Kopf
sitzt allein in einer Hülle, die genauso hoch ist wie er — die Regel greift, wirkt aber ins Leere.

Beides zusammen ergibt:

```scss
.listScroll {
  overflow: auto;
  max-height: …;

  :global(.ms-DetailsList) { overflow: visible; }

  :global([role='grid']) > :global([role='presentation']:first-child) {
    position: sticky;
    top: 0;
    z-index: 1;
    background: #fff;   // Pflicht, sonst scheinen die Zeilen durch
  }
}
```

### Weitere Eigenheiten

- Fabric 5.21 kennt **weder `ScrollablePane` noch `Sticky`** — die kamen erst mit Version 6.
- Neben den gehashten Klassen (`root_836bd0f3`) gibt Fabric **auch** die stabilen Namen
  `ms-DetailsList`, `ms-DetailsHeader`, `ms-DetailsHeader-cell` aus. Als Selektor benutzbar, in
  SPFx-SCSS-Modulen über `:global(…)`. Die Kopf-**Hülle** hat allerdings gar keine Klasse.
- **`Nav` kennt kein `onLinkExpandClick`**, nur `onLinkClick`. Auswahl, Nachladen und Aufklappen
  müssen deshalb alle darüber laufen.
- **`BaseButton` setzt bei Nicht-Anker-Schaltflächen von sich aus `type: 'button'`.** Die
  Postback-Falle im ASP.NET-Formular greift dort also nicht — ein `preventDefault` erübrigt sich.
  Nötig bleibt es bei Einträgen der `CommandBar` und bei `Link` ohne `href`: Die rendern als
  `<button>` **ohne** `type`, und dort gilt der Standardwert `submit`.
- **`DetailsList` virtualisiert die Zeilen.** Was beim Scrollen wie Nachladen aussieht, ist
  reines Rendern — die Daten liegen längst vollständig im Speicher.

---

## SPFx 1.4.1

### Themenplatzhalter überleben den Weg auf eine Layouts-Seite nicht

Die von SPFx erzeugte CSS enthält Platzhalter der Form
`"[theme:neutralLight, default: #eaeaea]"`. Im Web Part löst sie das Ladeprogramm auf. Eine
Layouts-Seite bindet dieselbe Datei aber unverändert per `<link>` ein — dort ist der Platzhalter
**ungültiges CSS**, und der Browser verwirft die ganze Deklaration stillschweigend.

`webpart\pagehost\build.ps1` schreibt beim Kopieren deshalb auf den Vorgabewert zurück:

```powershell
[regex]::Replace($css, '"\[theme:[^,\]]+,\s*default:\s*([^\]]+)\]"', '$1')
```

### Die Klassennamen tragen einen Hash aus dem Baulauf

Ändert sich das SCSS, ändert sich der Hash — und damit die Klassennamen **im Bündel wie im
Stylesheet**. Beide müssen also aus demselben Lauf stammen. Praktischer Nebeneffekt: Der Hash ist
ein kostenloser Beweis dafür, welcher Stand tatsächlich ausgeliefert wird.

### Weitere Eigenheiten

- Der SPFx-Generator schreibt `skipFeatureDeployment` als **Zeichenkette** `"false"`. Das muss ein
  boolesches `false` werden, sonst scheitert die Schemaprüfung beim Build.
- `solution.name` in `config/package-solution.json` landet als `Name`-Attribut im App-Manifest und
  wird gegen ein Schema-Muster geprüft. **Umlaute lassen den Upload scheitern.**
  `solution.title` und `preconfiguredEntries.title` dürfen dagegen welche tragen.
- SPFx 1.4.1 löst die Oberflächensprache auf SharePoint 2019 nicht zuverlässig auf und fällt auf
  `en-us` zurück. Deshalb ist `de-de` in `config/config.json` fest verdrahtet.

---

## Bereitstellung

### `DeploymentSucceeded` beweist nicht, dass der Client die neue Datei bekommt

Nach `Update-SPSolution` lag die neue `reference-finder-page.css` mit frischem Zeitstempel im
Hive — und es gab **nur diese eine Kopie**. Über HTTP kam trotzdem weiter die alte Fassung.

Weder ein Cachebrecher in der Abfragezeichenfolge noch `Cache-Control: no-cache` helfen: Es ist
kein Browser- und kein http.sys-Zwischenspeicher, sondern der **prozessinterne** Zwischenspeicher
von SharePoint für statische `_layouts`-Dateien. Erst ein `iisreset` beziehungsweise das
Wiederverwenden des Anwendungspools gibt sie frei.

**Immer den ausgelieferten Inhalt prüfen, nicht den Zeitstempel auf der Platte.**

### Bei zwei Artefakten entscheidet die Reihenfolge, wer noch mit wem sprechen kann

WSP und `.sppkg` werden getrennt bereitgestellt. Bei der POST-Umstellung galt:

- **WSP zuerst** → alter Client sendet GET, der neue Dienst kann GET weiterhin: alles läuft.
- **sppkg zuerst** → neuer Client sendet nur POST, der alte Dienst antwortet **405**: nichts läuft.

Die Reihenfolge nicht an der Datenform festmachen, sondern daran, **welche Kombination überhaupt
noch miteinander sprechen kann**.

### Weitere Eigenheiten

- `Install-SPSolution` reiht nur einen Zeitgeberauftrag ein. Er läuft erst nach
  `Start-SPAdminJob -Confirm:$false`. Ohne das bleibt `Deployed=False` bei `JobExists=True`.
- `Update-SPSolution` kann einer bestehenden Lösung **keine neuen Features und keine neuen
  RootFiles** hinzufügen. Es meldet Erfolg, und die Datei fehlt trotzdem.
- Das `.sppkg` geht **mit PnP** in den App-Katalog, eine Oberfläche braucht es nicht:
  `Connect-PnPOnline -Url <AppCatalogUrl> -Credentials $cred`, dann
  `Add-PnPApp -Path <datei>.sppkg -Publish -Overwrite -ErrorAction Stop`. On premises ist das
  `SharePointPnPPowerShell2019` unter Windows PowerShell 5.1, für SharePoint Online das aktuelle
  `PnP.PowerShell` unter pwsh 7.
  **`-SkipFeatureDeployment` ist dabei keine Formsache, sondern eine Reichweitenentscheidung**:
  Es stellt die App sofort in der ganzen Webanwendung bereit. Nur setzen, wenn das gewollt ist.
- Was dagegen **nicht** funktioniert: `Import-SPAppPackage` scheitert mit `-Source ObjectModel`
  **und** `-Source CorporateCatalog` an „Client Side Solutions cannot be used in this location",
  und ein roher Upload über das Objektmodell legt die Datei zwar ab, löst die Verarbeitung aber
  nicht aus. Aus diesen beiden Befunden entstand die verbreitete Fehlannahme, es gehe nur
  über den Browser.
- **Eine Seite unter `_layouts` darf ihre eigenen Ressourcen nie serverrelativ adressieren.** Ein
  mit `/` beginnender Pfad zeigt auf die Wurzel der Webanwendung, nicht auf die Websitesammlung,
  unter der die Seite aufgerufen wurde — und dort muss es nicht einmal eine Websitesammlung geben.
  Seitenrelativ (`href="reference-finder-page.css"`) löst der Browser gegen die Adresse der Seite
  auf, also richtig.
  **Ehrlichkeitshalber: der Schaden ist nicht nachgemessen.** Ob SharePoint statische Dateien
  unterhalb von `_layouts` tatsächlich gegen die Rechte an der Wurzelwebsitesammlung prüft, würde
  eine eigens gebaute Webanwendung ohne Wurzelwebsitesammlung erfordern. Die Korrektur erfolgte,
  weil die Kopplung **unnötig** ist. Belegt ist nur, dass `_layouts`-Ressourcen unter einem
  Websitepfad ausgeliefert werden.

---

## Werkzeugkette

- **Reflexion über .NET-Framework-Assemblys** geht nur mit Windows PowerShell 5.1. PowerShell 7
  wirft „ReflectionOnly loading is not supported on this platform". Dabei eine Skriptdatei
  übergeben, nicht `-Command "…"`, sonst frisst die äußere Shell die `$_`.
- Alle Node-Befehle über `fnm exec --using=8.17.0 -- npm.cmd …` beziehungsweise `gulp.cmd`.
  Unter Windows ist die Endung `.cmd` zwingend.
- PowerShell 5.1 liest `.ps1` **ohne BOM als ANSI**. Skripte mit Umlauten müssen als UTF-8
  **mit** BOM gespeichert sein.
- **HTTP-Tests gehören auf den Host, nicht in die VM.** Aus einer PowerShell-Direct-Sitzung
  heraus scheitert jeder Webaufruf am fehlenden Netzwerktoken (Doppelsprung).
- `Add-PSSnapin Microsoft.SharePoint.PowerShell` wirft in einer bereits genutzten Sitzung „An item
  with the same key has already been added" und setzt den Exitcode auf 1. Harmlos, aber mit
  `-ErrorAction SilentlyContinue | Out-Null` unterdrücken.
- **`gulp clean` vor einem Release ist Pflicht.** `temp\deploy` sammelt die Bündel aller bisherigen
  Bauläufe, und `package-solution` packt den ganzen Ordner. Ohne Clean wuchs das `.sppkg` in einer
  Arbeitssitzung von 102 KB auf über 2 MB — mit sechsundzwanzig veralteten Bündeldateien darin.

---

## Der Signaturschlüssel

`service\ReferenceFinder.snk` liegt **bewusst im Repository**. Ein Strong-Name-Schlüssel ist kein
Sicherheitsmerkmal: Er stiftet Identität, nicht Authentizität, und lässt sich von jedem entfernen
oder ersetzen. Er ist näher an einer GUID als an einem Kennwort.

Sein öffentliches Token steht dafür fest in der `@ WebHandler`-Direktive der `FindReferences.ashx`
und adressiert die Assembly im globalen Assemblycache — der ist über Name, Version, Kultur und
Token zugleich indiziert. Ein neuer Schlüssel ergäbe ein anderes Token, damit eine andere
Assembly-Identität, einen zweiten Eintrag im Cache und eine `.ashx`, die ins Leere zeigt.

**Ohne diese Datei lässt sich nie wieder ein kompatibles Update bauen.** Aus demselben Grund
bleibt die `AssemblyVersion` dauerhaft `1.0.0.0`; gezählt wird bei Bedarf die
`AssemblyFileVersion`.
