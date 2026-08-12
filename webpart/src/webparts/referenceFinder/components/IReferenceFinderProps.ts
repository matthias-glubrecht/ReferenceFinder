import { IHttpClient } from '../models/IHttpClient';

export interface IReferenceFinderProps {
  httpClient: IHttpClient;
  /** URL der Websitesammlung - der ReferenceFinder-Endpunkt muss darunter aufgerufen werden. */
  siteAbsoluteUrl: string;
  /** Aktuelle Website, dient als Wurzel des Navigationsbaums. */
  webAbsoluteUrl: string;
  webTitle: string;
  pageSize: number;
  showHiddenLibraries: boolean;
}
