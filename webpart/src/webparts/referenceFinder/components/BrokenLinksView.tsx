import * as React from 'react';
import { DetailsList, IColumn, SelectionMode } from 'office-ui-fabric-react/lib/DetailsList';
import { MessageBarButton, PrimaryButton } from 'office-ui-fabric-react/lib/Button';
import { MessageBar, MessageBarType } from 'office-ui-fabric-react/lib/MessageBar';
import { Spinner, SpinnerSize } from 'office-ui-fabric-react/lib/Spinner';
import { Link } from 'office-ui-fabric-react/lib/Link';
import * as strings from 'ReferenceFinderWebPartStrings';
import { ITreeNode, IFileEntry, NodeKind, MAX_DATEIEN } from '../models/IBrowse';
import { IReferenceBlock, IReferenceRow, IRawLink } from '../models/IReference';
import { SharePointService } from '../services/SharePointService';
import { ReferenceService } from '../services/ReferenceService';
import styles from './ReferenceFinder.module.scss';

export interface IBrokenLinksViewProps {
  node: ITreeNode;
  pageSize: number;
  spService: SharePointService;
  refService: ReferenceService;
}

export interface IBrokenLinkRow {
  key: string;
  pageUrl: string;
  pageName: string;
  target: string;
}

export interface IBrokenLinksViewState {
  scanning: boolean;
  scanned: boolean;
  rows: IBrokenLinkRow[];
  error: string;
  /** Seitenzahl des letzten Laufs - ohne die ist ein leeres Ergebnis nicht deutbar. */
  seitenzahl: number;
  /** Anzahl der berücksichtigten Dateien, wenn der Ordner mehr enthält als die Grenze zulässt. */
  begrenztAuf: number;
  /** Fortschritt der laufenden Prüfung, weil sie bei vielen Seiten spürbar dauert. */
  block: number;
  bloecke: number;
}

/** Bericht über ausgehende Verweise: jede Seite einer Bibliothek, deren Verweise ins Leere zeigen. */
export class BrokenLinksView extends React.Component<IBrokenLinksViewProps, IBrokenLinksViewState> {
  private columns: IColumn[] = [
    {
      key: 'page', name: strings.ColumnPage, fieldName: 'pageName', minWidth: 180, maxWidth: 320, isResizable: true,
      onRender: (item: IBrokenLinkRow) => <Link href={item.pageUrl} target='_blank'>{item.pageName}</Link>
    },
    {
      key: 'target', name: strings.ColumnBrokenTarget, fieldName: 'target',
      minWidth: 240, isResizable: true, isMultiline: true
    }
  ];

  constructor(props: IBrokenLinksViewProps) {
    super(props);
    this.state = this.leererStand();
  }

  public componentWillReceiveProps(next: IBrokenLinksViewProps): void {
    const vorher: string = this.props.node ? this.props.node.key : undefined;
    const nachher: string = next.node ? next.node.key : undefined;
    if (vorher !== nachher) {
      this.setState(this.leererStand());
    }
  }

  public render(): JSX.Element {
    const node: ITreeNode = this.props.node;
    const canScan: boolean = !!node && node.kind !== NodeKind.Web;

    return (
      <div>
        <p>{strings.BrokenLinksIntro}</p>

        {canScan
          ? <p>
            <strong>{this.selectionLabel(node)}:</strong> {node.title}
            <span style={{ color: '#666' }}> ({node.serverRelativeUrl})</span>
          </p>
          : <MessageBar messageBarType={MessageBarType.warning}>{strings.BrokenLinksNoSelectionLabel}</MessageBar>}

        <PrimaryButton
          text={strings.BrokenLinksScanLabel}
          disabled={!canScan || this.state.scanning}
          onClick={this.scan}
        />

        {this.state.error && <MessageBar messageBarType={MessageBarType.error}>{this.state.error}</MessageBar>}
        {this.state.scanning && <Spinner size={SpinnerSize.large} label={this.fortschrittText()} />}

        {this.state.scanned && !this.state.scanning && this.state.begrenztAuf > 0 &&
          <MessageBar
            messageBarType={MessageBarType.warning}
            actions={
              <MessageBarButton onClick={this.scanAll}>{strings.BrokenLinksScanAllLabel}</MessageBarButton>
            }
          >
            {strings.BrokenLinksIncompleteLabel.replace('{0}', String(this.state.begrenztAuf))}
          </MessageBar>}

        {this.state.scanned && !this.state.scanning &&
          <p style={{ color: '#666' }}>
            {this.state.seitenzahl} {strings.BrokenLinksScannedLabel}
          </p>}

        {this.state.scanned && !this.state.scanning && this.state.rows.length === 0 &&
          !this.state.error && this.state.begrenztAuf === 0 &&
          <MessageBar messageBarType={MessageBarType.success}>{strings.BrokenLinksNoneLabel}</MessageBar>}

        {this.state.rows.length > 0 &&
          <div className={styles.listScroll}>
            <DetailsList
              items={this.state.rows}
              columns={this.columns}
              selectionMode={SelectionMode.none}
              compact={true}
            />
          </div>}
      </div>
    );
  }

