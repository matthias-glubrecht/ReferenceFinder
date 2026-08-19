# ReferenceFinder

Redakteure in SharePoint 2019 und Subscription Edition sehen, **welche Seiten eine Datei
verwenden**, und löschen sie erst nach ausdrücklicher Warnung.

Damit wird die Lücke neben „Websiteinhalt und -struktur" (`sitemanager.aspx`) geschlossen: Der
Site Manager zeigt den Baum und kann kopieren, verschieben und löschen, sagt aber nie, wer eine
Datei verwendet. ReferenceFinder ergänzt genau diese Auskunft und **ersetzt den Site Manager
nicht** — Kopieren und Verschieben bleiben dort.

Das Projekt besteht aus zwei Teilen mit klarer Aufgabenteilung:

| Teil | Was es macht | Ergebnis |
|---|---|---|
| [`service\`](service) | Handler für die **Verweistabelle**, die Anwendungsseite unter `_layouts` und der Verweis in den Websiteeinstellungen | `ReferenceFinder.wsp` |
| [`webpart\`](webpart) | Oberfläche: Durchsuchen, Verweise prüfen, sicher löschen — als Web Part **und** als Bündel für die Anwendungsseite | `reference-finder.sppkg` |

## Noch zu erledigen

**Barrierefreiheit des Navigationsbaums.** Der Baum ist mit der Tastatur bedienbar — ein
Tabstopp, Pfeiltasten bewegen die Auswahl, jeder Eintrag ist ein echter Schalter —, aber er ist
kein Baum im Sinne von WAI-ARIA. Das `Nav`-Steuerelement von Fabric 5 erzeugt eine flache Liste
ohne `role="tree"`, ohne `aria-level` und ohne `aria-current`; die Verschachtelung entsteht nur
durch Einrückung und ist für eine Sprachausgabe unsichtbar. Solange BITV 2.0 beziehungsweise
EN 301 549 gelten, ist das ein Befund und keine Feinheit. Einzelheiten in
[PLAN.md](PLAN.md#offene-kleinigkeiten).

## Zwei Wege zur selben Oberfläche

Dieselben Komponenten laufen an zwei Orten. Welchen man benutzt, ist Geschmackssache; beide
können nebeneinander bestehen.

| | Anwendungsseite | Web Part |
|---|---|---|
| Adresse | `https://<host>/<website>/_layouts/15/ReferenceFinder/Default.aspx` | eine Seite, auf die jemand das Web Part setzt |
| Zu finden über | Websiteeinstellungen → Websiteverwaltung → „Verweise und Referenzen" | dort, wo das Web Part platziert wurde |
| Bereitstellung | kommt mit dem WSP, danach in **jeder** Websitesammlung vorhanden | `.sppkg` in den App-Katalog, App je Website hinzufügen |
| Websitesammlung | ergibt sich aus der Adresse | ergibt sich aus der Seite |

Der gemeinsame Quelltext liegt unter `webpart/src/webparts/referenceFinder/`. Die einzige
Unterscheidung ist der HTTP-Zugriff: Das Web Part reicht `SPHttpClient` durch, die
Anwendungsseite benutzt `fetch` und holt sich den Formulardigest über `/_api/contextinfo`.
Beide erfüllen dieselbe schmale Schnittstelle `IHttpClient`.

## Warum überhaupt ein Farmdienst?

Die Frage „welche Seiten verweisen auf diese Datei?" beantwortet `SPFile.BackwardLinks` — dieselbe
Verweistabelle, aus der SharePoint beim Verschieben und Umbenennen die Verweise nachzieht. Dafür
gibt es **kein Gegenstück in REST oder CSOM**. Nur das Server-Objektmodell kommt an diese Daten,
und das läuft ausschließlich serverseitig.

Deshalb der Handler im `_vti_bin`-Ordner: Er existiert unter jedem Hostnamen der Webanwendung,
ein Browseraufruf ist damit immer gleichen Ursprungs — kein CORS, kein Proxy.

Alles Übrige braucht keinen Dienst. Durchsuchen und Löschen laufen im Web Part über normales
SharePoint-REST. Der Dienst bleibt dadurch **streng nur lesend**: kein Schreibpfad, keine
Rechteerhöhung, keine zusätzliche Überwachungsfläche.

## Sicherheit

- Gelesen wird über `SPContext.Current.Site`, also **als der aufrufende Benutzer**. Es wird
  niemals ein `SPSite` mit fremdem Token geöffnet und nichts erhöht.
- **Die Verweistabelle selbst ist nicht rechtegefiltert.** Der Dienst löst deshalb jede
  gefundene Zeile erneut als aufrufender Benutzer auf und verwirft, was dieser nicht lesen darf.
  Die Anzahl steht als `trimmedCount` in der Antwort — der Redakteur erfährt also, dass es
  weitere Verweise gibt, ohne zu erfahren, welche. Nachgewiesen mit zwei Konten: Wer die
  verweisende Seite nicht lesen darf, bekommt null Zeilen und `trimmedCount = 1`.
- Nur lesende Zugriffe. `GET` und `POST` liefern dieselbe Auskunft — `POST` trägt lediglich die
  Dateiliste im Rumpf statt in der Adresse. Anonyme Aufrufe werden abgewiesen.
- Gelöscht wird ausschließlich in den **Papierkorb** (`recycle()`), nie endgültig.

## Geltungsbereich und Grenzen

**Eine Websitesammlung** — derselbe Bereich, den auch `sitemanager.aspx` hat. Die Dokumentation
zu `BackwardLinks` sagt es deutlich: *„Pages that link to the current file from another Web site
or site collection are not included."*

> **Wichtige Einschränkung:** Wird ein Bild von einer Seite in einer **anderen** Websitesammlung
> verwendet, zeigt dieses Werkzeug keinen Verweis. Der Redakteur kann es also löschen und dabei
> die fremde Seite beschädigen. Das lässt sich mit der Verweistabelle grundsätzlich nicht
> auflösen.

Weitere Grenzen:

- Die Verweistabelle wird beim Speichern beziehungsweise Veröffentlichen gefüllt. Inhalte, die
  nie gespeichert wurden, tauchen nicht auf.
- Verweise, die erst zur Laufzeit per Skript entstehen, kann die Verweistabelle nicht kennen.

## Was nachweislich erfasst wird

Auf einer echten Farm (SharePoint SE, deutsche Oberfläche) gegen eigens angelegte Testinhalte
gemessen:

| Fall | Erfasst | Anmerkung |
|---|---|---|
| Wikiseite verwendet ein Bild | ja | |
| Publishing-Seite verwendet ein Bild | ja | Bibliotheksvorlage 850 |
| **Moderne Seite mit Titelbild** | **ja** | Nach dem Löschen des Bildes erscheint die Seite im Bericht über defekte Verweise |
| **Listenelement mit Bild im Rich-Text-Feld** | **ja** | Erscheint als `<ID>_.000`, nicht als `DispForm.aspx` |
| Defekter Verweis | ja | `IsBroken` |
| Mehrfachverweis (`<img>` und `<a>`) | ja | Zwei Rohzeilen, zusammengefasst mit `OccurrenceCount` |

Der Fall mit dem Listenelement ist der tückischste: Die Verweistabelle führt es als
Pseudodokument `<ID>_.000`. Ein Filter auf `.aspx` würde es verschlucken — der Redakteur bekäme
„keine Verweise" gemeldet, obwohl das Bild in Gebrauch ist. Der Dienst behandelt diesen Fall
ausdrücklich und liefert stattdessen die Adresse des Anzeigeformulars.

## Wie die Oberfläche mit großen Bibliotheken umgeht

Ein Löschwerkzeug darf nie den Eindruck erwecken, es hätte alles gesehen. Deshalb:

- Je Ordner werden zunächst **200 Dateien** angezeigt (einstellbar; auf der Anwendungsseite über
  `Default.aspx?dateien=500`). Gibt es mehr, sagt ein Warnbalken das ausdrücklich und bietet
  **„Alle anzeigen"** an — bis zur Listenansichtsschwelle von 5000.
- Der Bericht über defekte Verweise verhält sich genauso: Er meldet, wenn er nur einen Teil des
  Ordners geprüft hat, bietet **„Alle prüfen"** an und zeigt währenddessen seinen Fortschritt.
- Ob weitere Dateien vorhanden sind, wird ohne Zusatzaufruf ermittelt: Es wird eine Datei mehr
  angefordert als angezeigt wird. Kommt sie zurück, gibt es weitere. SharePoint kennt bei
  Dateisammlungen weder einen `$count`-Endpunkt noch ein brauchbares `$inlinecount`.
- Baum und Dateiliste haben eigene Scrollbereiche mit stehender Kopfzeile, damit Befehlsleiste
  und Dateiliste beim Blättern im Baum sichtbar bleiben. Ihre Höhe wird zur Laufzeit **gemessen**
  statt von der Fensterhöhe abgezogen — der Platz unterhalb des Werkzeugs ist in jedem Wirt ein
  anderer.
- Die **Breite des Baums** lässt sich mit der Maus oder den Pfeiltasten ziehen und wird im
  lokalen Speicher gemerkt — Anwendungsseite und Web Part teilen sich denselben Schlüssel.
- Über der Tabelle steht der **Pfad** des gewählten Ordners; jede Ebene führt mit einem Klick
  dorthin zurück. Er bleibt beim Wechsel der Registerkarte stehen.
- Im Baum haben Name und Aufklapp-Pfeil getrennte Aufgaben: Der **Name** wählt aus und klappt auf,
  der **Pfeil** klappt auf und zu, ohne die Auswahl zu ändern.

## Bereitstellen

Ausführliche Anleitung mit allen Befehlen: [`INSTALL.md`](INSTALL.md).

In zwei Sätzen: Das **WSP** geht über `service\deploy.ps1` in die Farm und bringt Handler,
Anwendungsseite und Feature mit. Das **`.sppkg`** geht mit `Add-PnPApp -Publish -Overwrite` in den
App-Katalog — **ohne** `-SkipFeatureDeployment`, denn das Web Part soll nicht farmweit sichtbar
sein, sondern je Website hinzugefügt werden.

## Aufrufen

Eine einzelne Datei per `GET`:

```
GET https://<host>/sites/<website>/_vti_bin/ReferenceFinder/FindReferences.ashx?file=/sites/<website>/Bilder/logo.png
```

Mehrere Dateien per `POST` mit JSON-Rumpf:

```
POST https://<host>/sites/<website>/_vti_bin/ReferenceFinder/FindReferences.ashx
Content-Type: application/json

{ "files": ["/sites/<website>/Bilder/logo.png"], "direction": "backward", "pagesOnly": true }
```

Für Listen ist `POST` **Pflicht**: Rund 50 Dateipfade ergeben etwa 6000 Zeichen, und die
IIS-Anfragefilterung beantwortet eine so lange Abfragezeichenfolge mit `404` — der Dienst wird
dabei gar nicht erst erreicht. Das Web Part und die Anwendungsseite benutzen deshalb immer `POST`.

Der Endpunkt muss **unter der Websitesammlung** aufgerufen werden, welche die Datei enthält —
die Websitesammlung ergibt sich aus der aufgerufenen URL. Ein Aufruf über die Wurzel mit einer
Datei aus `/sites/…` wird mit `400` und einem Hinweis abgewiesen.

Vollständige Beschreibung aller Parameter und Antwortfelder:
[`service\ReferenceFinder-usage.md`](service/ReferenceFinder-usage.md).

## Weitere Unterlagen

- [`INSTALL.md`](INSTALL.md) — Einbau in eine Farm, Schritt für Schritt
- [`Interesting-Facts.md`](Interesting-Facts.md) — nachgemessene Befunde zu SharePoint, Fabric und
  SPFx 1.4.1, die über dieses Projekt hinaus gelten
- [`PLAN.md`](PLAN.md) — Entwurf, Entscheidungen mit Begründung, Arbeitsstand, offene Punkte
- [`webpart\README.md`](webpart/README.md) — Werkzeugkette und Aufbau des Web Parts
- [`.github\copilot-instructions.md`](.github/copilot-instructions.md) — verbindliche Vorgaben
  für die Arbeit an diesem Repository (Sprache, Kodierung, Bauabläufe, Architekturregeln)
