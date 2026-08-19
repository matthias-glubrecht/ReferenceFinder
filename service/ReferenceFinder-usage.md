# ReferenceFinder — Verweise zu einer Datei abfragen

Diese Datei beschreibt, wie ein Client den ReferenceFinder-Dienst aufruft. Sie kann in ein
anderes Projekt kopiert werden, damit dessen Werkzeuge den Vertrag kennen.

> Der Dienst ist ein **nur lesender** Handler im ISAPI-Ordner (`_vti_bin`) und wird farmweit
> bereitgestellt. Er liest SharePoints Verweistabelle (`SPFile.BackwardLinks` und
> `ForwardLinks`) **als der aufrufende Benutzer**. Ein Gegenstück in REST oder CSOM gibt es
> nicht — deshalb überhaupt ein Farmdienst.

## Endpunkt

```
https://<host>/sites/<website>/_vti_bin/ReferenceFinder/FindReferences.ashx
```

**Der Endpunkt muss unter der Websitesammlung aufgerufen werden, welche die Datei enthält.**
Der Dienst entnimmt die Websitesammlung der aufgerufenen URL. In SPFx also:

```ts
const endpoint = `${this.context.pageContext.site.absoluteUrl}/_vti_bin/ReferenceFinder/FindReferences.ashx`;
```

**Nicht** `location.origin` verwenden — das zeigt auf die Stammwebsitesammlung, und der Dienst
weist die Anfrage dann mit `400` ab.

Windows- beziehungsweise Claims-Anmeldung, Anmeldeinformationen mitsenden. Kein Anfragedigest
nötig, da nichts geschrieben wird.

### `GET` oder `POST`

Beide Verfahren nehmen dieselben Werte entgegen, prüfen sie gleich und liefern dieselben
Fehlercodes. Der Unterschied ist nur, wo die Werte stehen.

| | Werte stehen in | Wofür |
|---|---|---|
| `GET` | Abfragezeichenfolge | Einzelabfragen, Handproben in der Adresszeile des Browsers |
| `POST` | JSON-Rumpf | **Listen von Dateien** — der Regelfall für Programme |

**Für mehrere Dateien ist `POST` Pflicht, nicht Geschmackssache.** Rund 50 serverrelative Pfade
ergeben etwa 6000 Zeichen. Die IIS-Anfragefilterung lässt standardmäßig 2048 Byte zu und
beantwortet alles darüber mit **HTTP 404** — der Handler läuft dabei nie an. Wer daraus
„Dienst nicht bereitgestellt" schließt, sucht den Fehler an der falschen Stelle.

```json
POST .../FindReferences.ashx
Content-Type: application/json

{
  "files": ["/sites/x/Bilder/logo.png", "/sites/x/Bilder/kopf.png"],
  "direction": "backward",
  "pagesOnly": true,
  "rowlimit": 5000
}
```

Nur `files` ist Pflicht. Weggelassene Felder behalten ihre Vorgabe. Die Feldnamen entsprechen
den Parameternamen unten, lediglich `file` heißt im Rumpf `files` und ist ein Feld.

## Parameter

| Parameter | Pflicht | Beschreibung |
|---|---|---|
| `file` (`files` im Rumpf) | ja | Serverrelative URL (`/sites/x/Bilder/logo.png`) oder absolute URL. **Wiederholbar**, 1 bis 50 pro Anfrage. Muss in der aufgerufenen Websitesammlung liegen. |
| `direction` | nein | `backward` (Vorgabe), `forward` oder `both`. |
| `pagesOnly` | nein | Vorgabe `true`. Beschränkt **Backward**-Treffer auf Seiten und Listenelemente. Gilt nie für Forward Links. |
| `rowlimit` | nein | Höchstzahl Zeilen je Ziel und Richtung. Vorgabe und Obergrenze `5000`. |

### Warum höchstens 50 Dateien

Die Grenze schützt **Laufzeit und Antwortgröße je Anfrage**, nicht die Länge der URL. Der
Dienst muss jede gefundene Verweiszeile einzeln als aufrufender Benutzer auflösen, weil die
Verweistabelle selbst nicht rechtegefiltert ist. Zusammen mit `rowlimit` ergibt das rechnerisch
bis zu 50 × 5000 × 2 Richtungen Zeilen in einer einzigen Antwort — dafür ist weder die Farm
noch der Client ausgelegt.

**Größere Mengen also clientseitig in Blöcke zu 50 zerlegen** und nacheinander abfragen. Die
Antwortblöcke kommen in der Reihenfolge der Anfrage zurück und lassen sich einfach aneinander
hängen.

### Zu `pagesOnly`

Mit `true` werden nur Treffer geliefert, die auf `.aspx` oder auf `_.000` enden — also Seiten
**und Listenelemente**. Letztere führt die Verweistabelle als Pseudodokument `<ID>_.000`; ein
reiner `.aspx`-Filter würde sie verschlucken. Mit `false` kommt alles zurück, auch Masterseiten,
Stylesheets und Seitenlayouts.

## Antwort

