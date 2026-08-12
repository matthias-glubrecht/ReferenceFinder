import * as strings from 'ReferenceFinderWebPartStrings';
import { IHttpClient, IHttpResponse } from '../models/IHttpClient';
import { IReferenceBlock, IReferenceResponse, ReferenceDirection } from '../models/IReference';

interface IServiceErrorEnvelope {
  error: string;
  code: string;
}

/** Muss mit MaxTargetsPerRequest im FindReferencesHandler übereinstimmen. */
const MAX_FILES_PER_CALL: number = 50;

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
    pagesOnly: boolean): Promise<IReferenceBlock[]> {

    const chunks: string[][] = this.chunk(fileUrls, MAX_FILES_PER_CALL);
    const collected: IReferenceBlock[] = [];

    // Bewusst nacheinander: Mehrere Blöcke sind selten, und so bleibt die Last auf der Farm berechenbar.
    let pending: Promise<void> = Promise.resolve();
    chunks.forEach((chunk: string[]) => {
      pending = pending.then(() => {
        return this.callOnce(chunk, direction, pagesOnly).then((blocks: IReferenceBlock[]) => {
          blocks.forEach((block: IReferenceBlock) => collected.push(block));
        });
      });
    });

    return pending.then(() => collected);
  }

  private callOnce(
    fileUrls: string[],
    direction: ReferenceDirection,
    pagesOnly: boolean): Promise<IReferenceBlock[]> {

    const params: string[] = [];
    fileUrls.forEach((fileUrl: string) => params.push('file=' + encodeURIComponent(fileUrl)));
    params.push('direction=' + direction);
    params.push('pagesOnly=' + (pagesOnly ? 'true' : 'false'));

    const requestUrl: string = this.endpoint + '?' + params.join('&');

    return this.client
      .get(requestUrl, { 'Accept': 'application/json' })
      .then((response: IHttpResponse) => {
        if (!response.ok) {
          return response.text().then((body: string) => {
            throw new Error(this.describeFailure(body, response.status));
          });
        }
        return response.json().then((json: IReferenceResponse) => json.value);
      });
  }

  private describeFailure(body: string, status: number): string {
    if (status === 404) {
      return strings.ServiceNotFoundLabel;
    }

    if (status === 401 || status === 403) {
      return strings.AccessDeniedLabel;
    }

    try {
      const parsed: IServiceErrorEnvelope = JSON.parse(body);
      if (parsed && parsed.error) {
        return parsed.error;
      }
    } catch (e) {
      // Fällt auf den reinen Statuscode zurück.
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
