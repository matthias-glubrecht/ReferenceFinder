using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Globalization;
using System.Text;
using System.Web;
using System.Web.Script.Serialization;
using Microsoft.SharePoint;
using Microsoft.SharePoint.Administration;

namespace ReferenceFinder
{
    /// <summary>
    /// Nur lesender Handler im ISAPI-Ordner (_vti_bin). Er beantwortet die Frage, welche Seiten auf
    /// eine Datei verweisen, und liest dazu die Verweistabelle von SharePoint
    /// (<see cref="SPFile.BackwardLinks"/> und <see cref="SPFile.ForwardLinks"/>) - dieselben Daten,
    /// auf denen die Verweisprüfung von „Site Content and Structure" beruht. Dafür gibt es kein
    /// Gegenstück in REST oder CSOM, deshalb muss das serverseitig laufen.
    /// Die Websitesammlung ergibt sich aus der URL, unter welcher der Handler aufgerufen wird. Er
    /// muss deshalb unter der Websitesammlung aufgerufen werden, welche die Datei enthält.
    /// GET nimmt die Ziele aus der Abfragezeichenfolge, POST aus einem JSON-Rumpf. Für eine
    /// vollständige Auswahl reicht die Abfragezeichenfolge nicht: Rund 50 Ziele ergeben etwa 6000
    /// Zeichen, und die IIS-Anfragefilterung beantwortet das mit 404 - der Handler läuft dabei nie an.
    /// </summary>
    public sealed class FindReferencesHandler : IHttpHandler
    {
        // Schützt Laufzeit und Antwortgröße je Anfrage: Jede Verweiszeile muss einzeln als
        // aufrufender Benutzer aufgelöst werden, und rowlimit erlaubt je Ziel UND Richtung 5000
        // Zeilen. Kein Schutz gegen zu lange URLs - dafür war der Wert immer zu groß.
        private const int MaxTargetsPerRequest = 50;
        private const int MaxRowsPerDirection = 5000;

        // Bibliothek „Seiten" im Publishing - die einzige Vorlage, deren Bearbeitungs-URL sich
        // zuverlässig bilden lässt.
        private const int PublishingPagesTemplate = 850;

        private const string MalformedBodyMessage =
            "The request body must be a JSON object, e.g. " +
            "{\"files\":[\"/sites/site/library/file.png\"],\"direction\":\"backward\",\"pagesOnly\":true}.";

        private const string InvalidFileMessage =
            "Parameter 'file' must be an absolute http(s) URL or a server-relative URL starting with '/'.";

        public bool IsReusable
        {
            get { return false; }
        }

        public void ProcessRequest(HttpContext context)
        {
            context.Response.ContentType = "application/json";
            context.Response.Cache.SetCacheability(HttpCacheability.NoCache);

            try
            {
                if (!IsPost(context) &&
                    !string.Equals(context.Request.HttpMethod, "GET", StringComparison.OrdinalIgnoreCase))
                {
                    HandlerUtil.WriteError(context, 405, "Only GET and POST are supported.", "MethodNotAllowed");
                    return;
                }

                if (SPContext.Current == null || SPContext.Current.Site == null || SPContext.Current.Web == null)
                {
                    HandlerUtil.WriteError(
                        context,
                        500,
                        "No SharePoint context. Call the handler through a SharePoint web application, " +
                        "e.g. https://<host>/sites/<site>/_vti_bin/ReferenceFinder/FindReferences.ashx.",
                        "NoSharePointContext");
                    return;
                }

                if (SPContext.Current.Web.CurrentUser == null)
                {
                    HandlerUtil.WriteError(context, 403, "The caller could not be identified.", "AnonymousDenied");
                    return;
                }

                context.Response.Write(HandleRequest(context));
            }
            catch (RequestException ex)
            {
                HandlerUtil.WriteError(context, 400, ex.Message, ex.Code, ex.Value);
            }
            catch (ArgumentException ex)
            {
                // Nicht bewusst ausgelöst, also kein Vertragsfehler: Der Text könnte Interna nennen
                // und wandert deshalb nur ins Protokoll.
                HandlerUtil.LogToUls(ex);
                HandlerUtil.WriteError(context, 400, "The request could not be processed.", "InvalidRequest");
            }
            catch (UnauthorizedAccessException)
            {
                HandlerUtil.WriteError(context, 403, "Access denied.", "AccessDenied");
            }
            catch (System.IO.FileNotFoundException)
            {
                HandlerUtil.WriteError(context, 404, "The requested web or file was not found.", "NotFound");
            }
            catch (Exception ex)
            {
                HandlerUtil.LogToUls(ex);
                HandlerUtil.WriteError(context, 500, "An unexpected error occurred.", "UnexpectedError");
            }
        }

