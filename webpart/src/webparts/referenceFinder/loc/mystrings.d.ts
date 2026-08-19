declare interface IReferenceFinderWebPartStrings {
  PropertyPaneDescription: string;
  BasicGroupName: string;
  PageSizeFieldLabel: string;
  ShowHiddenLibrariesFieldLabel: string;

  ExpandLabel: string;
  TreeLoadingLabel: string;
  MoreFilesLabel: string;
  ShowAllFilesLabel: string;
  ServiceNotFoundLabel: string;
  ServiceNotConfiguredLabel: string;
  RequestNotSupportedLabel: string;
  InvalidServiceRequestLabel: string;
  TargetNotFoundLabel: string;
  AccessDeniedLabel: string;
  BrokenLinksSelectedFolderLabel: string;
  BrokenLinksScanAllLabel: string;
  BrokenLinksIncompleteLabel: string;
  BrokenLinksProgressLabel: string;

  TabContent: string;
  TabBrokenLinks: string;

  CommandCheckReferences: string;
  CommandDelete: string;
  CommandRefresh: string;

  ColumnName: string;
  ColumnModified: string;
  ColumnSize: string;
  ColumnReferences: string;
  ReferenceSingularLabel: string;
  ColumnPage: string;
  ColumnLibrary: string;
  ColumnWeb: string;
  ColumnBrokenTarget: string;

  NavigationTitle: string;
  LoadingLabel: string;
  EmptyFolderLabel: string;
  NoSelectionLabel: string;
  NotCheckedLabel: string;

  ReferencePanelTitle: string;
  ReferencesNoneLabel: string;
  OccurrencesLabel: string;
  OccurrenceSingularLabel: string;
  FileNameLabel: string;
  ColumnKind: string;
  ColumnLocation: string;
  KindPageLabel: string;
  KindListItemLabel: string;
  KindFileLabel: string;
  OpenPageLabel: string;
  EditPageLabel: string;
  EditItemLabel: string;
  UnresolvedRowLabel: string;

  DeleteDialogTitle: string;
  DeleteDialogIntro: string;
  DeleteDialogReferencedWarning: string;
  DeleteDialogTrimmedWarning: string;
  DeleteDialogConfirmCheckbox: string;
  DeleteDialogConfirm: string;
  DeleteDialogCancel: string;
  DeleteSuccessLabel: string;
  DeleteFailedLabel: string;
  RecycleBinHintLabel: string;

  BrokenLinksIntro: string;
  BrokenLinksScanLabel: string;
  BrokenLinksNoneLabel: string;
  BrokenLinksSelectedLabel: string;
  BrokenLinksNoSelectionLabel: string;
  BrokenLinksScannedLabel: string;

  ErrorGenericLabel: string;
}

declare module 'ReferenceFinderWebPartStrings' {
  const strings: IReferenceFinderWebPartStrings;
  export = strings;
}
