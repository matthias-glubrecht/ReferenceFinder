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

Nur `GET`. Windows- beziehungsweise Claims-Anmeldung, Anmeldeinformationen mitsenden. Kein
Anfragedigest nötig, da nichts geschrieben wird.

## Parameter

| Parameter | Pflicht | Beschreibung |
|---|---|---|
| `file` | ja | Serverrelative URL (`/sites/x/Bilder/logo.png`) oder absolute URL. **Wiederholbar**, 1 bis 50 pro Anfrage. Muss in der aufgerufenen Websitesammlung liegen. |
| `direction` | nein | `backward` (Vorgabe), `forward` oder `both`. |
| `pagesOnly` | nein | Vorgabe `true`. Beschränkt **Backward**-Treffer auf Seiten und Listenelemente. Gilt nie für Forward Links. |
| `rowlimit` | nein | Höchstzahl Zeilen je Ziel und Richtung. Vorgabe und Obergrenze `5000`. |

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

Auf Anfrageebene:

```json
{ "error": "Beschreibung", "code": "Kennung" }
```

| Status | Wann |
|---|---|
| `400` | `file` fehlt, mehr als 50 Werte, ungültige URL, Datei außerhalb der Websitesammlung |
| `403` | Anonymer Aufruf |
| `405` | Anderes Verfahren als `GET` |
| `500` | Unerwarteter Fehler, Einzelheiten stehen im ULS-Protokoll |

## Beispiel: TypeScript in SPFx

```ts
const endpoint = `${this.context.pageContext.site.absoluteUrl}` +
  '/_vti_bin/ReferenceFinder/FindReferences.ashx';

const params: string[] = [];
dateien.forEach((url: string) => params.push('file=' + encodeURIComponent(url)));
params.push('direction=backward');
params.push('pagesOnly=true');

const antwort = await this.context.spHttpClient.get(
  `${endpoint}?${params.join('&')}`,
  SPHttpClient.configurations.v1,
  { headers: { Accept: 'application/json' } });

const daten = await antwort.json();
```

Keinen `odata-version`-Header setzen: `SPHttpClient` prüft ihn, und ein leerer Wert löst eine
Ausnahme aus, noch bevor die Anfrage abgeschickt wird.

## Beispiel: PowerShell

```powershell
$url = 'https://host/sites/dev/_vti_bin/ReferenceFinder/FindReferences.ashx' +
       '?file=' + [uri]::EscapeDataString('/sites/dev/Freigegebene Dokumente/logo.png')

$r = Invoke-WebRequest -Uri $url -Credential $cred -UseBasicParsing -SkipCertificateCheck
($r.Content | ConvertFrom-Json).value[0].backward.value |
    Select-Object Kind, Title, OccurrenceCount, Url
```

Bei einer Laborfarm mit selbstsigniertem Zertifikat ist `-SkipCertificateCheck` nötig.

## Grenzen

- **Eine Websitesammlung.** Verweise aus anderen Websitesammlungen erscheinen nicht — die
  Verweistabelle führt sie schlicht nicht.
- Die Tabelle wird beim Speichern beziehungsweise Veröffentlichen gefüllt.
- Nur lesend. Zum Löschen das normale SharePoint-REST verwenden, am besten `recycle()`.
- Moderne Seiten (`CanvasContent1`) werden erfasst: Das Titelbild einer modernen Seite steht in
  der Verweistabelle (nachgewiesen 12.08.2026).