        private static bool IsPost(HttpContext context)
        {
            return string.Equals(context.Request.HttpMethod, "POST", StringComparison.OrdinalIgnoreCase);
        }

        private static string HandleRequest(HttpContext context)
        {
            NameValueCollection q = IsPost(context) ? ReadJsonBody(context) : context.Request.QueryString;

            string[] rawFiles = q.GetValues("file");
            if (rawFiles == null || rawFiles.Length == 0)
            {
                throw new RequestException(
                    "MissingFileParameter",
                    "Parameter 'file' is required (server-relative or absolute URL). It may be repeated " +
                    "to check several files in one call. With POST, send a JSON object with a 'files' array.");
            }

            if (rawFiles.Length > MaxTargetsPerRequest)
            {
                throw new RequestException(
                    "TooManyFileParameters",
                    string.Format(
                        CultureInfo.InvariantCulture,
                        "Too many files ({0}). At most {1} are allowed per request.",
                        rawFiles.Length,
                        MaxTargetsPerRequest));
            }

            bool wantBackward;
            bool wantForward;
            ParseDirection(q["direction"], out wantBackward, out wantForward);

            bool pagesOnly = ParseBool(q["pagesOnly"], "pagesOnly", "InvalidPagesOnlyParameter", true);
            int rowLimit = ParseRowLimit(q["rowlimit"]);

            // Gehört dem Anfragekontext und ist bereits als aufrufender Benutzer geöffnet -
            // wird deshalb niemals freigegeben.
            SPSite site = SPContext.Current.Site;
            string siteRoot = SiteRootPath(site);

            // Vorab geprüft: Eine URL außerhalb dieser Websitesammlung ist ein Fehler des Aufrufers,
            // kein Ergebnis.
            var targets = new List<string>();
            foreach (string raw in rawFiles)
            {
                string serverRelativeUrl = NormalizeToServerRelative(raw);
                RequireInsideSite(site, serverRelativeUrl, siteRoot);
                targets.Add(serverRelativeUrl);
            }

            var webCache = new Dictionary<Guid, SPWeb>();

            // Ohne diese Umschaltung leitet SharePoint bei fehlender Berechtigung intern auf die
            // Zugriffsverweigert-Seite um. Der dabei ausgelöste ThreadAbortException lässt sich
            // nicht abfangen und beendet die Anfrage mit 500, statt dass der Verweis herausgefiltert
            // werden kann. Mit false kommt stattdessen eine normale UnauthorizedAccessException.
            bool zugriffsfehlerAbfangen = SPSecurity.CatchAccessDeniedException;
            SPSecurity.CatchAccessDeniedException = false;

            try
            {
                var blocks = new List<Dictionary<string, object>>();
                foreach (string target in targets)
                {
                    blocks.Add(ProcessTarget(site, target, webCache, wantBackward, wantForward, pagesOnly, rowLimit));
                }

                var envelope = new Dictionary<string, object>();
                envelope["value"] = blocks;

                var serializer = new JavaScriptSerializer();
                serializer.MaxJsonLength = int.MaxValue;
                return serializer.Serialize(envelope);
            }
            finally
            {
                SPSecurity.CatchAccessDeniedException = zugriffsfehlerAbfangen;

                foreach (SPWeb web in webCache.Values)
                {
                    web.Dispose();
                }
            }
        }

