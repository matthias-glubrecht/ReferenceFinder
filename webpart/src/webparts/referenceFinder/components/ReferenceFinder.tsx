import * as React from 'react';
import { Pivot, PivotItem } from 'office-ui-fabric-react/lib/Pivot';
import { DetailsList, IColumn, Selection, SelectionMode } from 'office-ui-fabric-react/lib/DetailsList';
import { Breadcrumb, IBreadcrumbItem } from 'office-ui-fabric-react/lib/Breadcrumb';
import { CommandBar } from 'office-ui-fabric-react/lib/CommandBar';
import { IContextualMenuItem } from 'office-ui-fabric-react/lib/ContextualMenu';
import { MessageBar, MessageBarType } from 'office-ui-fabric-react/lib/MessageBar';
import { MessageBarButton } from 'office-ui-fabric-react/lib/Button';
import { Spinner, SpinnerSize } from 'office-ui-fabric-react/lib/Spinner';
import { Link } from 'office-ui-fabric-react/lib/Link';
import * as strings from 'ReferenceFinderWebPartStrings';
import styles from './ReferenceFinder.module.scss';
import { IReferenceFinderProps } from './IReferenceFinderProps';
import { NavigationTree } from './NavigationTree';
import { LeerHinweis } from './LeerHinweis';
import { Splitter } from './Splitter';
import { ReferencePanel } from './ReferencePanel';
import { DeleteDialog } from './DeleteDialog';
import { BrokenLinksView } from './BrokenLinksView';
import { ITreeNode, IFileEntry, NodeKind, IDeleteResult, MAX_DATEIEN } from '../models/IBrowse';
import { IReferenceBlock } from '../models/IReference';
import { SharePointService } from '../services/SharePointService';
import { ReferenceService } from '../services/ReferenceService';

// Web Part und Layouts-Seite binden dieselbe Komponente ein und teilen sich damit den
// Schlüssel von selbst - eine einmal gezogene Breite gilt an beiden Stellen.
const BREITE_SCHLUESSEL: string = 'ReferenceFinder.BaumBreite';
const BREITE_VORGABE: number = 320;
const BREITE_MIN: number = 200;
const BREITE_MAX: number = 640;

// Luft unterhalb des Werkzeugs, damit die Seite nicht bis auf den letzten Bildpunkt gefüllt ist.
const RAND_UNTEN: number = 24;
const HOEHE_MIN: number = 300;

export interface IReferenceFinderState {
  nodes: ITreeNode[];
  selectedNode: ITreeNode;
  files: IFileEntry[];
  selectedFiles: IFileEntry[];
  loadingFiles: boolean;
  checking: boolean;
  error: string;
  panelOpen: boolean;
  panelLoading: boolean;
  panelFileName: string;
  panelBlock: IReferenceBlock;
  deleteOpen: boolean;
  deleting: boolean;
  deleteResults: IDeleteResult[];
  /** Wahr, wenn der Ordner mehr Dateien enthält, als die Anzeigegrenze zulässt. */
  weitereDateien: boolean;
  /** Steuert nur die Anzeige des Befehls; die eigentliche Prüfung macht SharePoint beim Löschen. */
  mayDelete: boolean;
  /** Breite der Baumspalte in Pixeln, vom Benutzer ziehbar. */
  baumBreite: number;
  /** Gemessener Platz unterhalb des jeweiligen Kastens; 0 bedeutet noch nicht gemessen. */
  baumHoehe: number;
  listeHoehe: number;
}

export default class ReferenceFinder extends React.Component<IReferenceFinderProps, IReferenceFinderState> {
  private spService: SharePointService;
  private refService: ReferenceService;
  private selection: Selection;
  private columns: IColumn[];
  /** Je Website einmal ermittelt; der Baum wechselt beim Navigieren die Website. */
  private deleteRechte: { [webUrl: string]: boolean } = {};
  private baumBox: HTMLDivElement;
  private listeBox: HTMLDivElement;

