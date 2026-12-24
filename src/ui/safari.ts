import type { Ingressi } from '../input/ingressi';

const TASTI_DOPPI = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', ' ', 'Backspace', 'Tab', 'PageUp', 'PageDown', 'BrowserBack', 'GoBack'];

/**
 * Safari (e iPadOS) possono usare croce, A e B anche per conto loro: scorrere, premere il pulsante evidenziato, tornare alla pagina di prima.
 * Finché si usa il controller questi doppioni si fermano; un gesto fatto davvero con le dita o con la tastiera funziona come sempre.
 */
export function proteggiDaSafari(ingressi: Ingressi): void {
  // basta l'inizio della corsa: un grilletto premuto piano non conta ancora come `pressed`
  const premutoAdesso = () => {
    try {
      return [...(navigator.getGamepads?.() ?? [])].some((g) => g?.connected && g.buttons.some((b) => b.pressed || b.value > 0.1));
    } catch {
      return false;
    }
  };
  const suo = () => performance.now() - ingressi.ultimoUso < 500 || premutoAdesso();

  addEventListener(
    'keydown',
    (e) => {
      if (!e.isTrusted || !TASTI_DOPPI.includes(e.key) || !suo()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  addEventListener(
    'click',
    (e) => {
      // un dito o un mouse hanno sempre `detail` maggiore di zero
      if (!e.isTrusted || e.detail !== 0 || !suo()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );

  // B come "indietro" farebbe uscire dal gioco: una pagina finta nella cronologia lo assorbe
  let guardia = false;
  ingressi.alCambio.add((f) => {
    if (f !== 'controller') return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (guardia) return;
    guardia = true;
    history.pushState({ elicotteri: true }, '');
  });
  addEventListener('popstate', () => {
    if (!guardia) return;
    if (suo()) history.pushState({ elicotteri: true }, '');
    else {
      guardia = false;
      history.back();
    }
  });
}