        /// <summary>
        /// Übersetzt den JSON-Rumpf eines POST in dieselbe Form, welche die Abfragezeichenfolge
        /// liefert. Dadurch gelten für GET und POST unverändert dieselbe Prüfung, dieselben Codes
        /// und dieselben Meldungen.
        /// </summary>
        private static NameValueCollection ReadJsonBody(HttpContext context)
        {
            string raw = ReadBody(context);
            if (raw.Trim().Length == 0)
            {
                throw new RequestException(
                    "EmptyRequestBody",
                    "The request body is empty. Send a JSON object with a 'files' array.");
            }

            JsonRequest parsed;
            try
            {
                parsed = new JavaScriptSerializer().Deserialize<JsonRequest>(raw);
            }
            catch (ArgumentException)
            {
                throw new RequestException("MalformedRequestBody", MalformedBodyMessage);
            }
            catch (InvalidOperationException)
            {
                throw new RequestException("MalformedRequestBody", MalformedBodyMessage);
            }

            if (parsed == null)
            {
                throw new RequestException("MalformedRequestBody", MalformedBodyMessage);
            }

            var values = new NameValueCollection();
            if (parsed.files != null)
            {
                foreach (string file in parsed.files)
                {
                    values.Add("file", file ?? string.Empty);
                }
            }

            // Nicht gesetzte Werte bleiben weg, damit die Vorgaben der Auswertung greifen.
            if (parsed.direction != null)
            {
                values["direction"] = parsed.direction;
            }

            if (parsed.pagesOnly.HasValue)
            {
                values["pagesOnly"] = parsed.pagesOnly.Value ? "true" : "false";
            }

            if (parsed.rowlimit.HasValue)
            {
                values["rowlimit"] = parsed.rowlimit.Value.ToString(CultureInfo.InvariantCulture);
            }

            return values;
        }

        private static string ReadBody(HttpContext context)
        {
            System.IO.Stream stream = context.Request.InputStream;
            if (stream.CanSeek)
            {
                stream.Position = 0;
            }

            // Kein using: Der Anfragestrom gehört ASP.NET und wird von dort geschlossen.
            var reader = new System.IO.StreamReader(stream, context.Request.ContentEncoding);
            return reader.ReadToEnd();
        }

        private static Dictionary<string, object> ProcessTarget(
            SPSite site,
            string serverRelativeUrl,
            Dictionary<Guid, SPWeb> webCache,
            bool wantBackward,
            bool wantForward,
            bool pagesOnly,
            int rowLimit)
        {
            var block = new Dictionary<string, object>();

            try
            {
                SPWeb web = GetWebByUrl(site, serverRelativeUrl, webCache);
                SPFile file = web.GetFile(serverRelativeUrl);

                if (!file.Exists)
                {
                    block["target"] = MinimalTarget(serverRelativeUrl);
                    block["error"] = HandlerUtil.CreateError("The file was not found.", "NotFound");
                    return block;
                }

                block["target"] = BuildTarget(site, web, file);

                if (wantBackward)
                {
                    block["backward"] = BuildLinkBlock(site, file.BackwardLinks, webCache, true, pagesOnly, rowLimit);
                }

                if (wantForward)
                {
                    block["forward"] = BuildLinkBlock(site, file.ForwardLinks, webCache, false, false, rowLimit);
                }

                block["error"] = null;
            }
            catch (UnauthorizedAccessException)
            {
                block["target"] = MinimalTarget(serverRelativeUrl);
                block["error"] = HandlerUtil.CreateError("Access denied.", "AccessDenied");
            }
            catch (System.IO.FileNotFoundException)
            {
                block["target"] = MinimalTarget(serverRelativeUrl);
                block["error"] = HandlerUtil.CreateError("The file or its web was not found.", "NotFound");
            }
            catch (ArgumentException)
            {
                block["target"] = MinimalTarget(serverRelativeUrl);
                block["error"] = HandlerUtil.CreateError("The file or its web was not found.", "NotFound");
            }
            catch (SPException ex)
            {
                // Ein Datenfehler an einem einzelnen Ziel darf den ganzen Stapel nicht kippen.
                HandlerUtil.LogToUls(ex);
                block["target"] = MinimalTarget(serverRelativeUrl);
                block["error"] = HandlerUtil.CreateError("The references could not be read.", "UnexpectedError");
            }

            return block;
        }

