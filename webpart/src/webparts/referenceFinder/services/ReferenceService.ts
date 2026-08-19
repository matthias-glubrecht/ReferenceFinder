import * as strings from 'ReferenceFinderWebPartStrings';
import { IHttpClient, IHttpResponse } from '../models/IHttpClient';
import {
  IReferenceBlock, IReferenceError, IReferenceRequest, IReferenceResponse, ReferenceDirection
} from '../models/IReference';

interface IServiceErrorEnvelope {
  error: IReferenceError;
}

/** Muss mit MaxTargetsPerRequest im FindReferencesHandler übereinstimmen. */
const MAX_FILES_PER_CALL: number = 50;

/**
 * Ordnet einen Fehlercode des Dienstes einer deutschen Meldung zu. Unbekannte Codes behalten
 * bewusst den englischen Diensttext: Lieber eine fremdsprachige Aussage als gar keine.
 */
export function describeReferenceError(error: IReferenceError): string {
  const text: string = codeToText(error.code) || error.message;
  return error.value ? text + ' (' + error.value + ')' : text;
}

function codeToText(code: string): string {
  switch (code) {
    case 'AccessDenied':
    case 'AnonymousDenied':
      return strings.AccessDeniedLabel;
    case 'NotFound':
      return strings.TargetNotFoundLabel;
    case 'NoSharePointContext':
      return strings.ServiceNotConfiguredLabel;
    case 'MethodNotAllowed':
      return strings.RequestNotSupportedLabel;
    case 'UnexpectedError':
      return strings.ErrorGenericLabel;
    case 'MissingFileParameter':
    case 'TooManyFileParameters':
    case 'EmptyFileParameter':
    case 'InvalidFileParameter':
    case 'FileOutsideSiteCollection':
    case 'InvalidDirectionParameter':
    case 'InvalidPagesOnlyParameter':
    case 'InvalidRowLimitParameter':
    case 'EmptyRequestBody':
    case 'MalformedRequestBody':
    case 'InvalidRequest':
      return strings.InvalidServiceRequestLabel;
    default:
      return undefined;
  }
}

/**
 * Zugriff auf den ReferenceFinder-Dienst. Der Endpunkt wird aus der URL der Websitesammlung
 * gebildet, weil der Handler seine Websitesammlung aus der aufgerufenen URL entnimmt.
 * Über location.origin läge man bei der Stammwebsitesammlung.
 */
export class ReferenceService {
  private client: IHttpClient;
  private endpoint: string;

  constructor(client: IHttpClient, siteCollectionAbsoluteUrl: string) {
    this.client = client;
    this.endpoint = siteCollectionAbsoluteUrl.replace(/\/$/, '') +
      '/_vti_bin/ReferenceFinder/FindReferences.ashx';
  }

  public findReferences(
    fileUrls: string[],
    direction: ReferenceDirection,
    pagesOnly: boolean,
    onProgress?: (fertig: number, gesamt: number) => void): Promise<IReferenceBlock[]> {

    const chunks: string[][] = this.chunk(fileUrls, MAX_FILES_PER_CALL);
    const collected: IReferenceBlock[] = [];

    // Bewusst nacheinander: Mehrere Blöcke sind selten, und so bleibt die Last auf der Farm berechenbar.
    let pending: Promise<void> = Promise.resolve();
    chunks.forEach((chunk: string[], index: number) => {
      pending = pending.then(() => {
        if (onProgress) {
          onProgress(index + 1, chunks.length);
        }
        return this.callOnce(chunk, direction, pagesOnly).then((blocks: IReferenceBlock[]) => {
          blocks.forEach((block: IReferenceBlock) => collected.push(block));
        });
      });
    });

    return pending.then(() => collected);
  }

  /**
   * Bewusst POST: Als Abfragezeichenfolge sprengen 50 Dateipfade die Längengrenze der
   * IIS-Anfragefilterung. SharePoint antwortet dann mit 404, obwohl der Dienst einwandfrei läuft.
   */
  private callOnce(
    fileUrls: string[],
    direction: ReferenceDirection,
    pagesOnly: boolean): Promise<IReferenceBlock[]> {

    const anfrage: IReferenceRequest = {
      files: fileUrls,
      direction: direction,
      pagesOnly: pagesOnly
    };

    const kopfzeilen: { [name: string]: string } = {
      'Accept': 'application/json',
      'Content-type': 'application/json'
    };

    return this.client
      .post(this.endpoint, kopfzeilen, JSON.stringify(anfrage))
      .then((response: IHttpResponse) => {
        if (!response.ok) {
          return response.text().then((body: string) => {
            throw new Error(this.describeFailure(body, response.status));
          });
        }
        return response.json().then((json: IReferenceResponse) => json.value);
      });
  }

  /**
   * Zuerst den Rumpf auswerten, dann erst den Statuscode deuten. Andersherum würde jedes 404 als
   * fehlende Farmlösung gemeldet - auch ein echtes NotFound des Dienstes.
   */
  private describeFailure(body: string, status: number): string {
    try {
      const parsed: IServiceErrorEnvelope = JSON.parse(body);
      if (parsed && parsed.error && parsed.error.code) {
        return describeReferenceError(parsed.error);
      }
    } catch (e) {
      // Kein Dienstfehler, also nach Statuscode weiter unten.
    }

    if (status === 404) {
      return strings.ServiceNotFoundLabel;
    }

    if (status === 401 || status === 403) {
      return strings.AccessDeniedLabel;
    }

    return 'HTTP ' + status;
  }

  private chunk(values: string[], size: number): string[][] {
    const chunks: string[][] = [];
    for (let i: number = 0; i < values.length; i += size) {
      chunks.push(values.slice(i, i + size));
    }
    return chunks;
  }
}
