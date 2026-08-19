import { IHttpClient, IHttpHeaders, IHttpResponse } from '../src/webparts/referenceFinder/models/IHttpClient';

interface IContextInfo {
  FormDigestValue: string;
}

/**
 * HTTP-Adapter für die Layouts-Seite. Anders als im Web Part gibt es hier keinen SPHttpClient,
 * der den Formulardigest anhängt - das muss dieser Adapter selbst erledigen.
 */
export class FetchHttpClient implements IHttpClient {
  private webUrl: string;

  constructor(webUrl: string) {
    this.webUrl = webUrl.replace(/\/$/, '');
  }

  public get(url: string, headers: IHttpHeaders): Promise<IHttpResponse> {
    return fetch(url, {
      method: 'GET',
      credentials: 'same-origin',
      headers: this.toHeaders(headers)
    });
  }

  /** Der Digest wird je Schreibaufruf frisch geholt - ein zwischengespeicherter läuft ab. */
  public post(url: string, headers: IHttpHeaders, body?: string): Promise<IHttpResponse> {
    return this.requestDigest().then((digest: string) => {
      const kopf: Headers = this.toHeaders(headers);
      kopf.append('X-RequestDigest', digest);

      const einstellungen: RequestInit = {
        method: 'POST',
        credentials: 'same-origin',
        headers: kopf
      };

      if (body !== undefined) {
        einstellungen.body = body;
      }

      return fetch(url, einstellungen);
    });
  }

  private requestDigest(): Promise<string> {
    return fetch(this.webUrl + '/_api/contextinfo', {
      method: 'POST',
      credentials: 'same-origin',
      headers: this.toHeaders({ 'Accept': 'application/json;odata=nometadata' })
    })
      .then((response: Response) => {
        if (!response.ok) {
          throw new Error('Der Formulardigest konnte nicht geholt werden (HTTP ' + response.status + ').');
        }
        return response.json();
      })
      .then((json: IContextInfo) => json.FormDigestValue);
  }

  private toHeaders(headers: IHttpHeaders): Headers {
    const kopf: Headers = new Headers();
    Object.keys(headers).forEach((name: string) => kopf.append(name, headers[name]));
    return kopf;
  }
}