  constructor(props: IReferenceFinderProps) {
    super(props);

    this.spService = new SharePointService(props.httpClient);
    this.refService = new ReferenceService(props.httpClient, props.siteAbsoluteUrl);

    this.selection = new Selection({
      onSelectionChanged: () => {
        this.setState({ selectedFiles: this.selection.getSelection() as IFileEntry[] });
      }
    });

    this.columns = this.buildColumns();

    this.state = {
      nodes: [],
      selectedNode: undefined,
      files: [],
      selectedFiles: [],
      loadingFiles: false,
      checking: false,
      error: undefined,
      panelOpen: false,
      panelLoading: false,
      panelFileName: undefined,
      panelBlock: undefined,
      deleteOpen: false,
      deleting: false,
      deleteResults: [],
      weitereDateien: false,
      mayDelete: false,
      baumBreite: this.leseBreite(),
      baumHoehe: 0,
      listeHoehe: 0
    };
  }

  public componentDidMount(): void {
    const root: ITreeNode = {
      key: NodeKind.Web + '|' + this.props.webAbsoluteUrl,
      kind: NodeKind.Web,
      title: this.props.webTitle,
      serverRelativeUrl: this.props.webAbsoluteUrl,
      webUrl: this.props.webAbsoluteUrl,
      children: [],
      loaded: false,
      loading: false,
      expanded: true
    };

    this.setState({ nodes: [root] });
    this.loadChildren(root);
    this.loadDeletePermission(this.props.webAbsoluteUrl);

    window.addEventListener('resize', this.hoehenMessen);
    this.hoehenMessen();
  }

  public componentWillUnmount(): void {
    window.removeEventListener('resize', this.hoehenMessen);
  }

  // Der Platz ändert sich auch ohne Fensteränderung - etwa wenn ein Hinweisbalken erscheint.
  public componentDidUpdate(): void {
    this.hoehenMessen();
  }

  public render(): JSX.Element {
    return (
      <div className={styles.referenceFinder}>
        {this.state.error && <MessageBar messageBarType={MessageBarType.error}>{this.state.error}</MessageBar>}
        {this.renderDeleteResults()}

        <div className={styles.layout}>
          <div
            className={styles.tree}
            ref={this.setBaumBox}
            style={{
              flexBasis: this.state.baumBreite + 'px',
              maxWidth: this.state.baumBreite + 'px',
              maxHeight: this.state.baumHoehe > 0 ? this.state.baumHoehe + 'px' : undefined
            }}
          >
            <NavigationTree
              nodes={this.state.nodes}
              selectedKey={this.state.selectedNode ? this.state.selectedNode.key : undefined}
              onSelect={this.handleSelectNode}
              onToggle={this.handleToggleNode}
            />
          </div>

          <Splitter
            breite={this.state.baumBreite}
            min={BREITE_MIN}
            max={BREITE_MAX}
            onZiehen={this.zieheBaumBreite}
            onFertig={this.merkeBaumBreite}
          />

          <div className={styles.content}>
            {this.renderPfad()}

            <Pivot>
              <PivotItem linkText={strings.TabContent}>
                <p className={styles.einleitung}>{strings.ContentIntro}</p>
                {this.renderFiles()}
              </PivotItem>

              <PivotItem linkText={strings.TabBrokenLinks}>
                <p className={styles.einleitung}>{strings.BrokenLinksIntro}</p>
                <BrokenLinksView
                  node={this.state.selectedNode}
                  pageSize={this.props.pageSize}
                  spService={this.spService}
                  refService={this.refService}
                />
              </PivotItem>
            </Pivot>
          </div>
        </div>

        <ReferencePanel
          isOpen={this.state.panelOpen}
          fileName={this.state.panelFileName}
          block={this.state.panelBlock}
          loading={this.state.panelLoading}
          onDismiss={this.closePanel}
        />

        <DeleteDialog
          isOpen={this.state.deleteOpen}
          files={this.state.selectedFiles}
          busy={this.state.deleting}
          onConfirm={this.confirmDelete}
          onCancel={this.closeDelete}
        />
      </div>
    );
  }

