/**
 * La hoja: abrir, sustituir, cerrar (ADR-300, sobre ADR-139 p1 A). El
 * vocabulario puro es `$lib/peek`; dónde se queda la hoja al soltarla,
 * `$lib/sheet`; el marco, `components/peek/Peek.svelte`.
 *
 * Cada ficha empuja una entrada superficial con el nombre de la anterior
 * (`peekBack`). La lente conserva su estado y su scroll. Al llegar al tope
 * se sustituye solo la última ficha. Atrás da un paso y cerrar (×, velo,
 * Esc, deslizar) deshace todas las entradas de la hoja (`peekDepth`).
 *
 * Una hoja que llegó con la dirección (un enlace pegado, una recarga) no
 * tiene entradas debajo: cerrar reescribe la dirección sin ella, también
 * cuando desde ella se abrió otra.
 *
 * LA HOJA NACE DE LO TOCADO. `openPeek(t, { from })` con el elemento que se
 * tocó (una tarjeta, una fila) lo hace crecer hasta la hoja con View
 * Transitions: el nombre `ficha` lo lleva el elemento antes y la hoja
 * después, nunca los dos a la vez; mientras la hoja está abierta el
 * elemento se «levanta» (`data-peek-lifted`, no se dibuja dos veces) y al
 * cerrar la hoja vuelve a él. Sin soporte, o sin `from`, la hoja sube con su
 * `transform`; con movimiento reducido, aparece.
 *
 * La ruta superficial nunca mueve `page.url` (tests/scope-url.spec.ts): la
 * verdad es `location.href`, que se relee cuando cambia `page.state` o
 * `page.url`.
 */

import { goto, pushState, replaceState } from '$app/navigation';
import { page } from '$app/state';
import { tick } from 'svelte';
import { MOBILE_QUERY } from './breakpoints';
import { PEEK_PARAM, focusBackTarget, formatPeek, fullHref, opensInSheet, parsePeek, samePeek, withPeek, type PeekTarget } from './peek';

export const PEEK_MAX_DEPTH = 4;
/** El nombre temporal del elemento compartido: lo tocado antes, la hoja después. */
const MORPH = 'ficha';

type PeekState = App.PageState & { peekDepth?: number; peekBack?: string; peekDirect?: boolean };

function historyDepth(): number {
  const d = (page.state as PeekState).peekDepth;
  return typeof d === 'number' && d > 0 ? d : 0;
}

/** Un enlace directo ocupa el primer nivel, pero no empujó una entrada que deshacer. */
export function peekDepth(): number {
  const pushed = historyDepth();
  if (!pushed) return currentPeek() ? 1 : 0;
  return (page.state as PeekState).peekDirect ? pushed + 1 : pushed;
}

export interface OpenPeekOptions {
  /** Lo que se tocó: crece hasta la hoja y la hoja vuelve a él al cerrar. */
  from?: Element | null;
  /** El control exacto pulsado (p. ej. botón o titular), al que vuelve el foco al cerrar. */
  trigger?: Element | null;
  /** Desde dentro de la hoja, el nombre de la pastilla de vuelta («sáb 30 · Zaragoza»).
      Sin él, el título de lo que había. */
  back?: string;
  /** Fila o momento concreto que debe abrirse al entrar en la ficha (p. ej. desde Hoy). */
  focus?: string | null;
}

export interface ClosePeekOptions {
  /** false: sin volver a lo tocado (la hoja ya bajó deslizando). */
  morph?: boolean;
}

/**
 * Lo que la hoja sabe de sí misma, compartido entre la navegación y el
 * marco: de dónde nació, si está creciendo, y lo que su cabeza dice
 * (`setPeekWhere`).
 */
export const peekSheet = $state<{
  from: HTMLElement | null;
  trigger: HTMLElement | null;
  /** True once Peek.svelte is mounted so View Transitions have a real target sheet. */
  ready: boolean;
  morphing: boolean;
  /** Closing: the sheet is drawn closed while the address catches up (`closeOnce`). */
  leaving: boolean;
  where: { key: string; text: string } | null;
  /** Optional row/section id to open and scroll into view when the sheet opens. */
  focus: { key: string; row: string } | null;
}>({ from: null, trigger: null, ready: false, morphing: false, leaving: false, where: null, focus: null });

/** What the address bar has open now (reactive inside `$derived`). */
export function currentPeek(): PeekTarget | null {
  void page.url;
  void page.state;
  if (typeof location === 'undefined') return null;
  return parsePeek(new URL(location.href).searchParams.get(PEEK_PARAM));
}

/** El título de la ficha anterior, si la hay. */
export function peekBack(): string | null {
  const s = page.state as PeekState;
  return historyDepth() > 0 && typeof s.peekBack === 'string' && s.peekBack ? s.peekBack : null;
}

/**
 * Lo que la cabeza de la hoja dice que es esto y dónde está («Hoy · sáb 30
 * nov · día 3 de 5»). Lo pone la ficha abierta; vale mientras sea ella la
 * abierta. Sin él, la cabeza dice la lente y la clase de cosa.
 */
