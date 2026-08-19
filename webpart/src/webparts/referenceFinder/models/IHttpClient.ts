/**
 * Schmale Fassade über die HTTP-Aufrufe. Es gibt zwei Wirte: das SPFx-Web-Part reicht
 * SPHttpClient durch, die Layouts-Seite benutzt fetch. Beide Antworttypen erfüllen
 * IHttpResponse bereits von sich aus, es wird nichts umgepackt.
 */
export interface IHttpResponse {
  ok: boolean;
  status: number;
  // Beide Wirte liefern hier untypisiertes JSON; der Aufrufer legt den Zieltyp fest.
  // tslint:disable-next-line:no-any
  json(): Promise<any>;
  text(): Promise<string>;
}

export interface IHttpHeaders {
  [name: string]: string;
}

export interface IHttpClient {
  get(url: string, headers: IHttpHeaders): Promise<IHttpResponse>;
  post(url: string, headers: IHttpHeaders, body?: string): Promise<IHttpResponse>;
}