  private leseBreite(): number {
    try {
      const wert: number = parseInt(window.localStorage.getItem(BREITE_SCHLUESSEL), 10);
      return isNaN(wert) ? BREITE_VORGABE : this.begrenze(wert);
    } catch (e) {
      // Manche Browsereinstellungen sperren den lokalen Speicher und werfen schon beim Lesen.
      return BREITE_VORGABE;
    }
  }

  private setBaumBox = (element: HTMLDivElement): void => {
    this.baumBox = element;
  }

  private setListeBox = (element: HTMLDivElement): void => {
    this.listeBox = element;
  }

  private hoehenMessen = (): void => {
    const baum: number = this.platzUnter(this.baumBox);
    const liste: number = this.platzUnter(this.listeBox);

    // Ohne diesen Vergleich löste jede Messung ein Rendern aus, das erneut misst.
    if (Math.abs(baum - this.state.baumHoehe) > 1 || Math.abs(liste - this.state.listeHoehe) > 1) {
      this.setState({ baumHoehe: baum, listeHoehe: liste });
    }
  }

  /** Platz vom oberen Rand des Kastens bis zum unteren Rand des Fensters. */
  private platzUnter(element: HTMLElement): number {
    if (!element) {
      return 0;
    }

    const oben: number = element.getBoundingClientRect().top;
    return Math.max(HOEHE_MIN, window.innerHeight - oben - RAND_UNTEN);
  }

  private begrenze(breite: number): number {
    return Math.max(BREITE_MIN, Math.min(BREITE_MAX, breite));
  }

  private zieheBaumBreite = (breite: number): void => {
    this.setState({ baumBreite: this.begrenze(breite) });
  }

  private merkeBaumBreite = (breite: number): void => {
    const wert: number = this.begrenze(breite);
    this.setState({ baumBreite: wert });

    try {
      window.localStorage.setItem(BREITE_SCHLUESSEL, String(wert));
    } catch (e) {
      // Ist der Speicher gesperrt, gilt die Breite eben nur für diese Sitzung.
      return;
    }
  }

  private renderFiles(): JSX.Element {
    if (!this.state.selectedNode || this.state.selectedNode.kind === NodeKind.Web) {
      return <LeerHinweis symbol='FabricFolderSearch' text={strings.NoSelectionLabel} />;
    }

    if (this.state.loadingFiles) {
      return <Spinner size={SpinnerSize.large} label={strings.LoadingLabel} />;
    }

    const hasSelection: boolean = this.state.selectedFiles.length > 0;

    const befehle: IContextualMenuItem[] = [
      {
        key: 'check',
        name: strings.CommandCheckReferences,
        icon: 'Link',
        disabled: !hasSelection || this.state.checking,
        onClick: this.checkReferences
      }
    ];

    if (this.state.mayDelete) {
      befehle.push({
        key: 'delete',
        name: strings.CommandDelete,
        icon: 'Delete',
        disabled: !hasSelection,
        onClick: this.openDelete
      });
    }

    befehle.push({
      key: 'refresh',
      name: strings.CommandRefresh,
      icon: 'Refresh',
      onClick: this.refreshFiles
    });

    return (
      <div>
        <CommandBar items={befehle} />

        {this.state.checking && <Spinner size={SpinnerSize.medium} label={strings.LoadingLabel} />}

        {this.state.weitereDateien &&
          <MessageBar
            messageBarType={MessageBarType.warning}
            actions={
              <MessageBarButton onClick={this.showAllFiles}>{strings.ShowAllFilesLabel}</MessageBarButton>
            }
          >
            {strings.MoreFilesLabel.replace('{0}', String(this.state.files.length))}
          </MessageBar>}

        {this.state.files.length === 0
          ? <LeerHinweis symbol='FabricOpenFolderHorizontal' text={strings.EmptyFolderLabel} />
          // Fabric sucht den Scrollbereich zuerst über dieses Attribut und erst danach über
          // overflow. Ohne es gewinnt auf Seiten mit SharePoint-eigenem Gerüst dessen Kasten,
          // und die Liste lädt beim Scrollen keine weiteren Zeilen nach.
          : <div
            className={styles.listScroll}
            data-is-scrollable='true'
            ref={this.setListeBox}
            style={{ maxHeight: this.state.listeHoehe > 0 ? this.state.listeHoehe + 'px' : undefined }}
          >
            <DetailsList
              items={this.state.files}
              columns={this.columns}
              selection={this.selection}
              selectionMode={SelectionMode.multiple}
              compact={true}
              getKey={this.getFileKey}
              // Ohne setKey verwirft DetailsList die Auswahl bei jeder Änderung der items-Referenz.
              // Der Schlüssel des Ordners hält sie beim Aktualisieren der Verweiszahlen.
              setKey={this.state.selectedNode ? this.state.selectedNode.key : 'leer'}
              onItemInvoked={this.showReferences}
            />
          </div>}
      </div>
    );
  }

