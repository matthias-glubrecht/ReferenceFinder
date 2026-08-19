import * as React from 'react';
import * as strings from 'ReferenceFinderWebPartStrings';
import styles from './ReferenceFinder.module.scss';

export interface ISplitterProps {
  breite: number;
  min: number;
  max: number;
  /** Läuft während des Ziehens fortlaufend, damit die Anzeige mitgeht. */
  onZiehen: (breite: number) => void;
  /** Läuft einmal beim Loslassen; erst dann lohnt sich das Sichern. */
  onFertig: (breite: number) => void;
}

const TASTENSCHRITT: number = 16;
const PFEIL_LINKS: number = 37;
const PFEIL_RECHTS: number = 39;

/**
 * Ziehbare Trennlinie zwischen Baum und Inhalt. Die Zuhörer hängen am Dokument, nicht am
 * Element: Wer schnell zieht, verlässt die acht Pixel breite Linie zwischen zwei Ereignissen.
 */
export class Splitter extends React.Component<ISplitterProps, {}> {
  private startX: number = 0;
  private startBreite: number = 0;
  private aktuell: number = 0;

  public componentWillUnmount(): void {
    this.abmelden();
  }

  public render(): JSX.Element {
    return (
      <div
        className={styles.splitter}
        role='separator'
        aria-orientation='vertical'
        aria-valuenow={this.props.breite}
        aria-valuemin={this.props.min}
        aria-valuemax={this.props.max}
        aria-label={strings.SplitterLabel}
        title={strings.SplitterLabel}
        tabIndex={0}
        onMouseDown={this.starten}
        onKeyDown={this.taste}
      />
    );
  }

  private starten = (ev: React.MouseEvent<HTMLElement>): void => {
    // Ohne das markiert der Zug die Beschriftungen ringsum blau.
    ev.preventDefault();

    this.startX = ev.clientX;
    this.startBreite = this.props.breite;
    this.aktuell = this.props.breite;

    document.addEventListener('mousemove', this.ziehen);
    document.addEventListener('mouseup', this.loslassen);
  }

  private ziehen = (ev: MouseEvent): void => {
    this.aktuell = this.startBreite + (ev.clientX - this.startX);
    this.props.onZiehen(this.aktuell);
  }

  private loslassen = (): void => {
    this.abmelden();
    this.props.onFertig(this.aktuell);
  }

  private taste = (ev: React.KeyboardEvent<HTMLElement>): void => {
    let neu: number;

    if (ev.which === PFEIL_LINKS) {
      neu = this.props.breite - TASTENSCHRITT;
    } else if (ev.which === PFEIL_RECHTS) {
      neu = this.props.breite + TASTENSCHRITT;
    } else {
      return;
    }

    ev.preventDefault();
    this.props.onZiehen(neu);
    this.props.onFertig(neu);
  }

  private abmelden(): void {
    document.removeEventListener('mousemove', this.ziehen);
    document.removeEventListener('mouseup', this.loslassen);
  }
}
