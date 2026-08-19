import * as React from 'react';
import { Nav, INavLink, INavLinkGroup } from 'office-ui-fabric-react/lib/Nav';
import { Spinner, SpinnerSize } from 'office-ui-fabric-react/lib/Spinner';
import * as strings from 'ReferenceFinderWebPartStrings';
import styles from './ReferenceFinder.module.scss';
import { ITreeNode, NodeKind } from '../models/IBrowse';

export interface INavigationTreeProps {
  nodes: ITreeNode[];
  selectedKey: string;
  onSelect: (node: ITreeNode) => void;
  onToggle: (node: ITreeNode) => void;
}

/**
 * Baum der Websitesammlung: Websites, ihre Bibliotheken und Ordner, bei Bedarf nachgeladen.
 * Der Name wählt aus und klappt auf, das Chevron klappt auf und zu.
 */
export class NavigationTree extends React.Component<INavigationTreeProps, {}> {
  public render(): JSX.Element {
    const groups: INavLinkGroup[] = [{ links: this.props.nodes.map((n: ITreeNode) => this.toLink(n)) }];

    // Fabric schreibt den Aufklappzustand des Chevrons in sein eigenes Link-Objekt und bietet dafür
    // kein Ereignis an. Da toLink() bei jedem Rendern alle Links neu aus dem Knoten baut, ginge diese
    // Änderung beim nächsten Rendern verloren. Der Klick wird deshalb in der Auffangphase abgegriffen
    // und auf den Knoten umgelegt. Fabrics eigener Rückruf läuft danach weiter - er ruft
    // preventDefault auf, und das verhindert auf der Layouts-Seite das Absenden des Formulars.
    return (
      <div onClickCapture={this.handleChevron}>
        <Nav
          groups={groups}
          selectedKey={this.props.selectedKey}
          expandButtonAriaLabel={strings.ExpandLabel}
          onLinkClick={this.handleClick}
          onRenderLink={this.renderLink}
        />
      </div>
    );
  }

  private toLink(node: ITreeNode): INavLink {
    return {
      key: node.key,
      name: node.title,
      url: undefined,
      icon: this.iconFor(node.kind),
      isExpanded: node.expanded,
      loading: node.loading,
      // getNativeProps reicht data-* an den Eintrag durch; darauf findet der Chevron-Klick zurück.
      'data-rf-key': node.key,
      links: node.children.length > 0 ? node.children.map((c: ITreeNode) => this.toLink(c)) : undefined
    };
  }

  private handleChevron = (event: React.MouseEvent<HTMLElement>): void => {
    const schalter: Element = this.chevronVon(event.target as Element);
    if (!schalter || !schalter.parentElement) {
      return;
    }

    const node: ITreeNode = this.findNode(this.props.nodes, schalter.parentElement.getAttribute('data-rf-key'));
    if (node) {
      this.props.onToggle(node);
    }
  }

  /** Getroffen wird meist das Symbol im Schalter, nicht der Schalter selbst. */
  private chevronVon(element: Element): Element {
    let lauf: Element = element;
    for (let i: number = 0; lauf && i < 3; i++) {
      if (String(lauf.className || '').indexOf('ms-Nav-chevronButton') >= 0) {
        return lauf;
      }
      lauf = lauf.parentElement;
    }

    return undefined;
  }

  /** Baut den Standardtext nicht nach, sondern nutzt ihn - sonst gingen Fabrics Auslassungspunkte verloren. */
  private renderLink = (link?: INavLink, defaultRender?: (item?: INavLink) => JSX.Element): JSX.Element => {
    if (!link.loading) {
      return defaultRender(link);
    }

    return (
      <div className={styles.nodeLoading}>
        {defaultRender(link)}
        <Spinner size={SpinnerSize.xSmall} ariaLabel={strings.TreeLoadingLabel} />
      </div>
    );
  }

  private iconFor(kind: NodeKind): string {
    if (kind === NodeKind.Web) {
      return 'Globe';
    }
    if (kind === NodeKind.Library) {
      return 'DocumentSet';
    }
    return 'FabricFolder';
  }

  private handleClick = (event?: React.MouseEvent<HTMLElement>, link?: INavLink): void => {
    if (event) {
      event.preventDefault();
    }
    const node: ITreeNode = this.findNode(this.props.nodes, link ? link.key : undefined);
    if (node) {
      this.props.onSelect(node);
    }
  }

  private findNode(nodes: ITreeNode[], key: string): ITreeNode {
    if (!key) {
      return undefined;
    }

    for (let i: number = 0; i < nodes.length; i++) {
      if (nodes[i].key === key) {
        return nodes[i];
      }
      const found: ITreeNode = this.findNode(nodes[i].children, key);
      if (found) {
        return found;
      }
    }

    return undefined;
  }
}
