import { ISPHttpClientOptions, SPHttpClient, SPHttpClientResponse } from '@microsoft/sp-http';
import { IHttpClient, IHttpHeaders, IHttpResponse } from '../models/IHttpClient';

/** Adapter für den SPFx-Wirt. Nur das Web Part benutzt ihn, die Layouts-Seite bündelt ihn nicht mit. */
export class SpfxHttpClient implements IHttpClient {
  private client: SPHttpClient;

  constructor(client: SPHttpClient) {
    this.client = client;
  }

  public get(url: string, headers: IHttpHeaders): Promise<IHttpResponse> {
    return this.client
      .get(url, SPHttpClient.configurations.v1, { headers: headers })
      .then((response: SPHttpClientResponse) => response as IHttpResponse);
  }

  public post(url: string, headers: IHttpHeaders, body?: string): Promise<IHttpResponse> {
    const options: ISPHttpClientOptions = { headers: headers };
    if (body !== undefined) {
      options.body = body;
    }

    return this.client
      .post(url, SPHttpClient.configurations.v1, options)
      .then((response: SPHttpClientResponse) => response as IHttpResponse);
  }
}
