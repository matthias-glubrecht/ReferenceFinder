import * as React from 'react';
import { Panel, PanelType } from 'office-ui-fabric-react/lib/Panel';
import { DetailsList, IColumn, SelectionMode } from 'office-ui-fabric-react/lib/DetailsList';
import { MessageBar, MessageBarType } from 'office-ui-fabric-react/lib/MessageBar';
import { Spinner, SpinnerSize } from 'office-ui-fabric-react/lib/Spinner';
import { Link } from 'office-ui-fabric-react/lib/Link';
import * as strings from 'ReferenceFinderWebPartStrings';
import { IReferenceBlock, IReferenceRow } from '../models/IReference';
import { describeReferenceError } from '../services/ReferenceService';

export interface IReferencePanelProps {
  isOpen: boolean;
  fileName: string;
  block: IReferenceBlock;
  loading: boolean;
  onDismiss: () => void;
}

/** Nur lesende Detailansicht: welche Seiten und Elemente verweisen auf die gewählte Datei. */
export class ReferencePanel extends React.Component<IReferencePanelProps, {}> {
  private columns: IColumn[] = [
    {
      key: 'nr', name: '#', fieldName: 'nr', minWidth: 20, maxWidth: 28,
      onRender: (item: IReferenceRow, index: number) => <span>{index + 1}</span>
    },
    {
      key: 'art', name: strings.ColumnKind, fieldName: 'Kind', minWidth: 90, maxWidth: 110,
      onRender: (item: IReferenceRow) => <span>{this.kindLabel(item)}</span>
    },
    {
      key: 'titel', name: strings.ColumnName, fieldName: 'Title', minWidth: 180, maxWidth: 320,
      isResizable: true, isMultiline: true,
      onRender: (item: IReferenceRow) => (
        <div>
          <Link href={item.Url} target='_blank' title={item.ServerRelativeUrl}>
            {item.Title || item.Name || item.ServerRelativeUrl}
          </Link>
          {this.editLink(item)}
        </div>
      )
    },
    {
      key: 'ort', name: strings.ColumnLocation, fieldName: 'ListTitle', minWidth: 140, maxWidth: 220,
      isResizable: true,
      onRender: (item: IReferenceRow) => {
        const text: string = this.locationLabel(item);
        return <span title={text}>{text}</span>;
      }
    },
    {
      key: 'fund', name: strings.OccurrencesLabel, fieldName: 'OccurrenceCount',
      minWidth: 90, maxWidth: 110,
      onRender: (item: IReferenceRow) => <span>{this.occurrenceLabel(item)}</span>
    },
    {
      key: 'geändert', name: strings.ColumnModified, fieldName: 'TimeLastModified',
      minWidth: 90, maxWidth: 110,
      onRender: (item: IReferenceRow) => <span>{this.formatDate(item.TimeLastModified)}</span>
    }
  ];

  public render(): JSX.Element {
    return (
      <Panel
        isOpen={this.props.isOpen}
        type={PanelType.custom}
        customWidth='840px'
        headerText={strings.ReferencePanelTitle}
        onDismiss={this.props.onDismiss}
        isLightDismiss={true}
      >
        <p>
          <strong>{strings.FileNameLabel}:</strong> {this.props.fileName}
        </p>
        {this.renderBody()}
      </Panel>
    );
  }

  private renderBody(): JSX.Element {
    if (this.props.loading) {
      return <Spinner size={SpinnerSize.large} label={strings.LoadingLabel} />;
    }

    const block: IReferenceBlock = this.props.block;
    if (!block) {
      return undefined;
    }

    if (block.error) {
      return (
        <MessageBar messageBarType={MessageBarType.error}>
          {describeReferenceError(block.error)}
        </MessageBar>
      );
    }

    const rows: IReferenceRow[] = block.backward ? block.backward.value : [];
    const trimmed: number = block.backward ? block.backward.trimmedCount : 0;

    return (
      <div>
        {trimmed > 0 &&
          <MessageBar messageBarType={MessageBarType.warning}>
            {strings.DeleteDialogTrimmedWarning} ({trimmed})
          </MessageBar>}

        {rows.length === 0
          ? <MessageBar messageBarType={MessageBarType.success}>{strings.ReferencesNoneLabel}</MessageBar>
          : <DetailsList
            items={rows}
            columns={this.columns}
            selectionMode={SelectionMode.none}
            compact={true}
            getKey={this.getKey}
          />}

        {rows.filter((r: IReferenceRow) => !r.Resolved).length > 0 &&
          <MessageBar messageBarType={MessageBarType.info}>{strings.UnresolvedRowLabel}</MessageBar>}
      </div>
    );
  }

  private getKey = (item: IReferenceRow): string => {
    return item.ServerRelativeUrl || item.Url;
  }

  private kindLabel(item: IReferenceRow): string {
    if (item.Kind === 'page') {
      return strings.KindPageLabel;
    }
    if (item.Kind === 'listItem') {
      return strings.KindListItemLabel;
    }
    return strings.KindFileLabel;
  }

  /** Liste beziehungsweise Bibliothek und die Website, in der sie liegt. */
  private locationLabel(item: IReferenceRow): string {
    const teile: string[] = [];
    if (item.ListTitle) {
      teile.push(item.ListTitle);
    }
    if (item.WebTitle) {
      teile.push(item.WebTitle);
    }
    return teile.join(' \u2013 ');
  }

  private occurrenceLabel(item: IReferenceRow): string {
    const wort: string = item.OccurrenceCount === 1
      ? strings.OccurrenceSingularLabel
      : strings.OccurrencesLabel;
    return item.OccurrenceCount + ' ' + wort;
  }

  /**
   * Nur Publishing-Seiten und Listenelemente haben eine aufrufbare Bearbeitungsadresse.
   * Wikiseiten lassen sich nicht per URL in den Bearbeitungsmodus bringen - dort bleibt es
   * beim Link auf die Seite selbst.
   */
  private editLink(item: IReferenceRow): JSX.Element {
    if (!item.EditUrl) {
      return undefined;
    }

    const text: string = item.Kind === 'listItem' ? strings.EditItemLabel : strings.EditPageLabel;
    return (
      <div>
        <Link href={item.EditUrl} target='_blank' style={{ fontSize: '12px' }}>{text}</Link>
      </div>
    );
  }

  private formatDate(value: string): string {
    if (!value) {
      return '';
    }
    const date: Date = new Date(value);
    return isNaN(date.getTime()) ? value : date.toLocaleDateString();
  }
}
