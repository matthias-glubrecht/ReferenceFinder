/**
 * Die Farm liefert die Fabric-Symbolschriften zwar unter /_layouts/15/Next/fabric/icons/ aus,
 * aber mit anderen Prüfsummen im Dateinamen, als diese Fabric-Fassung erwartet. Der Standardweg
 * über initializeIcons() zeigt auf ein Microsoft-CDN und scheitert in abgeschotteten Netzen.
 * Deshalb die eingebettete Variante: Sie trägt die Schriften als Daten-URI im Bündel.
 */
import { initializeIcons as basis } from '@uifabric/icons/lib/fabric-icons-inline';
import { initializeIcons as satz0 } from '@uifabric/icons/lib/fabric-icons-0-inline';
import { initializeIcons as satz1 } from '@uifabric/icons/lib/fabric-icons-1-inline';
import { initializeIcons as satz2 } from '@uifabric/icons/lib/fabric-icons-2-inline';
import { initializeIcons as satz3 } from '@uifabric/icons/lib/fabric-icons-3-inline';
import { initializeIcons as satz4 } from '@uifabric/icons/lib/fabric-icons-4-inline';
import { initializeIcons as satz5 } from '@uifabric/icons/lib/fabric-icons-5-inline';
import { initializeIcons as satz6 } from '@uifabric/icons/lib/fabric-icons-6-inline';
import { initializeIcons as satz7 } from '@uifabric/icons/lib/fabric-icons-7-inline';
import { initializeIcons as satz8 } from '@uifabric/icons/lib/fabric-icons-8-inline';
import { initializeIcons as satz9 } from '@uifabric/icons/lib/fabric-icons-9-inline';
import { initializeIcons as satz10 } from '@uifabric/icons/lib/fabric-icons-10-inline';
import { initializeIcons as satz11 } from '@uifabric/icons/lib/fabric-icons-11-inline';
import '@uifabric/icons/lib/icon-aliases';

export function symboleRegistrieren(): void {
  const saetze: Array<(baseUrl?: string) => void> = [
    basis, satz0, satz1, satz2, satz3, satz4, satz5,
    satz6, satz7, satz8, satz9, satz10, satz11
  ];

  saetze.forEach((registrieren: (baseUrl?: string) => void) => registrieren(''));
}