  private selectionLabel(node: ITreeNode): string {
    return node.kind === NodeKind.Folder
      ? strings.BrokenLinksSelectedFolderLabel
      : strings.BrokenLinksSelectedLabel;
  }

  private leererStand(): IBrokenLinksViewState {
    return {
      scanning: false, scanned: false, rows: [], error: undefined,
      seitenzahl: 0, begrenztAuf: 0, block: 0, bloecke: 0
    };
  }

  private fortschrittText(): string {
    if (this.state.bloecke < 2) {
      return strings.LoadingLabel;
    }

    return strings.BrokenLinksProgressLabel
      .replace('{0}', String(this.state.block))
      .replace('{1}', String(this.state.bloecke));
  }

  private scan = (): void => {
    this.pruefen(this.props.pageSize);
  }

  private scanAll = (): void => {
    this.pruefen(MAX_DATEIEN);
  }

  /**
   * Fordert eine Datei mehr an als berücksichtigt wird: Kommt sie zurück, war der Ordner größer
   * als die Grenze und das Ergebnis unvollständig. Bei einem Bericht, der Entwarnung geben kann,
   * wiegt das schwerer als in der Dateiliste - dort sieht man wenigstens, was fehlt.
   */
  private pruefen(grenze: number): void {
    const node: ITreeNode = this.props.node;
    this.setState({
      scanning: true, scanned: false, rows: [], error: undefined,
      seitenzahl: 0, begrenztAuf: 0, block: 0, bloecke: 0
    });

    this.props.spService
      .getFiles(node.webUrl, node.serverRelativeUrl, grenze + 1)
      .then((files: IFileEntry[]) => {
        const weitere: boolean = files.length > grenze;
        const beruecksichtigt: IFileEntry[] = weitere ? files.slice(0, grenze) : files;

        const pages: string[] = beruecksichtigt
          .filter((f: IFileEntry) => f.name.toLowerCase().lastIndexOf('.aspx') === f.name.length - 5)
          .map((f: IFileEntry) => f.serverRelativeUrl);

        if (pages.length === 0) {
          this.setState({
            scanning: false, scanned: true, rows: [], seitenzahl: 0,
            begrenztAuf: weitere ? grenze : 0
          });
          return undefined;
        }

        return this.props.refService
          .findReferences(pages, 'forward', false, (block: number, bloecke: number) => {
            this.setState({ block: block, bloecke: bloecke });
          })
          .then((blocks: IReferenceBlock[]) => {
            this.setState({
              scanning: false,
              scanned: true,
              rows: this.collectBroken(blocks),
              seitenzahl: pages.length,
              begrenztAuf: weitere ? grenze : 0
            });
          });
      })
      .catch((error: Error) => {
        this.setState({ scanning: false, scanned: true, error: error.message || strings.ErrorGenericLabel });
      });
  }

  private collectBroken(blocks: IReferenceBlock[]): IBrokenLinkRow[] {
    const rows: IBrokenLinkRow[] = [];

    blocks.forEach((block: IReferenceBlock) => {
      if (block.error || !block.forward) {
        return;
      }

      block.forward.value.forEach((row: IReferenceRow) => {
        const broken: IRawLink[] = row.Links.filter((l: IRawLink) => l.IsBroken);
        if (broken.length === 0) {
          return;
        }

        rows.push({
          key: block.target.ServerRelativeUrl + '|' + row.ServerRelativeUrl + '|' + row.Url,
          pageUrl: block.target.Url,
          pageName: block.target.Title || block.target.Name,
          target: row.Url || row.ServerRelativeUrl
        });
      });
    });

    return rows;
  }
}
