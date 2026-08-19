using System;
using System.Collections.Generic;
using System.Globalization;
using System.Web;
using System.Web.Script.Serialization;
using Microsoft.SharePoint;
using Microsoft.SharePoint.Administration;

namespace ReferenceFinder
{
    /// <summary>
    /// Gemeinsame Hilfsfunktionen für den nur lesenden ISAPI-Handler (_vti_bin): Fehlerantworten
    /// als JSON, Protokollierung in die ULS-Ablaufverfolgung und Datumsformatierung nach ISO 8601.
    /// </summary>
    internal static class HandlerUtil
    {
        /// <summary>
        /// Formatiert einen Zeitpunkt als ISO 8601 in UTC, zum Beispiel 2026-07-23T09:15:00Z.
        /// </summary>
        public static string ToIso8601Utc(DateTime value)
        {
            return value.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);
        }

        public static Dictionary<string, object> CreateError(string message, string code)
        {
            return CreateError(message, code, null);
        }

        /// <summary>
        /// Baut das Fehlerobjekt, das HTTP-Fehler und Fehler einzelner Ziele gleichermaßen tragen.
        /// <paramref name="value"/> nennt den auslösenden Wert, meist die beanstandete Datei-URL:
        /// Bei bis zu 50 Zielen je Anfrage ist ein Fehler ohne diese Angabe nicht zuzuordnen.
        /// </summary>
        public static Dictionary<string, object> CreateError(string message, string code, string value)
        {
            var error = new Dictionary<string, object>();
            error["code"] = code;
            error["message"] = message;

            if (!string.IsNullOrEmpty(value))
            {
                error["value"] = value;
            }

            return error;
        }

        public static void WriteError(HttpContext context, int status, string message, string code)
        {
            WriteError(context, status, message, code, null);
        }

        /// <summary>
        /// Schreibt einen HTTP-Fehler. Ein Code ist Pflicht, damit kein Fehler entsteht, den der
        /// Aufrufer nur am englischen Text erkennen könnte.
        /// </summary>
        public static void WriteError(HttpContext context, int status, string message, string code, string value)
        {
            context.Response.Clear();
            context.Response.ContentType = "application/json";
            context.Response.StatusCode = status;
            context.Response.TrySkipIisCustomErrors = true;

            var body = new Dictionary<string, object>();
            body["error"] = CreateError(message, code, value);

            var serializer = new JavaScriptSerializer();
            context.Response.Write(serializer.Serialize(body));
        }

        public static void LogToUls(Exception ex)
        {
            try
            {
                var category = new SPDiagnosticsCategory(
                    "ReferenceFinder.FindReferences",
                    TraceSeverity.Unexpected,
                    EventSeverity.Error);

                SPDiagnosticsService.Local.WriteTrace(
                    0,
                    category,
                    TraceSeverity.Unexpected,
                    ex.ToString(),
                    null);
            }
            catch
            {
                // Die Protokollierung darf die eigentliche Antwort niemals verdecken.
            }
        }
    }
}
