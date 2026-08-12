import * as React from 'react';
import * as ReactDom from 'react-dom';
import { Version } from '@microsoft/sp-core-library';
import {
  BaseClientSideWebPart,
  IPropertyPaneConfiguration,
  PropertyPaneSlider,
  PropertyPaneToggle
} from '@microsoft/sp-webpart-base';

import * as strings from 'ReferenceFinderWebPartStrings';
import ReferenceFinder from './components/ReferenceFinder';
import { IReferenceFinderProps } from './components/IReferenceFinderProps';
import { SpfxHttpClient } from './services/SpfxHttpClient';

export interface IReferenceFinderWebPartProps {
  pageSize: number;
  showHiddenLibraries: boolean;
}

export default class ReferenceFinderWebPart extends BaseClientSideWebPart<IReferenceFinderWebPartProps> {
  public render(): void {
    const element: React.ReactElement<IReferenceFinderProps> = React.createElement(
      ReferenceFinder,
      {
        httpClient: new SpfxHttpClient(this.context.spHttpClient),
        siteAbsoluteUrl: this.context.pageContext.site.absoluteUrl,
        webAbsoluteUrl: this.context.pageContext.web.absoluteUrl,
        webTitle: this.context.pageContext.web.title,
        pageSize: this.properties.pageSize || 200,
        showHiddenLibraries: this.properties.showHiddenLibraries === true
      }
    );

    ReactDom.render(element, this.domElement);
  }

  protected onDispose(): void {
    ReactDom.unmountComponentAtNode(this.domElement);
  }

  // @ts-ignore - die Typdefinitionen von SPFx 1.4.1 deklarieren hier eine unverträgliche Version.
  protected get dataVersion(): Version {
    return Version.parse('1.0');
  }

  protected getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    return {
      pages: [
        {
          header: { description: strings.PropertyPaneDescription },
          groups: [
            {
              groupName: strings.BasicGroupName,
              groupFields: [
                PropertyPaneSlider('pageSize', {
                  label: strings.PageSizeFieldLabel,
                  min: 50,
                  max: 1000,
                  step: 50,
                  value: 200
                }),
                PropertyPaneToggle('showHiddenLibraries', {
                  label: strings.ShowHiddenLibrariesFieldLabel
                })
              ]
            }
          ]
        }
      ]
    };
  }
}
