import * as React from 'react';
import { Icon } from 'office-ui-fabric-react/lib/Icon';
import styles from './ReferenceFinder.module.scss';

export interface ILeerHinweisProps {
  symbol: string;
  text: string;
}

/** Ruhige Fläche statt eines Hinweisbalkens: Es ist nichts geschehen, es fehlt nur die Auswahl. */
export function LeerHinweis(props: ILeerHinweisProps): JSX.Element {
  return (
    <div className={styles.leerHinweis}>
      <Icon className={styles.leerSymbol} iconName={props.symbol} />
      <div>{props.text}</div>
    </div>
  );
}