  private renderPfad(): JSX.Element {
    if (!this.state.selectedNode) {
      return undefined;
    }

    const pfad: ITreeNode[] = this.pfadZu(this.state.nodes, this.state.selectedNode.key);
    const eintraege: IBreadcrumbItem[] = pfad.map((knoten: ITreeNode, i: number) => ({
      key: knoten.key,
      text: knoten.title,
      isCurrentItem: i === pfad.length - 1,
      onClick: (ev?: React.MouseEvent<HTMLElement>) => this.handlePfadKlick(ev, knoten)
    }));

    return (
      <Breadcrumb
        className={styles.pfad}
        items={eintraege}
        maxDisplayedItems={4}
        ariaLabel={strings.PathLabel}
      />
    );
  }

  /** Kette von der Wurzel bis zum Knoten; leer, wenn er nicht im Baum steht. */
  private pfadZu(nodes: ITreeNode[], key: string): ITreeNode[] {
    for (let i: number = 0; i < nodes.length; i++) {
      if (nodes[i].key === key) {
        return [nodes[i]];
      }

      const tiefer: ITreeNode[] = this.pfadZu(nodes[i].children, key);
      if (tiefer.length > 0) {
        return [nodes[i]].concat(tiefer);
      }
    }

    return [];
  }

  private renderDeleteResults(): JSX.Element {
    if (this.state.deleteResults.length === 0) {
      return undefined;
    }

    const failed: IDeleteResult[] = this.state.deleteResults.filter((r: IDeleteResult) => !r.succeeded);
    if (failed.length === 0) {
      return (
        <MessageBar messageBarType={MessageBarType.success} onDismiss={this.clearDeleteResults}>
          {strings.DeleteSuccessLabel}: {this.state.deleteResults.length}
        </MessageBar>
      );
    }

    return (
      <MessageBar messageBarType={MessageBarType.error} onDismiss={this.clearDeleteResults}>
        {strings.DeleteFailedLabel}: {failed.map((r: IDeleteResult) => r.name + ' (' + r.message + ')').join(', ')}
      </MessageBar>
    );
  }

  private buildColumns(): IColumn[] {
    return [
      {
        key: 'name', name: strings.ColumnName, fieldName: 'name',
        minWidth: 200, maxWidth: 420, isResizable: true
      },
      {
        key: 'modified', name: strings.ColumnModified, fieldName: 'timeLastModified',
        minWidth: 120, maxWidth: 160, isResizable: true,
        onRender: (item: IFileEntry) => <span>{this.formatDate(item.timeLastModified)}</span>
      },
      {
        key: 'size', name: strings.ColumnSize, fieldName: 'length',
        minWidth: 80, maxWidth: 100, isResizable: true,
        onRender: (item: IFileEntry) => <span>{this.formatSize(item.length)}</span>
      },
      {
        key: 'references', name: strings.ColumnReferences, fieldName: 'referenceCount',
        minWidth: 110, maxWidth: 140, isResizable: true,
        onRender: (item: IFileEntry) => this.renderReferenceCell(item)
      }
    ];
  }

