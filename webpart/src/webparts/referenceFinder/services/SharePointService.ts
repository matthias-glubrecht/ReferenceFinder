import { IHttpClient, IHttpHeaders, IHttpResponse } from '../models/IHttpClient';
import * as strings from 'ReferenceFinderWebPartStrings';
import { IFileEntry, ITreeNode, NodeKind, IDeleteResult } from '../models/IBrowse';

interface ISpCollection<T> {
  value: T[];
}

interface ISpFolderRefDto {
  ServerRelativeUrl: string;
}

interface ISpWebDto {
  Id: string;
  Title: string;
  ServerRelativeUrl: string;
  Url: string;
}

interface ISpListDto {
  Id: string;
  Title: string;
  RootFolder: ISpFolderRefDto;
}

interface ISpFolderDto {
  Name: string;
  ServerRelativeUrl: string;
  UniqueId: string;
}

interface ISpFileDto {
  Name: string;
  ServerRelativeUrl: string;
  TimeLastModified: string;
  Length: string;
  UIVersionLabel: string;
}

interface ISpErrorEnvelope {
  error: { message: { value: string } };
}

interface ISpPermissionsDto {
  High: string;
  Low: string;
}

/** DeleteListItems ist Bit 3 der unteren 32 Bit von SPBasePermissions. */
const DELETE_LIST_ITEMS: number = 0x8;

/**
 * SharePoint 2019 und Subscription Edition sprechen OData 3.0. SPHttpClient setzt von sich aus 4.0,
 * was die REST-Schnittstelle mit HTTP 406 ablehnt. Der Header muss deshalb ausdrücklich gesetzt
 * werden - ein leerer Wert geht nicht, den prüft SPHttpClient und wirft noch vor dem Absenden.
 */
const REST_HEADERS: IHttpHeaders = {
  'Accept': 'application/json;odata=nometadata',
  'odata-version': '3.0'
};

/**
 * Durchsuchen und Löschen über normales SharePoint-REST. Alles hier bleibt innerhalb einer
 * Websitesammlung und im selben Origin und braucht deshalb nichts vom ReferenceFinder-Dienst -
 * der wird nur für die Verweistabelle benötigt, an die REST nicht herankommt.
 */
export class SharePointService {
  private client: IHttpClient;

  constructor(client: IHttpClient) {
    this.client = client;
  }

  public getSubWebs(webUrl: string): Promise<ITreeNode[]> {
    const url: string = webUrl + '/_api/web/webs?$select=Id,Title,ServerRelativeUrl,Url&$orderby=Title';

    return this.getJson(url).then((json: ISpCollection<ISpWebDto>) => {
      return json.value.map((w: ISpWebDto) =>
        this.toNode(NodeKind.Web, w.Title, w.ServerRelativeUrl, w.Url));
    });
  }

  /** Darf der aufrufende Benutzer in dieser Website überhaupt löschen? */
  public mayDelete(webUrl: string): Promise<boolean> {
    return this.getJson(webUrl + '/_api/web/effectivebasepermissions')
      .then((json: ISpPermissionsDto) => {
        // tslint:disable-next-line:no-bitwise
        return (parseInt(json.Low, 10) & DELETE_LIST_ITEMS) !== 0;
      });
  }

  public getLibraries(webUrl: string, includeHidden: boolean): Promise<ITreeNode[]> {
    let filter: string = 'BaseType eq 1';
    if (!includeHidden) {
      filter += ' and Hidden eq false';
    }

    const url: string = webUrl + '/_api/web/lists?$select=Id,Title,RootFolder/ServerRelativeUrl' +
      '&$expand=RootFolder&$filter=' + encodeURIComponent(filter) + '&$orderby=Title';

    return this.getJson(url).then((json: ISpCollection<ISpListDto>) => {
      return json.value
        .filter((l: ISpListDto) => !!l.RootFolder && !!l.RootFolder.ServerRelativeUrl)
        // Kataloge liegen unter _catalogs und sind kein redaktioneller Inhalt.
        .filter((l: ISpListDto) => l.RootFolder.ServerRelativeUrl.toLowerCase().indexOf('/_catalogs/') < 0)
        .map((l: ISpListDto) => this.toNode(NodeKind.Library, l.Title, l.RootFolder.ServerRelativeUrl, webUrl));
    });
  }