Ein Block **je angefragter Datei, in der Reihenfolge der Anfrage**:

```json
{
  "value": [
    {
      "target": {
        "ServerRelativeUrl": "/sites/publishing/PublishingImages/logo.png",
        "Url": "https://host/sites/publishing/PublishingImages/logo.png",
        "Name": "logo.png",
        "Title": "logo.png",
        "UniqueId": "…",
        "WebUrl": "https://host/sites/publishing",
        "WebTitle": "Publishing",
        "ListTitle": "PublishingImages",
        "Exists": true
      },
      "backward": {
        "value": [ /* siehe unten */ ],
        "totalLinkCount": 2,
        "trimmedCount": 0,
        "truncated": false
      },
      "error": null
    }
  ]
}
```

- `backward` beziehungsweise `forward` sind nur vorhanden, wenn die jeweilige Richtung angefragt
  wurde.
- `totalLinkCount` ist die Zahl der **Rohverweise** vor Gruppierung und Filterung.
- `trimmedCount` zählt **Seiten beziehungsweise Elemente**, die verworfen wurden, weil der
  Aufrufer sie nicht lesen darf — nicht die Rohverweise. Verweist eine gesperrte Seite zweimal
  auf die Datei, steht dort trotzdem `1`.
- **`error` steht je Ziel.** Eine nicht gefundene Datei lässt die übrigen Blöcke unberührt; die
  Anfrage bleibt `200`.

### Eine Zeile

```json
{
  "ServerRelativeUrl": "/sites/dev/Lists/Meldungen/1_.000",
  "Url": "https://host/sites/dev/Lists/Meldungen/DispForm.aspx?ID=1",
  "EditUrl": "https://host/sites/dev/Lists/Meldungen/EditForm.aspx?ID=1",
  "Kind": "listItem",
  "Title": "Wichtige Meldung",
  "Name": "1_.000",
  "OccurrenceCount": 1,
  "Resolved": true,
  "WebId": "…", "WebUrl": "…", "WebTitle": "…",
  "ListId": "…", "ListTitle": "Meldungen", "ListUrl": "…", "ListTemplate": 100,
  "ItemId": 1,
  "TimeLastModified": "2026-08-11T13:24:00Z",
  "UIVersionLabel": "1.0",
  "Level": "Published",
  "ModifiedBy": { "Id": 12, "LoginName": "i:0#.w|beispiel\\benutzer", "Title": "…", "Email": "…" },
  "Links": [ /* Rohdaten, siehe unten */ ]
}
```

| Feld | Bedeutung |
|---|---|
| `Kind` | `page`, `listItem` oder `file`. Steuert die Darstellung. |
| `Url` | Anzeigeadresse. Bei Listenelementen bereits auf `DispForm.aspx?ID=` umgebogen. |
| `EditUrl` | Bearbeitungsadresse, sonst `null`. Publishing-Seiten und Listenelemente haben eine. |
| `OccurrenceCount` | Wie oft diese Seite auf die Datei verweist. Ein `<img>` **und** ein `<a>` ergeben 2. |
| `Resolved` | `false`, wenn nur Rohdaten vorliegen — etwa bei externen Zielen. Dann sind die Anreicherungsfelder leer. |

### Rohdaten je Fundstelle

`Links` enthält die unveränderten Werte aus der Verweistabelle. Mehr als diese sieben Felder
bietet `SPLink` nicht — es gibt insbesondere **kein** `ItemId` oder `ListId`:

```json
{
  "Url": "https://host/sites/dev/SitePages/Start.aspx",
  "ServerRelativeUrl": "/sites/dev/SitePages/Start.aspx",
  "UrlParameter": "",
  "IsBroken": false,
  "IsInternal": true,
  "IsToFolder": false,
  "WebId": "5696dc84-4a89-46d3-b3e5-009c57e0abd1"
}
```

`WebId` ist `00000000-0000-0000-0000-000000000000`, wenn der Verweis nicht websiteintern **oder**
defekt ist.

## Fehler

Auf Anfrageebene — **dasselbe Objekt wie ein Zielfehler:**

```json
{ "error": { "code": "Kennung", "message": "English description", "value": "auslösender Wert" } }
```

`value` ist optional und nennt den auslösenden Wert, meist die beanstandete Datei-URL. Bei bis
zu 50 Zielen je Anfrage ist ein Parameterfehler ohne diese Angabe nicht zuzuordnen.

> **Vertragsbruch gegenüber älteren Fassungen.** Vorher war `error` eine Zeichenkette und `code`
> stand daneben: `{ "error": "...", "code": "..." }`. Clients, die `error` als Text ausgeben,
> zeigen jetzt `[object Object]`. Sie müssen angepasst werden.

**Die Meldungstexte sind englisch und dienen der Diagnose.** Ein Client soll den `code`
auswerten und selbst lokalisieren; der Dienst kennt die Oberflächensprache nicht. Bei einem
unbekannten Code ist der englische Text der sinnvollste Rückfall.

