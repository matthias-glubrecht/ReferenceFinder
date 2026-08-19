<%@ Page Language="C#" DynamicMasterPageFile="~masterurl/default.master"
    Inherits="Microsoft.SharePoint.WebControls.LayoutsPageBase, Microsoft.SharePoint, Version=16.0.0.0, Culture=neutral, PublicKeyToken=71e9bce111e9429c" %>
<%@ Register TagPrefix="SharePoint" Namespace="Microsoft.SharePoint.WebControls" Assembly="Microsoft.SharePoint, Version=16.0.0.0, Culture=neutral, PublicKeyToken=71e9bce111e9429c" %>
<%@ Register TagPrefix="wssuc" TagName="TopNavBar" src="~/_controltemplates/15/TopNavBar.ascx" %>

<%-- Systemmasterseite der Website, wie in Microsofts eigenen Layouts-Seiten (reghost.aspx).
     application.master rendert stattdessen die alte v4-Chromleiste ohne Suitebar. --%>

<asp:Content ContentPlaceHolderID="PlaceHolderAdditionalPageHead" runat="server">
    <%-- Bewusst relativ zur Seite und nicht serverrelativ: "/_layouts/15/..." landet an der Wurzel
         der Webanwendung. Dort muss es keine Websitesammlung geben, und wer hier arbeitet, hat auf
         die Wurzel womöglich keinen Zugriff. Relativ bleibt alles in derselben Websitesammlung. --%>
    <link rel="stylesheet" type="text/css" href="reference-finder-page.css" />
    <style type="text/css">
        /* Microsofts eigene Unterseiten (mngfield.aspx) setzen den 16-Pixel-Pfeil auf die
           Schriftlinie. In der 2,2fachen Titelschrift sitzt er damit deutlich unter der Mitte
           der Versalien; dieser Wert hebt ihn dorthin. */
        #rfTitelpfad > span { vertical-align: 0.15em; }
    </style>
</asp:Content>

<asp:Content ContentPlaceHolderID="PlaceHolderPageTitle" runat="server">
    Verweise und Referenzen
</asp:Content>

<%-- Der Websitename steht unter dieser Masterseite im Websitesymbol, nicht im Titel. Hier steht
     deshalb nur der Pfad ab den Websiteeinstellungen — genau wie bei deren Unterseiten. --%>
<asp:Content ContentPlaceHolderID="PlaceHolderPageTitleInTitleArea" runat="server">
    <span id="rfTitelpfad">
        <SharePoint:SPLinkButton runat="server" id="rfSettingsLink" NavigateUrl="~site/_layouts/15/settings.aspx">
            <SharePoint:EncodedLiteral runat="server" text="<%$Resources:wss,settings_pagetitle%>" EncodeMethod="HtmlEncode" />
        </SharePoint:SPLinkButton>
        <SharePoint:ClusteredDirectionalSeparatorArrow runat="server" />
        Verweise und Referenzen
    </span>
</asp:Content>

<asp:Content ContentPlaceHolderID="PlaceHolderTopNavBar" runat="server">
    <wssuc:TopNavBar id="IdTopNavBar" runat="server" Version="4" ShouldUseExtra="true" />
</asp:Content>

<%-- TopNavBar bringt die Oberlinks selbst mit; ohne diese leeren Blöcke erschienen sie doppelt,
     dazu ein Suchfeld, das die Websiteeinstellungen auch nicht haben. --%>
<asp:Content ContentPlaceHolderID="PlaceHolderHorizontalNav" runat="server" />
<asp:Content ContentPlaceHolderID="PlaceHolderSearchArea" runat="server" />
<asp:Content ContentPlaceHolderID="PlaceHolderPageDescription" runat="server" />

<asp:Content ContentPlaceHolderID="PlaceHolderMain" runat="server">
    <div id="referenceFinderRoot">
        <div id="referenceFinderFallback" style="padding: 12px; color: #a80000;">
            Die Oberfläche konnte nicht geladen werden. Bitte prüfen, ob die Farmlösung
            ReferenceFinder.wsp vollständig bereitgestellt ist.
        </div>
    </div>
    <script type="text/javascript" src="reference-finder-page.js"></script>
</asp:Content>