        /// <summary>
        /// Fasst eine Verweissammlung zu je einer Zeile pro Ziel- beziehungsweise Quell-URL zusammen.
        /// Mit <paramref name="trimUnreadable"/> werden die Rechte des Aufrufers durchgesetzt: Die
        /// Verweistabelle selbst ist nicht rechtegefiltert, deshalb werden Zeilen, die der Aufrufer
        /// nicht lesen darf, verworfen und gezählt.
        /// </summary>
        private static Dictionary<string, object> BuildLinkBlock(
            SPSite site,
            SPLinkCollection links,
            Dictionary<Guid, SPWeb> webCache,
            bool trimUnreadable,
            bool pagesOnly,
            int rowLimit)
        {
            int totalLinkCount = links.Count;

            var order = new List<string>();
            var grouped = new Dictionary<string, List<SPLink>>(StringComparer.OrdinalIgnoreCase);

            foreach (SPLink link in links)
            {
                string key = !string.IsNullOrEmpty(link.ServerRelativeUrl) ? link.ServerRelativeUrl : link.Url;
                if (string.IsNullOrEmpty(key))
                {
                    continue;
                }

                List<SPLink> bucket;
                if (!grouped.TryGetValue(key, out bucket))
                {
                    bucket = new List<SPLink>();
                    grouped[key] = bucket;
                    order.Add(key);
                }

                bucket.Add(link);
            }

            int trimmedCount = 0;
            var rows = new List<Dictionary<string, object>>();

            foreach (string key in order)
            {
                if (pagesOnly && !IsPageOrListItemUrl(key))
                {
                    continue;
                }

                List<SPLink> bucket = grouped[key];
                SPLink first = bucket[0];

                SPWeb linkedWeb = null;
                SPFile linkedFile = null;
                bool denied = false;

                if (!string.IsNullOrEmpty(first.ServerRelativeUrl))
                {
                    try
                    {
                        linkedWeb = GetWeb(site, first.WebId, webCache);
                        SPFile candidate = linkedWeb.GetFile(first.ServerRelativeUrl);
                        if (candidate.Exists)
                        {
                            linkedFile = candidate;
                        }
                    }
                    catch (Exception ex)
                    {
                        // Konservativ: Was sich nicht aufloesen laesst, gilt als gesperrt und wird
                        // gezählt. Ein Verweis darf niemals unbemerkt verschwinden.
                        HandlerUtil.LogToUls(ex);
                        denied = true;
                        linkedWeb = null;
                    }
                }

                if (trimUnreadable && linkedFile == null)
                {
                    // SPFile.Exists ist auch dann false, wenn der Aufrufer die Datei bloß nicht
                    // sehen darf - SharePoint wirft dabei keine Ausnahme. IsBroken stammt aus der
                    // Verweistabelle und ist benutzerunabhängig, unterscheidet also beides:
                    // nicht defekt heißt, die Datei existiert und ist nur gesperrt. Ein defekter
                    // Verweis ist dagegen ein veralteter Eintrag und wird still verworfen.
                    if (denied || !first.IsBroken)
                    {
                        trimmedCount++;
                    }

                    continue;
                }

                rows.Add(BuildRow(site, linkedWeb, linkedFile, first, bucket));
            }

            rows.Sort(CompareRows);

            bool truncated = rows.Count > rowLimit;
            if (truncated)
            {
                rows.RemoveRange(rowLimit, rows.Count - rowLimit);
            }

            var block = new Dictionary<string, object>();
            block["value"] = rows;
            block["totalLinkCount"] = totalLinkCount;
            block["trimmedCount"] = trimmedCount;
            block["truncated"] = truncated;
            return block;
        }