| Code | Status | Wann |
|---|---|---|
| `MethodNotAllowed` | `405` | Anderes Verfahren als `GET` oder `POST` — siehe Hinweis unten |
| `NoSharePointContext` | `500` | Kein gültiger SharePoint-Kontext — Bereitstellung prüfen |
| `AnonymousDenied` | `403` | Aufrufer nicht ermittelbar |
| `MissingFileParameter` | `400` | Kein `file` beziehungsweise leeres `files` |
| `TooManyFileParameters` | `400` | Mehr als 50 Ziele |
| `EmptyFileParameter` | `400` | Einzelner Wert ist leer |
| `InvalidFileParameter` | `400` | Weder absolute HTTP(S)- noch serverrelative URL |
| `FileOutsideSiteCollection` | `400` | Datei liegt nicht in der aufgerufenen Websitesammlung |
| `InvalidDirectionParameter` | `400` | Ungültiger `direction`-Wert |
| `InvalidPagesOnlyParameter` | `400` | Ungültiger `pagesOnly`-Wert |
| `InvalidRowLimitParameter` | `400` | `rowlimit` ist keine positive Ganzzahl |
| `EmptyRequestBody` | `400` | `POST` ohne Rumpf |
| `MalformedRequestBody` | `400` | Rumpf ist kein gültiges JSON-Objekt |
| `InvalidRequest` | `400` | Sonstiger Anfragefehler; Einzelheiten stehen im ULS-Protokoll |
| `AccessDenied` | `403` | Zugriff verweigert |
| `NotFound` | `404` | Web oder Datei nicht gefunden |
| `UnexpectedError` | `500` | Unerwarteter Fehler, Einzelheiten stehen im ULS-Protokoll |

Je Ziel können bei `200` die Codes `NotFound`, `AccessDenied` und `UnexpectedError` auftreten.
`UnexpectedError` je Ziel bedeutet: Die Verweise dieser einen Datei ließen sich nicht lesen, die
übrigen Blöcke der Anfrage sind gültig. Einzelheiten stehen im ULS-Protokoll.

> **`MethodNotAllowed` bekommt ein Client in der Praxis nie zu sehen** (am 18.08.2026 gemessen).
> `PUT` und `DELETE` weist IIS ab, bevor die `.ashx`-Zuordnung greift — die Antwort ist leer und
> trägt die IIS-eigene Kopfzeile `Allow: GET,HEAD,OPTIONS,TRACE`. `HEAD` erreicht den Handler
> zwar, doch eine HEAD-Antwort trägt per Definition keinen Rumpf. Der Zweig bleibt als
> Sicherheitsnetz für abweichend eingerichtete Handlerzuordnungen bestehen.

## Beispiel: TypeScript in SPFx

```ts
const endpoint = `${this.context.pageContext.site.absoluteUrl}` +
  '/_vti_bin/ReferenceFinder/FindReferences.ashx';

const antwort = await this.context.spHttpClient.post(
  endpoint,
  SPHttpClient.configurations.v1,
  {
    headers: { 'Accept': 'application/json', 'Content-type': 'application/json' },
    body: JSON.stringify({ files: dateien, direction: 'backward', pagesOnly: true })
  });

const daten = await antwort.json();
```

Keinen `odata-version`-Header setzen: `SPHttpClient` prüft ihn, und ein leerer Wert löst eine
Ausnahme aus, noch bevor die Anfrage abgeschickt wird.

## Beispiel: PowerShell

Einzelne Datei per `GET` — gut für eine schnelle Handprobe:

```powershell
$url = 'https://host/sites/dev/_vti_bin/ReferenceFinder/FindReferences.ashx' +
       '?file=' + [uri]::EscapeDataString('/sites/dev/Freigegebene Dokumente/logo.png')

$r = Invoke-WebRequest -Uri $url -Credential $cred -UseBasicParsing -SkipCertificateCheck
($r.Content | ConvertFrom-Json).value[0].backward.value |
    Select-Object Kind, Title, OccurrenceCount, Url
```

Mehrere Dateien per `POST`:

```powershell
$rumpf = @{
    files     = @('/sites/dev/Freigegebene Dokumente/logo.png',
                  '/sites/dev/Freigegebene Dokumente/kopf.png')
    direction = 'backward'
    pagesOnly = $true
} | ConvertTo-Json -Compress

$r = Invoke-WebRequest -Uri $url -Method POST -Body $rumpf -ContentType 'application/json' `
    -Credential $cred -UseBasicParsing -SkipCertificateCheck
```

Bei einer Laborfarm mit selbstsigniertem Zertifikat ist `-SkipCertificateCheck` nötig.

## Grenzen

- **Eine Websitesammlung.** Verweise aus anderen Websitesammlungen erscheinen nicht — die
  Verweistabelle führt sie schlicht nicht.
- Die Tabelle wird beim Speichern beziehungsweise Veröffentlichen gefüllt.
- Nur lesend. Zum Löschen das normale SharePoint-REST verwenden, am besten `recycle()`.
- Moderne Seiten (`CanvasContent1`) werden erfasst: Das Titelbild einer modernen Seite steht in
  der Verweistabelle (nachgewiesen 12.08.2026).