  private renderReferenceCell(item: IFileEntry): JSX.Element {
    if (item.referenceCount === undefined) {
      return <span style={{ color: '#666' }}>{strings.NotCheckedLabel}</span>;
    }
    if (item.referenceCount < 0) {
      return <span style={{ color: '#a80000' }}>{strings.ErrorGenericLabel}</span>;
    }

    // Verborgene Verweise müssen sichtbar bleiben, auch wenn keine Zeile lesbar ist.
    const versteckt: JSX.Element = item.trimmedCount > 0
      ? <span style={{ color: '#a80000' }} title={strings.DeleteDialogTrimmedWarning}> +{item.trimmedCount}</span>
      : undefined;

    if (item.referenceCount === 0) {
      return <span><span style={{ color: '#107c10' }}>0</span>{versteckt}</span>;
    }

    return (
      <span>
        <Link
          style={{ color: '#a80000', fontWeight: 600 }}
          title={strings.ReferencePanelTitle}
          onClick={(ev: React.MouseEvent<HTMLElement>) => this.openReferences(ev, item)}
        >
          {item.referenceCount}
        </Link>
        {versteckt}
      </span>
    );
  }

  private openReferences = (ev: React.MouseEvent<HTMLElement>, item: IFileEntry): void => {
    this.verhindereAbsenden(ev);
    // Ohne das schaltet der Klick zusätzlich die Zeilenauswahl um.
    ev.stopPropagation();
    this.showReferences(item);
  }

  /**
   * Fabric rendert die Einträge der Befehlsleiste und Link ohne href als <button> ohne
   * type-Attribut. In einem ASP.NET-Formular - der Layouts-Seite und jeder klassischen Seite -
   * gilt der Standardwert submit, der Klick löste also einen Postback aus.
   */
  private verhindereAbsenden(ev?: React.MouseEvent<HTMLElement>): void {
    if (ev) {
      ev.preventDefault();
    }
  }

  private handleSelectNode = (node: ITreeNode): void => {
    this.setState({ selectedNode: node, files: [], selectedFiles: [] });
    this.selection.setAllSelected(false);
    this.loadDeletePermission(node.webUrl);

    if (node.kind !== NodeKind.Web) {
      this.loadFiles(node);
    }

    // Der Name wählt aus und klappt auf. Zugeklappt wird nur über das Chevron - sonst schlösse
    // ein zweiter Klick auf denselben Knoten den halben Baum, während die Auswahl bestehen bleibt.
    if (!node.loaded && !node.loading) {
      node.expanded = true;
      this.loadChildren(node);
    } else if (!node.expanded) {
      node.expanded = true;
      this.refreshTree();
    }
  }

  private handlePfadKlick = (ev: React.MouseEvent<HTMLElement>, node: ITreeNode): void => {
    this.verhindereAbsenden(ev);
    this.handleSelectNode(node);
  }

  /** Das Chevron klappt nur auf und zu; die Auswahl bleibt, wo sie ist. */
  private handleToggleNode = (node: ITreeNode): void => {
    if (!node.loaded && !node.loading) {
      node.expanded = true;
      this.loadChildren(node);
      return;
    }

    node.expanded = !node.expanded;
    this.refreshTree();
  }

  /**
   * Wer nirgends löschen darf, bekommt den Befehl gar nicht erst angeboten. Lässt sich das Recht
   * nicht ermitteln, bleibt er sichtbar - dann endet ein Klick mit einer Berechtigungsmeldung,
   * was ehrlicher ist als ein Befehl, der ohne Begründung fehlt.
   */
  private loadDeletePermission(webUrl: string): void {
    if (this.deleteRechte[webUrl] !== undefined) {
      this.setState({ mayDelete: this.deleteRechte[webUrl] });
      return;
    }

    this.spService
      .mayDelete(webUrl)
      .then((erlaubt: boolean) => {
        this.deleteRechte[webUrl] = erlaubt;
        this.setState({ mayDelete: erlaubt });
      })
      .catch(() => {
        this.deleteRechte[webUrl] = true;
        this.setState({ mayDelete: true });
      });
  }