  public getFolders(webUrl: string, folderUrl: string): Promise<ITreeNode[]> {
    const url: string = webUrl + '/_api/web/getfolderbyserverrelativeurl(\'' + this.odataPath(folderUrl) +
      '\')/folders?$select=Name,ServerRelativeUrl,UniqueId&$orderby=Name';

    return this.getJson(url).then((json: ISpCollection<ISpFolderDto>) => {
      return json.value
        // Forms gehört zu jeder Dokumentbibliothek, _t und _w legt SharePoint für Miniatur-
        // und Web-Ansichten von Bildern an. Alles drei ist kein redaktioneller Inhalt.
        .filter((f: ISpFolderDto) => f.Name !== 'Forms' && f.Name !== '_t' && f.Name !== '_w')
        .map((f: ISpFolderDto) => this.toNode(NodeKind.Folder, f.Name, f.ServerRelativeUrl, webUrl));
    });
  }

  public getFiles(webUrl: string, folderUrl: string, top: number): Promise<IFileEntry[]> {
    const url: string = webUrl + '/_api/web/getfolderbyserverrelativeurl(\'' + this.odataPath(folderUrl) +
      '\')/files?$select=Name,ServerRelativeUrl,TimeLastModified,Length,UIVersionLabel' +
      '&$orderby=Name&$top=' + top;

    return this.getJson(url).then((json: ISpCollection<ISpFileDto>) => {
      return json.value.map((f: ISpFileDto) => {
        const entry: IFileEntry = {
          key: f.ServerRelativeUrl,
          name: f.Name,
          serverRelativeUrl: f.ServerRelativeUrl,
          timeLastModified: f.TimeLastModified,
          length: parseInt(f.Length, 10),
          uiVersionLabel: f.UIVersionLabel,
          referenceCount: undefined,
          trimmedCount: 0
        };
        return entry;
      });
    });
  }

  /** Verschiebt die Datei in den Papierkorb der Website - umkehrbar, anders als deleteObject(). */
  public recycleFile(webUrl: string, serverRelativeUrl: string, name: string): Promise<IDeleteResult> {
    const url: string = webUrl + '/_api/web/getfilebyserverrelativeurl(\'' +
      this.odataPath(serverRelativeUrl) + '\')/recycle()';

    return this.client
      .post(url, REST_HEADERS)
      .then((response: IHttpResponse) => {
        if (response.ok) {
          return { serverRelativeUrl: serverRelativeUrl, name: name, succeeded: true, message: '' };
        }

        return response.text().then((body: string) => {
          return {
            serverRelativeUrl: serverRelativeUrl,
            name: name,
            succeeded: false,
            message: this.extractErrorMessage(body, response.status)
          };
        });
      });
  }

  private getJson<T>(url: string): Promise<T> {
    return this.client
      .get(url, REST_HEADERS)
      .then((response: IHttpResponse) => {
        if (!response.ok) {
          return response.text().then((body: string) => {
            throw new Error(this.extractErrorMessage(body, response.status));
          });
        }
        return response.json();
      });
  }

  private toNode(kind: NodeKind, title: string, serverRelativeUrl: string, webUrl: string): ITreeNode {
    return {
      key: kind + '|' + serverRelativeUrl,
      kind: kind,
      title: title,
      serverRelativeUrl: serverRelativeUrl,
      webUrl: webUrl,
      children: [],
      loaded: false,
      loading: false,
      expanded: false
    };
  }

  /** Maskiert eine URL für ein OData-Zeichenkettenliteral: Anführungszeichen verdoppeln, dann kodieren. */
  private odataPath(value: string): string {
    return encodeURIComponent(value.replace(/'/g, '\'\''));
  }

  private extractErrorMessage(body: string, status: number): string {
    try {
      const parsed: ISpErrorEnvelope = JSON.parse(body);
      if (parsed && parsed.error && parsed.error.message && parsed.error.message.value) {
        return parsed.error.message.value;
      }
    } catch (e) {
      // Fällt auf die Auswertung des Statuscodes zurück.
    }

    // SharePoint antwortet auf verweigerte REST-Aufrufe mit 401 und leerem Rumpf.
    if (status === 401 || status === 403) {
      return strings.AccessDeniedLabel;
    }

    return 'HTTP ' + status;
  }
}