        private static Dictionary<string, object> BuildRow(
            SPSite site,
            SPWeb web,
            SPFile file,
            SPLink first,
            List<SPLink> bucket)
        {
            var row = new Dictionary<string, object>();

            row["ServerRelativeUrl"] = first.ServerRelativeUrl;
            row["Url"] = !string.IsNullOrEmpty(first.Url)
                ? first.Url
                : (!string.IsNullOrEmpty(first.ServerRelativeUrl) ? site.MakeFullUrl(first.ServerRelativeUrl) : null);
            row["OccurrenceCount"] = bucket.Count;
            row["WebId"] = first.WebId != Guid.Empty ? first.WebId.ToString("D") : null;
            row["WebUrl"] = web != null ? web.Url : null;
            row["WebTitle"] = web != null ? web.Title : null;

            row["Name"] = null;
            row["Title"] = null;
            row["TimeLastModified"] = null;
            row["UIVersionLabel"] = null;
            row["Level"] = null;
            row["ModifiedBy"] = null;
            row["ListId"] = null;
            row["ListTitle"] = null;
            row["ListUrl"] = null;
            row["ListTemplate"] = null;
            row["ItemId"] = null;
            row["EditUrl"] = null;
            row["Kind"] = "file";
            row["Resolved"] = file != null;

            if (file != null)
            {
                SPListItem item = TryGetItem(file);

                row["Name"] = file.Name;
                row["Title"] = ResolveTitle(file);
                row["TimeLastModified"] = HandlerUtil.ToIso8601Utc(file.TimeLastModified);
                row["UIVersionLabel"] = file.UIVersionLabel;
                row["Level"] = file.Level.ToString();
                row["ModifiedBy"] = TryGetModifiedBy(file, item);

                if (item != null)
                {
                    SPList list = item.ParentList;
                    row["ListId"] = list.ID.ToString("D");
                    row["ListTitle"] = list.Title;
                    row["ListUrl"] = list.RootFolder.ServerRelativeUrl;
                    row["ListTemplate"] = (int)list.BaseTemplate;
                    row["ItemId"] = item.ID;

                    if (list.BaseType != SPBaseType.DocumentLibrary)
                    {
                        // Listenelement: Die Rohadresse <ID>_.000 ist für Redakteure wertlos,
                        // deshalb auf die Anzeige- und Bearbeitungsformulare umbiegen.
                        row["Kind"] = "listItem";
                        row["Url"] = site.MakeFullUrl(list.DefaultDisplayFormUrl) + "?ID=" + item.ID;
                        row["EditUrl"] = site.MakeFullUrl(list.DefaultEditFormUrl) + "?ID=" + item.ID;
                    }
                    else
                    {
                        if (IsAspxPage(file.ServerRelativeUrl))
                        {
                            row["Kind"] = "page";
                        }

                        if ((int)list.BaseTemplate == PublishingPagesTemplate)
                        {
                            row["EditUrl"] = site.MakeFullUrl(file.ServerRelativeUrl) +
                                "?ControlMode=Edit&DisplayMode=Design";
                        }
                    }
                }
                else if (IsAspxPage(file.ServerRelativeUrl))
                {
                    row["Kind"] = "page";
                }
            }

            row["Links"] = BuildRawLinks(bucket);
            return row;
        }

        private static List<Dictionary<string, object>> BuildRawLinks(List<SPLink> bucket)
        {
            var links = new List<Dictionary<string, object>>();

            foreach (SPLink link in bucket)
            {
                var raw = new Dictionary<string, object>();
                raw["Url"] = link.Url;
                raw["ServerRelativeUrl"] = link.ServerRelativeUrl;
                raw["UrlParameter"] = link.UrlParameter;
                raw["IsBroken"] = link.IsBroken;
                raw["IsInternal"] = link.IsInternal;
                raw["IsToFolder"] = link.IsToFolder;
                raw["WebId"] = link.WebId.ToString("D");
                links.Add(raw);
            }

            return links;
        }

