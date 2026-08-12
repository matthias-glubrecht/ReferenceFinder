import * as React from 'react';
import { Nav, INavLink, INavLinkGroup } from 'office-ui-fabric-react/lib/Nav';
import * as strings from 'ReferenceFinderWebPartStrings';
import { ITreeNode, NodeKind } from '../models/IBrowse';

export interface INavigationTreeProps {
  nodes: ITreeNode[];
  selectedKey: string;
  onSelect: (node: ITreeNode) => void;
}

/**
 * Baum der Websitesammlung: Websites, ihre Bibliotheken und Ordner, bei Bedarf nachgeladen.
 * Das Nav-Steuerelement von Fabric 5 kennt kein Aufklapp-Ereignis, deshalb wählt ein Klick
 * gleichzeitig aus und klappt auf.
 */
export class NavigationTree extends React.Component<INavigationTreeProps, {}> {
  public render(): JSX.Element {
    const groups: INavLinkGroup[] = [{ links: this.props.nodes.map((n: ITreeNode) => this.toLink(n)) }];

    return (
      <Nav
        groups={groups}
        selectedKey={this.props.selectedKey}
        expandButtonAriaLabel={strings.ExpandLabel}
        onLinkClick={this.handleClick}
      />
    );
  }

  private toLink(node: ITreeNode): INavLink {
    return {
      key: node.key,
      name: node.title,
      url: undefined,
      icon: this.iconFor(node.kind),
      isExpanded: node.expanded,
      links: node.children.length > 0 ? node.children.map((c: ITreeNode) => this.toLink(c)) : undefined
    };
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
