/**
 * Strukturen, die der ReferenceFinder-Dienst liefert
 * (<websitesammlungsUrl>/_vti_bin/ReferenceFinder/FindReferences.ashx).
 */

/** Rohe Zeile aus der Verweistabelle. Mehr als diese sieben Felder bietet SPLink nicht. */
export interface IRawLink {
  Url: string;
  ServerRelativeUrl: string;
  UrlParameter: string;
  IsBroken: boolean;
  IsInternal: boolean;
  IsToFolder: boolean;
  WebId: string;
}

export interface IReferenceUser {
  Id: number;
  LoginName: string;
  Title: string;
  Email: string;
}

/** Ein verweisendes (backward) oder verwiesenes (forward) Element mit allen Fundstellen. */
export interface IReferenceRow {
  ServerRelativeUrl: string;
  Url: string;
  /** Steuert die Darstellung: Seite, Listenelement oder sonstige Datei. */
  Kind: 'page' | 'listItem' | 'file';
  OccurrenceCount: number;
  WebId: string;
  WebUrl: string;
  WebTitle: string;
  Name: string;
  Title: string;
  TimeLastModified: string;
  UIVersionLabel: string;
  Level: string;
  ModifiedBy: IReferenceUser;
  ListId: string;
  ListTitle: string;
  ListUrl: string;
  ListTemplate: number;
  ItemId: number;
  EditUrl: string;
  /** Falsch, wenn nur die Rohdaten vorliegen - etwa bei externem oder nicht lesbarem Ziel. */
  Resolved: boolean;
  Links: IRawLink[];
}

export interface IDirectionResult {
  value: IReferenceRow[];
  totalLinkCount: number;
  /**
   * Verweise, die verworfen wurden, weil der Aufrufer sie nicht lesen darf.
   * Die Verweistabelle selbst ist nicht rechtegefiltert.
   */
  trimmedCount: number;
  truncated: boolean;
}

export interface IReferenceTarget {
  ServerRelativeUrl: string;
  Url: string;
  Name: string;
  Title: string;
  UniqueId: string;
  WebUrl: string;
  WebTitle: string;
  ListTitle: string;
  Exists: boolean;
}

export interface IReferenceError {
  message: string;
  code: string;
  /** Der auslösende Wert, meist die beanstandete Datei-URL. Nur bei Parameterfehlern gesetzt. */
  value?: string;
}

/** Ein Block je angefragter Datei, in der Reihenfolge der Anfrage. */
export interface IReferenceBlock {
  target: IReferenceTarget;
  backward: IDirectionResult;
  forward: IDirectionResult;
  error: IReferenceError;
}

export interface IReferenceResponse {
  value: IReferenceBlock[];
}

/** Rumpf der POST-Anfrage. Die Feldnamen müssen zu JsonRequest im Handler passen. */
export interface IReferenceRequest {
  files: string[];
  direction: ReferenceDirection;
  pagesOnly: boolean;
}

export type ReferenceDirection = 'backward' | 'forward' | 'both';