        /// <summary>
        /// SPFile.ModifiedBy schlägt den Anmeldenamen in der Benutzersammlung nach und wirft eine
        /// SPException, sobald das Konto dort nicht mehr auflöst. Das Feld Editor trägt den
        /// Anzeigenamen als Text bei sich und kommt ohne Nachschlagen aus - es rettet den Namen,
        /// solange die Benutzerinformationsliste ihn noch führt.
        /// </summary>
        private static Dictionary<string, object> TryGetModifiedBy(SPFile file, SPListItem item)
        {
            try
            {
                return BuildUser(file.ModifiedBy);
            }
            catch (SPException)
            {
                return UserFromEditorField(item);
            }
        }

        private static Dictionary<string, object> UserFromEditorField(SPListItem item)
        {
            if (item == null)
            {
                return null;
            }

            try
            {
                object roh = item["Editor"];
                if (roh == null)
                {
                    return null;
                }

                var editor = new SPFieldUserValue(item.Web, roh.ToString());
                if (string.IsNullOrEmpty(editor.LookupValue))
                {
                    return null;
                }

                var value = new Dictionary<string, object>();
                value["Id"] = editor.LookupId;
                value["LoginName"] = null;
                value["Title"] = editor.LookupValue;
                value["Email"] = null;
                return value;
            }
            catch (ArgumentException)
            {
                return null;
            }
            catch (SPException)
            {
                return null;
            }
        }

        private static Dictionary<string, object> BuildTarget(SPSite site, SPWeb web, SPFile file)
        {
            var target = new Dictionary<string, object>();
            target["ServerRelativeUrl"] = file.ServerRelativeUrl;
            target["Url"] = site.MakeFullUrl(file.ServerRelativeUrl);
            target["Name"] = file.Name;
            target["Title"] = ResolveTitle(file);
            target["UniqueId"] = file.UniqueId.ToString("D");
            target["WebUrl"] = web.Url;
            target["WebTitle"] = web.Title;
            target["ListTitle"] = null;
            target["Exists"] = true;

            SPListItem item = TryGetItem(file);
            if (item != null)
            {
                target["ListTitle"] = item.ParentList.Title;
            }

            return target;
        }

        private static Dictionary<string, object> MinimalTarget(string serverRelativeUrl)
        {
            var target = new Dictionary<string, object>();
            target["ServerRelativeUrl"] = serverRelativeUrl;
            target["Exists"] = false;
            return target;
        }

        private static Dictionary<string, object> BuildUser(SPUser user)
        {
            if (user == null)
            {
                return null;
            }

            var value = new Dictionary<string, object>();
            value["Id"] = user.ID;
            value["LoginName"] = user.LoginName;
            value["Title"] = user.Name;
            value["Email"] = user.Email;
            return value;
        }

        /// <summary>
        /// Liefert das Listenelement zu einer Datei. Nicht über InDocumentLibrary prüfen: Bei
        /// Listenelementen ist diese Eigenschaft false, obwohl Item sehr wohl auflöst.
        /// </summary>
        private static SPListItem TryGetItem(SPFile file)
        {
            if (file == null)
            {
                return null;
            }

            try
            {
                return file.Item;
            }
            catch (ArgumentException)
            {
                return null;
            }
            catch (InvalidOperationException)
            {
                return null;
            }
        }

        private static string ResolveTitle(SPFile file)
        {
            SPListItem item = TryGetItem(file);
            if (item != null)
            {
                object title = item["Title"];
                if (title != null && title.ToString().Length > 0)
                {
                    return title.ToString();
                }
            }

            return !string.IsNullOrEmpty(file.Title) ? file.Title : file.Name;
        }

        private static SPWeb GetWeb(SPSite site, Guid webId, Dictionary<Guid, SPWeb> cache)
        {
            SPWeb web;
            if (cache.TryGetValue(webId, out web))
            {
                return web;
            }

            web = site.OpenWeb(webId);
            cache[webId] = web;
            return web;
        }