export function setPeekWhere(text: string | null): void {
  const t = currentPeek();
  peekSheet.where = t && text ? { key: formatPeek(t), text } : null;
}

function phone(): boolean {
  return typeof matchMedia === 'function' && matchMedia(MOBILE_QUERY).matches;
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** El título de la ficha que hay en la hoja: el nombre por defecto de la pastilla. */
function sheetTitle(): string | undefined {
  const sheet = document.querySelector('[data-testid="peek"]');
  const h = sheet?.querySelector('h1');
  const text = (h?.getAttribute('aria-label') || h?.textContent)?.replace(/\s+/g, ' ').trim();
  return text || sheet?.getAttribute('aria-label') || undefined;
}

type Transitioning = Document & {
  startViewTransition?: (update: () => Promise<void>) => { finished: Promise<void> };
};

function canMorph(el: HTMLElement | null): el is HTMLElement {
  return (
    !!el &&
    el.isConnected &&
    peekSheet.ready &&
    !peekSheet.morphing &&
    typeof (document as Transitioning).startViewTransition === 'function' &&
    !reducedMotion()
  );
}

/**
 * Lo tocado vuelve a recibir el foco cuando la hoja se ha cerrado por
 * cualquier camino (también el atrás del sistema).
 */
export function peekClosed(): void {
  const focusEl = peekSheet.trigger ?? peekSheet.from;
  peekSheet.from = null;
  peekSheet.trigger = null;
  peekSheet.where = null;
  peekSheet.focus = null;
  if (!focusEl) return;
  // After the sheet's own <dialog> has closed (its effect runs in this same
  // flush, and the focus was still inside it), and to a control: the row it
  // grew from is a box that ignores `.focus()` (`focusBackTarget`).
  setTimeout(() => {
    if (focusEl.isConnected && (document.activeElement === document.body || !document.activeElement)) {
      focusBackTarget(focusEl).focus({ preventScroll: true });
    }
  }, 0);
}

/**
 * Desde la lente la hoja crece desde `from`. Al seguir un enlace dentro,
 * conserva ese origen para devolverle el foco al cerrar toda la pila.
 */
export function openPeek(t: PeekTarget, opts: OpenPeekOptions = {}): void {
  const here = new URL(location.href);
  const current = parsePeek(here.searchParams.get(PEEK_PARAM));
  if (phone() && !opensInSheet(t, Boolean(current))) {
    const href = fullHref(t);
    if (href) {
      void goto(href);
      return;
    }
  }
  const nextKey = formatPeek(t);
  peekSheet.focus = opts.focus ? { key: nextKey, row: opts.focus } : null;
  if (samePeek(current, t)) return;
  const next = withPeek(here, t);

  if (current) {
    // Al sustituir se conserva la vuelta al penúltimo nivel.
    if (peekDepth() >= PEEK_MAX_DEPTH) {
      replaceState(next, { ...page.state });
      return;
    }
    const depth = historyDepth();
    pushState(next, {
      ...page.state,
      ...(depth === 0 && { peekDirect: true }),
      peekDepth: depth + 1,
      peekBack: opts.back ?? sheetTitle(),
    });
    return;
  }

  const from = opts.from instanceof HTMLElement ? opts.from : null;
  const trigger = opts.trigger instanceof HTMLElement ? opts.trigger : from;
  peekSheet.from = from;
  peekSheet.trigger = trigger;
  const push = () => pushState(next, { ...page.state, peekDepth: 1, peekBack: undefined });
  if (!canMorph(from)) {
    push();
    return;
  }
  void morph(async () => {
    from.style.viewTransitionName = '';
    push();
    await tick();
    document.documentElement.dataset.morph = 'in';
  }, () => {
    from.style.viewTransitionName = '';
  }, () => {
    from.style.viewTransitionName = MORPH;
  });
}

/**
 * Cierra la hoja entera y vuelve a la lente, a lo tocado si sigue ahí.
 *
 * UN CIERRE A LA VEZ. Salir es asíncrono (`history.go` y su `popstate`) y,
 * mientras tanto, la dirección aún lleva `?peek=`: un segundo cierre en ese
 * intervalo retrocedía otra vez. Al borrar una fecha desde su hoja, el efecto
 * de la ficha («ya no existe, la hoja se va») se repetía con cada lectura y
 * la pestaña acababa en la página anterior a la app, `about:blank` en el E2E
 * (29-11). El segundo cierre espera al primero.
 */
let closing: Promise<void> | null = null;
export function closePeek(opts: ClosePeekOptions = {}): Promise<void> {
  closing ??= closeOnce(opts).finally(() => {
    closing = null;
  });
  return closing;
}

async function closeOnce(opts: ClosePeekOptions): Promise<void> {
  const here = new URL(location.href);
  if (!here.searchParams.has(PEEK_PARAM)) return;
  const depth = historyDepth();
  const hadDirect = Boolean((page.state as PeekState).peekDirect);
  const from = opts.morph === false ? null : peekSheet.from;
  const focusEl = peekSheet.trigger ?? from;
  if (!canMorph(from)) {
    await leave(here, depth, hadDirect);
    return;
  }
  /* THE FRAME DOES NOT WAIT FOR THE ADDRESS (30-11): the browser holds the
     page frozen while `update` runs, and `leave` waits for a `popstate` and
     a turn of the router. Now the sheet is drawn closed at once
     (`peekSheet.leaving`) and the address follows, under the animation. */
  let left: Promise<void> | null = null;
  try {
    await morph(async () => {
      delete document.documentElement.dataset.morph;
      peekSheet.leaving = true;
      await tick();
      from.style.viewTransitionName = MORPH;
      left = leave(here, depth, hadDirect);
    }, () => {
      from.style.viewTransitionName = '';
      if (focusEl && focusEl.isConnected && document.activeElement === document.body) {
        focusBackTarget(focusEl).focus({ preventScroll: true });
      }
    }, () => {
      document.documentElement.dataset.morph = 'out';
    });
    await (left ?? leave(here, depth, hadDirect));
  } finally {
    peekSheet.leaving = false;
  }
}

/** La pastilla vuelve una sola ficha. */
export function backInPeek(): void {
  if (peekDepth() > 1) history.back();
}

/**
 * Sale de la hoja: atrás tantas entradas como empujó y, si debajo quedaba
 * una hoja llegada con la dirección, la quita también.
 */
function leave(here: URL, depth: number, hadDirect = false): Promise<void> {
  if (depth === 0) {
    replaceState(withPeek(here, null), { ...page.state, peekDepth: 0, peekBack: undefined });
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      removeEventListener('popstate', onPop);
      if (!hadDirect) {
        resolve();
        return;
      }
      // Después del router, que también escucha `popstate`.
      setTimeout(() => {
        const now = new URL(location.href);
        if (now.searchParams.has(PEEK_PARAM) && historyDepth() === 0) {
          replaceState(withPeek(now, null), { ...page.state, peekDepth: 0 });
        }
        resolve();
      }, 0);
    };
    const onPop = () => finish();
    addEventListener('popstate', onPop);
    history.go(-depth);
    // Si el navegador no avisa (no debería), no dejamos la transición colgada.
    setTimeout(finish, 1000);
  });
}