  private loadChildren(node: ITreeNode): void {
    const loader: Promise<ITreeNode[]> = node.kind === NodeKind.Web
      ? this.loadWebChildren(node)
      : this.spService.getFolders(node.webUrl, node.serverRelativeUrl);

    node.loading = true;
    this.refreshTree();

    loader
      .then((children: ITreeNode[]) => {
        node.children = children;
        node.loaded = true;
        node.loading = false;
        this.refreshTree();
      })
      .catch((error: Error) => {
        node.loaded = true;
        node.loading = false;
        this.setState({ error: error.message || strings.ErrorGenericLabel });
        this.refreshTree();
      });
  }

  /**
   * Die Knoten werden an Ort und Stelle verändert; neu gezeichnet wird über eine frische
   * Feldkopie. Der Zustand muss dafür aus dem Rückruf kommen: setState ist gepuffert, und
   * unmittelbar nach componentDidMount stünde in this.state noch das leere Anfangsfeld.
   */
  private refreshTree(): void {
    this.setState((vorher: IReferenceFinderState) => ({ nodes: vorher.nodes.slice() }));
  }

  private loadWebChildren(node: ITreeNode): Promise<ITreeNode[]> {
    return this.spService
      .getLibraries(node.webUrl, this.props.showHiddenLibraries)
      .then((libraries: ITreeNode[]) => {
        // Unterwebsites aufzuzählen braucht "Verzeichnisse durchsuchen"; dieses Recht fehlt der
        // Berechtigungsstufe "Lesen". Ohne den Auffangzweig verwirft die Kette auch die bereits
        // geladenen Bibliotheken, und der Baum bliebe für Leser vollständig leer.
        return this.spService.getSubWebs(node.webUrl)
          .then((webs: ITreeNode[]) => libraries.concat(webs))
          .catch(() => libraries);
      });
  }

  /**
   * Fordert bewusst eine Datei mehr an, als angezeigt wird: Kommt sie zurück, gibt es weitere.
   * Das kostet keinen zusätzlichen Aufruf - SharePoint kennt bei Dateisammlungen weder einen
   * $count-Endpunkt noch ein brauchbares $inlinecount, beides an der Farm nachgemessen.
   */
  private loadFiles(node: ITreeNode, alle?: boolean): void {
    const grenze: number = alle ? MAX_DATEIEN : this.props.pageSize;
    this.setState({ loadingFiles: true, error: undefined });

    this.spService
      .getFiles(node.webUrl, node.serverRelativeUrl, grenze + 1)
      .then((files: IFileEntry[]) => {
        const weitere: boolean = files.length > grenze;
        this.setState({
          files: weitere ? files.slice(0, grenze) : files,
          weitereDateien: weitere,
          loadingFiles: false
        });
      })
      .catch((error: Error) => {
        this.setState({ loadingFiles: false, error: error.message || strings.ErrorGenericLabel });
      });
  }

  /** Fabric gibt einer Schaltfläche selbst type='button', ein Ereignisparameter erübrigt sich hier. */
  private showAllFiles = (): void => {
    if (this.state.selectedNode) {
      this.loadFiles(this.state.selectedNode, true);
    }
  }

  private refreshFiles = (ev?: React.MouseEvent<HTMLElement>): void => {
    this.verhindereAbsenden(ev);
    if (this.state.selectedNode) {
      this.loadFiles(this.state.selectedNode);
    }
  }