        private static SPWeb GetWebByUrl(SPSite site, string serverRelativeUrl, Dictionary<Guid, SPWeb> cache)
        {
            SPWeb opened = site.OpenWeb(serverRelativeUrl, false);

            SPWeb cached;
            if (cache.TryGetValue(opened.ID, out cached))
            {
                opened.Dispose();
                return cached;
            }

            cache[opened.ID] = opened;
            return opened;
        }

        private static int CompareRows(Dictionary<string, object> a, Dictionary<string, object> b)
        {
            int byWeb = string.Compare(AsString(a, "WebUrl"), AsString(b, "WebUrl"), StringComparison.CurrentCultureIgnoreCase);
            if (byWeb != 0)
            {
                return byWeb;
            }

            int byTitle = string.Compare(AsString(a, "Title"), AsString(b, "Title"), StringComparison.CurrentCultureIgnoreCase);
            if (byTitle != 0)
            {
                return byTitle;
            }

            return string.Compare(AsString(a, "Url"), AsString(b, "Url"), StringComparison.CurrentCultureIgnoreCase);
        }

        private static string AsString(Dictionary<string, object> row, string key)
        {
            object value;
            if (!row.TryGetValue(key, out value) || value == null)
            {
                return string.Empty;
            }

            return value.ToString();
        }

        private static string SiteRootPath(SPSite site)
        {
            string root = site.ServerRelativeUrl;
            if (string.IsNullOrEmpty(root) || root == "/")
            {
                return string.Empty;
            }

            return root.TrimEnd('/');
        }

        private static string NormalizeToServerRelative(string value)
        {
            if (string.IsNullOrEmpty(value) || value.Trim().Length == 0)
            {
                throw new RequestException("EmptyFileParameter", "Parameter 'file' must not be empty.");
            }

            string trimmed = value.Trim();

            Uri absolute;
            if (Uri.TryCreate(trimmed, UriKind.Absolute, out absolute))
            {
                if (absolute.Scheme != Uri.UriSchemeHttp && absolute.Scheme != Uri.UriSchemeHttps)
                {
                    throw new RequestException("InvalidFileParameter", InvalidFileMessage, trimmed);
                }

                return Uri.UnescapeDataString(absolute.AbsolutePath);
            }

            if (trimmed.StartsWith("/", StringComparison.Ordinal))
            {
                return trimmed;
            }

            throw new RequestException("InvalidFileParameter", InvalidFileMessage, trimmed);
        }

        private static void RequireInsideSite(SPSite site, string serverRelativeUrl, string siteRoot)
        {
            if (!IsInsideSiteCollection(site, serverRelativeUrl, siteRoot))
            {
                throw new RequestException(
                    "FileOutsideSiteCollection",
                    "The requested file is not inside the site collection this endpoint was called on. " +
                    "Backward links are recorded per site collection, so call the handler under the site " +
                    "collection that contains the file, e.g. " +
                    "https://<host>/sites/<site>/_vti_bin/ReferenceFinder/FindReferences.ashx.",
                    serverRelativeUrl);
            }
        }

        /// <summary>
        /// Prüft, ob eine serverrelative URL in der aufgerufenen Websitesammlung liegt.
        /// Bei der Stammwebsitesammlung reicht ein Präfixvergleich nicht: Deren Pfad ist "/",
        /// also fängt jede URL damit an. Alles unterhalb eines verwalteten Pfades - typisch
        /// /sites/ und /personal/ - gehört dort aber zu einer anderen Websitesammlung.
        /// </summary>
        private static bool IsInsideSiteCollection(SPSite site, string serverRelativeUrl, string siteRoot)
        {
            if (siteRoot.Length > 0)
            {
                return serverRelativeUrl.StartsWith(siteRoot + "/", StringComparison.OrdinalIgnoreCase);
            }

            if (!serverRelativeUrl.StartsWith("/", StringComparison.Ordinal))
            {
                return false;
            }

            foreach (SPPrefix prefix in site.WebApplication.Prefixes)
            {
                if (string.IsNullOrEmpty(prefix.Name))
                {
                    continue;
                }

                if (serverRelativeUrl.StartsWith("/" + prefix.Name + "/", StringComparison.OrdinalIgnoreCase))
                {
                    return false;
                }
            }

            return true;
        }

