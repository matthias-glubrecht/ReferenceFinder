import * as React from 'react';
import { Dialog, DialogType, DialogFooter } from 'office-ui-fabric-react/lib/Dialog';
import { PrimaryButton, DefaultButton } from 'office-ui-fabric-react/lib/Button';
import { MessageBar, MessageBarType } from 'office-ui-fabric-react/lib/MessageBar';
import { Checkbox } from 'office-ui-fabric-react/lib/Checkbox';
import * as strings from 'ReferenceFinderWebPartStrings';
import styles from './ReferenceFinder.module.scss';
import { IFileEntry } from '../models/IBrowse';

export interface IDeleteDialogProps {
  isOpen: boolean;
  files: IFileEntry[];
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export interface IDeleteDialogState {
  acknowledged: boolean;
}

/**
 * Bestätigung, bevor Dateien in den Papierkorb wandern. Dateien, auf die noch verwiesen wird,
 * erfordern eine ausdrückliche Bestätigung; Dateien ohne Verweise lassen sich sofort löschen.
 */
export class DeleteDialog extends React.Component<IDeleteDialogProps, IDeleteDialogState> {
  constructor(props: IDeleteDialogProps) {
    super(props);
    this.state = { acknowledged: false };
  }

  public componentWillReceiveProps(next: IDeleteDialogProps): void {
    if (next.isOpen && !this.props.isOpen) {
      this.setState({ acknowledged: false });
    }
  }

  public render(): JSX.Element {
    const referenced: IFileEntry[] = this.referencedFiles();
    const trimmed: number = this.trimmedTotal();
    const needsAck: boolean = referenced.length > 0 || trimmed > 0;

    return (
      <Dialog
        hidden={!this.props.isOpen}
        onDismiss={this.props.onCancel}
        dialogContentProps={{ type: DialogType.largeHeader, title: strings.DeleteDialogTitle }}
        modalProps={{ isBlocking: true, containerClassName: styles.deleteDialog }}
      >
        <p>{strings.DeleteDialogIntro}</p>

        {referenced.length > 0 &&
          <MessageBar messageBarType={MessageBarType.severeWarning}>
            {strings.DeleteDialogReferencedWarning}
          </MessageBar>}

        {trimmed > 0 &&
          <MessageBar messageBarType={MessageBarType.warning}>
            {strings.DeleteDialogTrimmedWarning} ({trimmed})
          </MessageBar>}

        <ul>
          {this.props.files.map((f: IFileEntry) => (
            <li key={f.serverRelativeUrl}>
              {f.name}
              {this.describeReferences(f)}
            </li>
          ))}
        </ul>

        <MessageBar messageBarType={MessageBarType.info}>{strings.RecycleBinHintLabel}</MessageBar>

        {needsAck &&
          <Checkbox
            label={strings.DeleteDialogConfirmCheckbox}
            checked={this.state.acknowledged}
            onChange={this.handleAcknowledge}
            styles={{ root: { marginTop: 12 } }}
          />}

        <DialogFooter>
          <PrimaryButton
            text={strings.DeleteDialogConfirm}
            disabled={this.props.busy || (needsAck && !this.state.acknowledged)}
            onClick={this.props.onConfirm}
          />
          <DefaultButton text={strings.DeleteDialogCancel} disabled={this.props.busy} onClick={this.props.onCancel} />
        </DialogFooter>
      </Dialog>
    );
  }

  private describeReferences(file: IFileEntry): string {
    if (file.referenceCount === undefined) {
      return ' \u2013 ' + strings.NotCheckedLabel;
    }
    if (file.referenceCount <= 0) {
      return '';
    }

    const wort: string = file.referenceCount === 1 ? strings.ReferenceSingularLabel : strings.ColumnReferences;
    return ' \u2013 ' + file.referenceCount + ' ' + wort;
  }

  private referencedFiles(): IFileEntry[] {
    return this.props.files.filter((f: IFileEntry) => f.referenceCount > 0);
  }

  private trimmedTotal(): number {
    let total: number = 0;
    this.props.files.forEach((f: IFileEntry) => { total += f.trimmedCount; });
    return total;
  }

  private handleAcknowledge = (event: React.FormEvent<HTMLElement>, checked: boolean): void => {
    this.setState({ acknowledged: checked });
  }
}
