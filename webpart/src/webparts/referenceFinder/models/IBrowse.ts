/** Knoten des Navigationsbaums und der Dateiliste, gefüllt über normales SharePoint-REST. */

// Obergrenze für „Alle anzeigen“ und „Alle prüfen“. Entspricht der Listenansichtsschwelle von
// SharePoint; darüber hinaus liefert eine Bibliothek ohnehin nichts mehr am Stück.
export const MAX_DATEIEN: number = 5000;

export enum NodeKind {
  Web = 0,
  Library = 1,
  Folder = 2
}

export interface ITreeNode {
  key: string;
  kind: NodeKind;
  title: string;
  /** Serverrelative URL der Website, des Bibliotheksstammordners oder des Ordners. */
  serverRelativeUrl: string;
  /** Absolute URL der Website, in der dieser Knoten liegt - jeder REST-Aufruf braucht sie. */
  webUrl: string;
  children: ITreeNode[];
  loaded: boolean;
  /** Kinder werden gerade geholt; der Baum zeigt dafür ein Wartezeichen am Knoten. */
  loading: boolean;
  expanded: boolean;
}

export interface IFileEntry {
  /** Wird von der Auswahl in Fabric zur Zeilenerkennung benötigt. */
  key: string;
  name: string;
  serverRelativeUrl: string;
  timeLastModified: string;
  length: number;
  uiVersionLabel: string;
  /** Undefiniert, solange der Redakteur die Verweise nicht geprüft hat; -1 steht für einen Fehler. */
  referenceCount: number;
  trimmedCount: number;
}

export interface IDeleteResult {
  serverRelativeUrl: string;
  name: string;
  succeeded: boolean;
  message: string;
}