        private static void ParseDirection(string value, out bool backward, out bool forward)
        {
            if (string.IsNullOrEmpty(value) || string.Equals(value, "backward", StringComparison.OrdinalIgnoreCase))
            {
                backward = true;
                forward = false;
                return;
            }

            if (string.Equals(value, "forward", StringComparison.OrdinalIgnoreCase))
            {
                backward = false;
                forward = true;
                return;
            }

            if (string.Equals(value, "both", StringComparison.OrdinalIgnoreCase))
            {
                backward = true;
                forward = true;
                return;
            }

            throw new RequestException(
                "InvalidDirectionParameter",
                "Parameter 'direction' must be 'backward', 'forward' or 'both'.");
        }

        private static bool ParseBool(string value, string parameterName, string code, bool fallback)
        {
            if (string.IsNullOrEmpty(value))
            {
                return fallback;
            }

            if (string.Equals(value, "true", StringComparison.OrdinalIgnoreCase) || value == "1")
            {
                return true;
            }

            if (string.Equals(value, "false", StringComparison.OrdinalIgnoreCase) || value == "0")
            {
                return false;
            }

            throw new RequestException(code, "Parameter '" + parameterName + "' must be true/false or 1/0.", value);
        }

        private static int ParseRowLimit(string value)
        {
            if (string.IsNullOrEmpty(value))
            {
                return MaxRowsPerDirection;
            }

            int parsed;
            if (!int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out parsed) || parsed <= 0)
            {
                throw new RequestException(
                    "InvalidRowLimitParameter",
                    "Parameter 'rowlimit' must be a positive integer.",
                    value);
            }

            return Math.Min(parsed, MaxRowsPerDirection);
        }

        /// <summary>
        /// Entscheidet, ob eine URL als „Seite" gilt. Neben .aspx-Seiten zählen auch Listenelemente:
        /// Die Verweistabelle führt sie als Pseudodokument &lt;ID&gt;_.000, nicht als DispForm.aspx.
        /// Ohne diesen Zweig verschwinden Verweise aus Rich-Text-Feldern von Listenelementen
        /// unbemerkt - genau der Fall, vor dem ein Redakteur gewarnt werden muss.
        /// </summary>
        private static bool IsPageOrListItemUrl(string url)
        {
            int query = url.IndexOf('?');
            string path = query >= 0 ? url.Substring(0, query) : url;

            return path.EndsWith(".aspx", StringComparison.OrdinalIgnoreCase) ||
                   path.EndsWith("_.000", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Fehler, den der Aufrufer selbst verursacht hat. Bewusst nicht von ArgumentException
        /// abgeleitet, damit eine ArgumentException aus dem Objektmodell nicht als Vertragsfehler
        /// durchgeht.
        /// </summary>
        private sealed class RequestException : Exception
        {
            public RequestException(string code, string message)
                : this(code, message, null)
            {
            }

            public RequestException(string code, string message, string value)
                : base(message)
            {
                Code = code;
                Value = value;
            }

            public string Code { get; private set; }

            public string Value { get; private set; }
        }

        /// <summary>
        /// Rumpf einer POST-Anfrage. Kleingeschrieben, weil JavaScriptSerializer die Namen
        /// unverändert abgleicht und kein Umbenennungsattribut kennt.
        /// </summary>
        private sealed class JsonRequest
        {
            public string[] files { get; set; }

            public string direction { get; set; }

            public bool? pagesOnly { get; set; }

            public int? rowlimit { get; set; }
        }

        private static bool IsAspxPage(string url)
        {
            int query = url.IndexOf('?');
            string path = query >= 0 ? url.Substring(0, query) : url;
            return path.EndsWith(".aspx", StringComparison.OrdinalIgnoreCase);
        }
    }
}
