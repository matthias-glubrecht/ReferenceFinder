# Befunde

## Berechtigungen
Ein Benutzer mit nur Leseberechtigungen bekommt ein nicht so schönes Bild (siehe 401.jpg)

**Erledigt (12.08.2026).** Ursache am Server nachgewiesen: Die Berechtigungsstufe „Lesen"
enthält `BrowseDirectories` nicht, und das Aufzählen von Unterwebsites (`web.Webs`) braucht
genau dieses Recht. `web.Lists` und das Auflisten von Ordnern funktionieren dagegen.

Der eigentliche Fehler lag in der Verkettung: `getLibraries().then(() => getSubWebs())` verwarf
bei einem Fehlschlag des zweiten Aufrufs auch das Ergebnis des ersten — der Baum blieb leer,
obwohl alle 15 Bibliotheken lesbar waren. Die Unterwebsites sind jetzt ein optionaler Zusatz;
scheitert der Aufruf, bleiben die Bibliotheken stehen.

Zusätzlich: `401` und `403` werden nicht mehr als „HTTP 401" angezeigt, sondern als
„Dafür fehlen Ihnen die nötigen Berechtigungen." SharePoint antwortet auf verweigerte
REST-Aufrufe mit leerem Rumpf, deshalb griff vorher der reine Statuscode-Rückfall.