  private checkReferences = (ev?: React.MouseEvent<HTMLElement>): void => {
    this.verhindereAbsenden(ev);
    const targets: IFileEntry[] = this.state.selectedFiles;
    const urls: string[] = targets.map((f: IFileEntry) => f.serverRelativeUrl);

    this.setState({ checking: true, error: undefined });

    this.refService
      .findReferences(urls, 'backward', true)
      .then((blocks: IReferenceBlock[]) => {
        const files: IFileEntry[] = this.state.files.slice();

        blocks.forEach((block: IReferenceBlock, index: number) => {
          const url: string = urls[index];
          const entry: IFileEntry = this.findEntry(files, url);
          if (!entry) {
            return;
          }

          if (block.error || !block.backward) {
            entry.referenceCount = -1;
            entry.trimmedCount = 0;
          } else {
            entry.referenceCount = block.backward.value.length;
            entry.trimmedCount = block.backward.trimmedCount;
          }
        });

        this.setState({ files: files, checking: false });
      })
      .catch((error: Error) => {
        this.setState({ checking: false, error: error.message || strings.ErrorGenericLabel });
      });
  }

  private showReferences = (item: IFileEntry): void => {
    this.setState({ panelOpen: true, panelLoading: true, panelFileName: item.name, panelBlock: undefined });

    this.refService
      .findReferences([item.serverRelativeUrl], 'backward', true)
      .then((blocks: IReferenceBlock[]) => this.setState({ panelLoading: false, panelBlock: blocks[0] }))
      .catch((error: Error) => {
        this.setState({ panelOpen: false, panelLoading: false, error: error.message || strings.ErrorGenericLabel });
      });
  }

  private closePanel = (): void => {
    this.setState({ panelOpen: false, panelBlock: undefined });
  }

  private openDelete = (ev?: React.MouseEvent<HTMLElement>): void => {
    this.verhindereAbsenden(ev);
    this.setState({ deleteOpen: true, deleteResults: [] });
  }

  private closeDelete = (): void => {
    this.setState({ deleteOpen: false });
  }

  private confirmDelete = (): void => {
    const node: ITreeNode = this.state.selectedNode;
    const targets: IFileEntry[] = this.state.selectedFiles;

    this.setState({ deleting: true });

    // Bewusst nacheinander, damit ein Fehler mittendrin einen nachvollziehbaren Zustand hinterlässt.
    let pending: Promise<void> = Promise.resolve();
    const results: IDeleteResult[] = [];

    targets.forEach((file: IFileEntry) => {
      pending = pending.then(() => {
        return this.spService
          .recycleFile(node.webUrl, file.serverRelativeUrl, file.name)
          .then((result: IDeleteResult) => { results.push(result); });
      });
    });

    pending
      .then(() => {
        this.selection.setAllSelected(false);
        this.setState({ deleting: false, deleteOpen: false, deleteResults: results, selectedFiles: [] });
        this.loadFiles(node);
      })
      .catch((error: Error) => {
        this.setState({ deleting: false, deleteOpen: false, error: error.message || strings.ErrorGenericLabel });
      });
  }

  private clearDeleteResults = (): void => {
    this.setState({ deleteResults: [] });
  }

  private getFileKey = (item: IFileEntry): string => {
    return item.serverRelativeUrl;
  }

  private findEntry(files: IFileEntry[], serverRelativeUrl: string): IFileEntry {
    for (let i: number = 0; i < files.length; i++) {
      if (files[i].serverRelativeUrl === serverRelativeUrl) {
        return files[i];
      }
    }
    return undefined;
  }

  private formatDate(value: string): string {
    if (!value) {
      return '';
    }
    const date: Date = new Date(value);
    return isNaN(date.getTime()) ? value : date.toLocaleDateString();
  }

  private formatSize(bytes: number): string {
    if (isNaN(bytes)) {
      return '';
    }
    if (bytes < 1024) {
      return bytes + ' B';
    }
    if (bytes < 1024 * 1024) {
      return Math.round(bytes / 1024) + ' KB';
    }
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }
}
