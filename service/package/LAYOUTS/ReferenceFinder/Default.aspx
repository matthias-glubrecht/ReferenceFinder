<%@ Page Language="C#" MasterPageFile="~/_layouts/15/application.master"
    Inherits="Microsoft.SharePoint.WebControls.LayoutsPageBase, Microsoft.SharePoint, Version=16.0.0.0, Culture=neutral, PublicKeyToken=71e9bce111e9429c" %>
<%@ Register TagPrefix="SharePoint" Namespace="Microsoft.SharePoint.WebControls" Assembly="Microsoft.SharePoint, Version=16.0.0.0, Culture=neutral, PublicKeyToken=71e9bce111e9429c" %>

<asp:Content ContentPlaceHolderID="PlaceHolderAdditionalPageHead" runat="server">
    <%-- Bewusst relativ zur Seite und nicht serverrelativ: "/_layouts/15/..." landet an der Wurzel
         der Webanwendung. Dort muss es keine Websitesammlung geben, und wer hier arbeitet, hat auf
         die Wurzel womöglich keinen Zugriff. Relativ bleibt alles in derselben Websitesammlung. --%>
    <link rel="stylesheet" type="text/css" href="reference-finder-page.css" />
    <style type="text/css">
        /* Der Trennpfeil ist ein 16 Pixel hohes Inline-Element und säße sonst auf der
           Schriftlinie, also zu hoch für die größere Schrift der Titelzeile. */
        #rfTitelpfad > span { vertical-align: middle; }
    </style>
</asp:Content>

<asp:Content ContentPlaceHolderID="PlaceHolderPageTitle" runat="server">
    Verweise und Referenzen
</asp:Content>

<%-- Den Websitenamen stellt die Masterseite bereits voran. Hier folgt der Rest des Pfades:
     Websiteeinstellungen als anklickbare Zwischenstufe, dann diese Seite. --%>
<asp:Content ContentPlaceHolderID="PlaceHolderPageTitleInTitleArea" runat="server">
    <span id="rfTitelpfad">
        <SharePoint:SPLinkButton runat="server" id="rfSettingsLink" NavigateUrl="~site/_layouts/15/settings.aspx">
            <SharePoint:EncodedLiteral runat="server" text="<%$Resources:wss,settings_pagetitle%>" EncodeMethod="HtmlEncode" />
        </SharePoint:SPLinkButton>
        <SharePoint:ClusteredDirectionalSeparatorArrow runat="server" />
        Verweise und Referenzen
    </span>
</asp:Content>

<%-- Ohne diese leeren Bloecke rendert die Anwendungsseite die Websitenavigation mit. Der
     Eintrag "Links bearbeiten" zeigt dabei die gesamte Symbolgrafik spcommon.png unbeschnitten.
     Microsofts eigene Layouts-Seiten unterdruecken die Navigation genauso. --%>
<asp:Content ContentPlaceHolderID="PlaceHolderTopNavBar" runat="server" />
<asp:Content ContentPlaceHolderID="PlaceHolderLeftNavBar" runat="server" />
<asp:Content ContentPlaceHolderID="PlaceHolderNavSpacer" runat="server" />

<asp:Content ContentPlaceHolderID="PlaceHolderMain" runat="server">
    <div id="referenceFinderRoot">
        <div id="referenceFinderFallback" style="padding: 12px; color: #a80000;">
            Die Oberfläche konnte nicht geladen werden. Bitte prüfen, ob die Farmlösung
            ReferenceFinder.wsp vollständig bereitgestellt ist.
        </div>
    </div>
    <script type="text/javascript" src="reference-finder-page.js"></script>
</asp:Content>