/**
 * Una View Transition con su nombre temporal: `before` pone el nombre en el
 * lado viejo, `update` cambia el DOM y lo pone en el nuevo, `after` limpia.
 * La raíz (el velo, el resto de la hoja) se funde a la vez
 * (`:root[data-morphing]`, base.css); `data-morph="in|out"` dice qué lado
 * de la hoja lleva el nombre.
 */
async function morph(update: () => Promise<void>, after: () => void, before: () => void): Promise<void> {
  peekSheet.morphing = true;
  document.documentElement.dataset.morphing = '';
  before();
  try {
    const vt = (document as Transitioning).startViewTransition!(update);
    await vt.finished;
  } catch {
    // Una transición saltada (otra encima, o la pestaña oculta) ya aplicó el cambio.
  } finally {
    delete document.documentElement.dataset.morph;
    delete document.documentElement.dataset.morphing;
    peekSheet.morphing = false;
    after();
  }
}

/* ── UNA HOJA PROPIA (ADR-307) ─────────────────────────────────────────
   Lo que no es la ficha de una cosa pero vive en la misma superficie
   («Comer»): la misma hoja (`Peek`), que crece desde el botón tocado, se
   cierra deslizando, con el ×, Esc, el velo y el atrás del sistema. Sobre la
   lente empuja una entrada superficial (`page.state.sheet`) para que el atrás
   la cierre; sobre una ficha abierta no toca la historia (la ficha cuenta
   sus entradas) ni crece (dos hojas no comparten el nombre de la transición). */
type SheetState = App.PageState & { sheet?: string };

/** Lo tocado para abrir una hoja propia: el foco vuelve a él al cerrarla. */
let localFrom: HTMLElement | null = null;
const localOpen = $state<{ name: string | null }>({ name: null });

/** Si la hoja propia `name` está abierta (reactivo). */
export function localSheetOpen(name: string): boolean {
  return localOpen.name === name || (page.state as SheetState).sheet === name;
}

export function openLocalSheet(name: string, from?: Element | null): void {
  if (localSheetOpen(name)) return;
  const el = from instanceof HTMLElement ? from : null;
  localFrom = el;
  if (currentPeek()) {
    localOpen.name = name;
    return;
  }
  const push = () => pushState('', { ...page.state, sheet: name });
  if (!canMorph(el)) {
    push();
    return;
  }
  void morph(async () => {
    el.style.viewTransitionName = '';
    push();
    await tick();
    document.documentElement.dataset.morph = 'in';
  }, () => {
    el.style.viewTransitionName = '';
  }, () => {
    el.style.viewTransitionName = MORPH;
  });
}

export function closeLocalSheet(name: string): void {
  if (localOpen.name === name) localOpen.name = null;
  else if ((page.state as SheetState).sheet === name) history.back();
  else return;
  const from = localFrom;
  localFrom = null;
  if (from) setTimeout(() => from.isConnected && focusBackTarget(from).focus({ preventScroll: true }), 0);
}
