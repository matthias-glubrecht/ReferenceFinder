import * as React from 'react';
import * as ReactDom from 'react-dom';
import ReferenceFinder from '../src/webparts/referenceFinder/components/ReferenceFinder';
import { IReferenceFinderProps } from '../src/webparts/referenceFinder/components/IReferenceFinderProps';
import { FetchHttpClient } from './FetchHttpClient';
import { symboleRegistrieren } from './icons';

interface ISpPageContextInfo {
  webAbsoluteUrl: string;
  siteAbsoluteUrl: string;
  webTitle: string;
}

declare const _spPageContextInfo: ISpPageContextInfo;

const WURZEL_ID: string = 'referenceFinderRoot';
const DATEIEN_JE_ORDNER: number = 200;

function starten(): void {
  const wurzel: HTMLElement = document.getElementById(WURZEL_ID);
  if (!wurzel) {
    return;
  }

  if (typeof _spPageContextInfo === 'undefined') {
    wurzel.innerHTML = '<div style="padding:12px;color:#a80000;">' +
      'Der SharePoint-Seitenkontext steht nicht zur Verfügung.</div>';
    return;
  }

  symboleRegistrieren();

  const props: IReferenceFinderProps = {
    httpClient: new FetchHttpClient(_spPageContextInfo.webAbsoluteUrl),
    siteAbsoluteUrl: _spPageContextInfo.siteAbsoluteUrl,
    webAbsoluteUrl: _spPageContextInfo.webAbsoluteUrl,
    webTitle: _spPageContextInfo.webTitle,
    pageSize: DATEIEN_JE_ORDNER,
    showHiddenLibraries: false
  };

  ReactDom.render(React.createElement(ReferenceFinder, props), wurzel);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', starten);
}
else {
  starten();
}
