<script lang="ts">
  /**
   * Peek: la hoja (ADR-300, sobre ADR-139 p1 A). La ficha de una cosa,
   * siempre en la misma superficie: en el móvil, una hoja que sube desde
   * abajo hasta casi arriba (una sola altura, ADR-302) y se cierra deslizándola;
   * en el escritorio, una ficha centrada sobre la lente. Fuera de Conversaciones, que
   * conserva su segundo panel (ADR-176).
   *
   *   ┌ lente, velada ─────────────────────┐
   *   │                                    │
   *   ╞══════════ ─── ═════════════════════╡  ← asa
   *   │ HOY · FUNCIÓN        Abrir      ×   │  ← cabeza: dónde estás, o «‹ sáb 30 · Zaragoza»
   *   │ (la ficha: la de siempre)           │  ← cuerpo, con su scroll
   *
   * Un <dialog> modal a pantalla entera: el navegador atrapa el foco, deja
   * la lente inerte y trae Esc. El velo es propio (no `::backdrop`) para
   * que siga al dedo, y la hoja se mueve con `transform` en `svh` (la barra
   * de Safari no la hace saltar). Cerrar (×, velo, Esc, deslizar abajo) pasa
   * por `onclose`: la dirección es la verdad y el anfitrión decide qué hay
   * abierto. El atrás del sistema llega como `popstate` y la cierra igual.
   *
   * Gestos en el móvil: la cabeza y el asa se arrastran siempre; en el
   * cuerpo, con el contenido arriba del todo, bajar baja la hoja. Al soltar,
   * `$lib/sheet` decide si cierra o vuelve a su sitio.
   */
  import type { Snippet } from 'svelte';
  import { tick } from 'svelte';
  import { peekSheet, type ClosePeekOptions } from '$lib/peek.svelte';
  import { SHEET_SLOP, dragY, sheetCloses, veilFor } from '$lib/sheet';
  import { providePeekChrome, type PeekChrome } from '$lib/peek-chrome';

  interface Props {
    open: boolean;
    /** El nombre accesible de la hoja: qué clase de cosa hay abierta. */
    label: string;
    /** La cabeza: dónde estás y qué es («Hoy · función»). */
    where: string;
    /** La pastilla de vuelta lleva el nombre de la ficha anterior. */
    back?: string | null;
    /** El × dice adónde vuelve («Cerrar y volver a Hoy»). */
    closeLabel: string;
    /** «Abrir completa»: la página de la cosa, cuando la tiene. */
    full?: { href: string; label: string } | null;
    /** Lo abierto: cuando cambia (la hoja siguió un enlace) empieza arriba y entra de lado. */
    contentKey?: string;
    /** Avanzar entra desde la derecha y volver desde la izquierda. */
    depth?: number;
    /** El móvil: la hoja desde abajo con sus gestos. */
    phone?: boolean;
    /** Reserve the full desktop sheet height from frame 0 (e.g. tabbed performance dossier). */
    fullHeight?: boolean;
    /** The sheet's name for the tests: a sheet of its own («Comer») is not the ficha's. */
    testid?: string;
    onclose: (opts?: ClosePeekOptions) => void;
    onback?: () => void;
    /** Enlace directo: lienzo de página y navegación sobre la misma ficha. */
    pageHead?: Snippet;
    children: Snippet;
  }

  let {
    open,
    label,
    where,
    back = null,
    closeLabel,
    full = null,
    contentKey = '',
    depth = 1,
    phone = false,
    fullHeight = false,
    testid = 'peek',
    onclose,
    onback,
    pageHead,
    children,
  }: Props = $props();

  /* THE PIECE'S FRAME (ADR-319): a ficha leaves its acts here, fixed at the
     foot under the thumb, and owns its full-bleed tinted header. */
  const chrome = $state<PeekChrome>({ foot: null, dock: null, stickyHead: false, focusOnly: false, more: null });
  providePeekChrome(chrome);

  let dialogEl: HTMLDialogElement | undefined = $state();
  let sheetEl: HTMLDivElement | undefined = $state();
  let bodyEl: HTMLDivElement | undefined = $state();

  /** Cuánto ha bajado la hoja desde su sitio, en px; null en el escritorio. */
  let y = $state<number | null>(null);
  /** La hoja va a su sitio con transición (no mientras sigue al dedo). */
  let settling = $state(false);
  let height = 0;
  let veil = $derived(phone && y !== null && height > 0 ? veilFor(y, height) : 1);

  function reducedMotion(): boolean {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function measure() {
    if (sheetEl) height = sheetEl.offsetHeight;
  }

  /** La hoja entra en su sitio: subiendo desde abajo, o ya ahí si ha crecido desde lo tocado. */
  function place() {
    settling = false;
    if (!phone) {
      y = null;
      return;
    }
    measure();
    if (peekSheet.morphing || reducedMotion()) {
      y = 0;
      return;
    }
    y = height;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        settling = true;
        y = 0;
      }),
    );
  }

  /** Only run the desktop appear fade when opened WITHOUT a View Transition morph
      (otherwise removing `data-morph` after vt.finished would replay opacity: 0 -> 1). */
  let animateAppear = $state(false);

  $effect(() => {
    if (!dialogEl) return;
    if (open && !dialogEl.open) {
      cancelDragClose();
      closing = false;
      slide = null;
      animateAppear = !peekSheet.morphing && !pageHead;
      dialogEl.showModal();
      place();
      void tick().then(focusTitle);
    } else if (!open && dialogEl.open) {
      dialogEl.close();
      y = null;
      animateAppear = false;
    }
  });

  // El móvil y el escritorio se cruzan (girar una tableta): la hoja se recoloca.
  $effect(() => {
    void phone;
    if (dialogEl?.open) place();
  });

  /** Un cierre por cierre: un segundo Esc antes de que la dirección se mueva
      retrocedería una página de más. Se rearma al abrir y al cambiar lo abierto. */
  let closing = false;
  function requestClose(opts?: ClosePeekOptions) {
    if (closing) return;
    closing = true;
    onclose(opts);
  }

  /* EL FOCO AL TÍTULO. La ficha llega en perezoso: si su h1 aún no está, la
     hoja toma el foco y se lo pasa al título en cuanto aparece (si nadie lo
     ha movido). Esc funciona desde el primer momento. */
  let watching: MutationObserver | null = null;
  let watchTimer: ReturnType<typeof setTimeout> | null = null;
  function stopWatching() {
    watching?.disconnect();
    watching = null;
    if (watchTimer !== null) {
      clearTimeout(watchTimer);
      watchTimer = null;
    }
  }
  function focusTitle() {
    stopWatching();
    if (!bodyEl || !open) return;
    const h1 = bodyEl.querySelector<HTMLElement>('h1');
    if (h1) {
      if (!h1.hasAttribute('tabindex')) h1.tabIndex = -1;
      h1.focus({ preventScroll: true });
      return;
    }
    bodyEl.focus({ preventScroll: true });
    const body = bodyEl;
    watching = new MutationObserver(() => {
      if (document.activeElement !== body) {
        stopWatching();
        return;
      }
      if (body.querySelector('h1')) focusTitle();
    });
    watching.observe(body, { childList: true, subtree: true });
    watchTimer = setTimeout(stopWatching, 5000);
  }
  $effect(() => () => {
    stopWatching();
    cancelDragClose();
  });

  /* Cada ficha entra desde arriba del scroll y con el foco en su título.
     Al llegar al tope, sustituir sigue siendo avanzar. */
  let slide = $state<'in' | 'back' | null>(null);
  let lastKey = '';
  let lastDepth = 1;
  $effect(() => {
    const key = contentKey;
    const d = depth;
    if (open && lastKey && key !== lastKey) {
      cancelDragClose();
      drag = null;
      settling = false;
      if (phone) y = 0;
      slide = d < lastDepth ? 'back' : 'in';
      closing = false;
      bodyEl?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      void tick().then(focusTitle);
    }
    lastKey = open ? key : '';
    lastDepth = d;
  });

  // La lente bajo la hoja conserva su scroll: solo la página deja de moverse.
  $effect(() => {
    if (!open || typeof document === 'undefined') return;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prev;
    };
  });

  /* Esc es la petición de cierre del navegador, que va al modal de arriba:
     un diálogo abierto desde dentro (el lápiz) se queda la suya. */
  function handleCancel(event: Event) {
    event.preventDefault();
    requestClose();
  }

  /** Cerrado por el navegador sin preguntar (una petición de cierre repetida). */
  function handleClose() {
    if (open) requestClose({ morph: false });
  }

  /* ── ARRASTRAR (móvil) ── */
  let drag: { y0: number; lastY: number; lastT: number; v: number; moved: boolean } | null = null;
  let dragCloseCleanup: (() => void) | null = null;
  function cancelDragClose() {
    dragCloseCleanup?.();
    dragCloseCleanup = null;
  }

  function startDrag(clientY: number, startedAt = performance.now()) {
    if (dragCloseCleanup) return;
    measure();
    drag = { y0: clientY, lastY: clientY, lastT: startedAt, v: 0, moved: false };
    settling = false;
  }

  function moveDrag(clientY: number) {
    if (!drag) return;
    const now = performance.now();
    drag.v = (clientY - drag.lastY) / Math.max(1, now - drag.lastT);
    drag.lastY = clientY;
    drag.lastT = now;
    const dy = clientY - drag.y0;
    if (Math.abs(dy) > SHEET_SLOP / 2) drag.moved = true;
    y = dragY(dy);
  }

  function endDrag() {
    if (!drag) return;
    const { v, moved } = drag;
    drag = null;
    if (!moved || y === null) return;
    const closes = sheetCloses(y, v, height);
    const instant = reducedMotion();
    settling = !instant;
    y = closes ? height : 0;
    if (!closes) return;
    // Baja hasta fuera y después cierra: ya ha vuelto a la lente con el dedo.
    if (instant || !sheetEl) requestClose({ morph: false });
    else {
      cancelDragClose();
      const el = sheetEl;
      let finished = false;
      const timer = setTimeout(() => done(), 600);
      const cleanup = () => {
        el.removeEventListener('transitionend', done);
        clearTimeout(timer);
      };
      const done = () => {
        if (finished) return;
        finished = true;
        cleanup();
        if (dragCloseCleanup === cleanup) dragCloseCleanup = null;
        requestClose({ morph: false });
      };
      dragCloseCleanup = cleanup;
      el.addEventListener('transitionend', done);
    }
  }

  function onHeadDown(event: PointerEvent) {
    // Touch is handled by the non-passive sheetEl touch listeners below so iOS
    // Safari never cancels pointer capture mid-swipe.
    if (event.pointerType === 'touch' || !phone || pageHead || event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest('button, a, input, textarea, select')) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    startDrag(event.clientY);
  }
  function onHeadMove(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    if (drag) moveDrag(event.clientY);
  }
  function onHeadEnd(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    endDrag();
  }

  function hasScrolledAncestor(target: EventTarget | null, root: HTMLElement): boolean {
    let el = target instanceof Element ? target : null;
    while (el) {
      if (el.scrollTop > 0) return true;
      if (el === root) break;
      el = el.parentElement;
    }
    return false;
  }

  // Whole-sheet non-passive touch swipe-down (iOS Safari safe): claims downward
  // pull on frame 1 from grip, head, sticky Ficha header, or body at scrollTop=0.
  $effect(() => {
    const sheet = sheetEl;
    if (!open || !sheet || !phone || pageHead) return;
    let t0 = 0;
    let x0 = 0;
    let startT = 0;
    let inChrome = false;
    let blocked = false;
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || dragCloseCleanup) {
        blocked = true;
        return;
      }
      const touch = e.touches[0]!;
      t0 = touch.clientY;
      x0 = touch.clientX;
      startT = performance.now();
      const target = e.target instanceof Element ? e.target : null;
      inChrome = Boolean(target?.closest('.peek__grab, .peek__head, .ficha__pin'));
      // Never hijack sliders, foot buttons, or buttons/links inside chrome.
      blocked = Boolean(
        target?.closest('input[type="range"], [role="slider"], .peek__foot') ||
          (inChrome && target?.closest('button, a, input, textarea, select')),
      );
    };
    const onMove = (e: TouchEvent) => {
      if (blocked || e.touches.length !== 1 || y === null) return;
      const touch = e.touches[0]!;
      const cy = touch.clientY;
      const cx = touch.clientX;
      if (!drag) {
        const dy = cy - t0;
        const dx = Math.abs(cx - x0);
        if (dx > SHEET_SLOP && dx >= Math.abs(dy)) {
          blocked = true;
          return;
        }
        if (dy <= 0) return;
        if (!inChrome && hasScrolledAncestor(e.target, sheet)) {
          blocked = true;
          return;
        }
        // Prevent iOS Safari from locking into native overscroll before SHEET_SLOP.
        if (e.cancelable) e.preventDefault();
        if (dy <= (inChrome ? SHEET_SLOP / 2 : SHEET_SLOP)) return;
        startDrag(t0, startT);
      }
      if (e.cancelable) e.preventDefault();
      moveDrag(cy);
    };
    const onEnd = () => {
      blocked = false;
      endDrag();
    };
    sheet.addEventListener('touchstart', onStart, { passive: true });
    sheet.addEventListener('touchmove', onMove, { passive: false });
    sheet.addEventListener('touchend', onEnd);
    sheet.addEventListener('touchcancel', onEnd);
    return () => {
      sheet.removeEventListener('touchstart', onStart);
      sheet.removeEventListener('touchmove', onMove);
      sheet.removeEventListener('touchend', onEnd);
      sheet.removeEventListener('touchcancel', onEnd);
    };
  });
</script>

<dialog
  bind:this={dialogEl}
  class="peek"
  class:peek--page={Boolean(pageHead)}
  aria-label={label}
  data-testid={testid}
  oncancel={handleCancel}
  onclose={handleClose}
>
  {#if pageHead}
    <div class="peek__page-head">{@render pageHead()}</div>
  {:else}
    <!-- El velo es un sitio, no un control: el × y Esc son el camino para teclado. -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      class="peek__veil"
      class:peek__veil--settling={settling}
      style:opacity={veil}
      data-testid="peek-veil"
      onclick={() => requestClose()}
    ></div>
  {/if}
  <div
    class="peek__sheet"
    class:peek__sheet--settling={settling}
    class:peek__sheet--appear={animateAppear}
    class:peek__sheet--full={fullHeight}
    class:peek__sheet--sticky={Boolean(chrome.stickyHead)}
    class:peek__sheet--focus-only={Boolean(chrome.focusOnly)}
    style:--peek-y={y === null ? null : `${y}px`}
    bind:this={sheetEl}
    data-testid="peek-sheet"
  >
    {#if !pageHead}
      <div
        class="peek__grab"
        aria-hidden="true"
        onpointerdown={onHeadDown}
        onpointermove={onHeadMove}
        onpointerup={onHeadEnd}
        onpointercancel={onHeadEnd}
      >
        <svg class="peek__grip" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2 8h12" />
        </svg>
      </div>
    {/if}
    <div
      class="peek__head"
      role="presentation"
      onpointerdown={onHeadDown}
      onpointermove={onHeadMove}
      onpointerup={onHeadEnd}
      onpointercancel={onHeadEnd}
    >
      {#if back}
        <button type="button" class="peek__back hit" data-testid="peek-back" onclick={onback}><svg width="1em" height="1em" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="translate(20 0) scale(-1 1)"><path d="m8 5 5 5-5 5" /></g></svg> {back}</button>
      {:else if chrome.stickyHead}
        <span class="visually-hidden" data-testid="peek-where">{where}</span>
      {:else}
        <span class="peek__where" data-testid="peek-where">{where}</span>
      {/if}
      <span class="peek__tools">
        {#if chrome.more}
          {@render chrome.more()}
        {/if}
        {#if full}
          {#if chrome.stickyHead}
            <a
              class="peek__x peek__full"
              href={full.href}
              data-peek="off"
              data-testid="peek-full"
              aria-label={full.label}
              title={full.label}
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 5h8v8M15 5 5 15" /></svg>
            </a>
          {:else}
            <a class="block-head__act" href={full.href} data-peek="off" data-testid="peek-full">{full.label}</a>
          {/if}
        {/if}
        {#if !(pageHead && phone)}
          <button
            type="button"
            class="peek__x"
            aria-label={closeLabel}
            aria-keyshortcuts="Escape"
            data-testid="peek-close"
            onclick={() => requestClose()}
            ><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"
              ><path d="M4 4l8 8M12 4l-8 8" /></svg
            ></button
          >
        {/if}
      </span>
    </div>
    <div class="peek__body" bind:this={bodyEl} tabindex="-1">
      {#if open}
        {#key contentKey}
          <div class="peek__content" data-slide={slide}>{@render children()}</div>
        {/key}
      {/if}
    </div>
    {#if open && (chrome.foot || chrome.dock)}
      <!-- THE PIECE'S ACTS, FIXED AT THE FOOT (ADR-319): the same three as the
           card, in the same order, under the thumb while the detail scrolls.
           A dock (ADR-344 § 8) rides above them in the same plinth, one rule. -->
      <div class="peek__foot on-paper" data-testid="peek-foot">
        {#if chrome.dock}{@render chrome.dock()}{/if}
        {#if chrome.foot}{@render chrome.foot()}{/if}
      </div>
    {/if}
  </div>
</dialog>

<style>
  @layer components {
    /* El elemento es la pantalla entera; la hoja y el velo van dentro.
       `overflow: clip` (no `hidden`): el foco inicial no puede desplazarlo. */
    .peek {
      --peek-block: calc(100svh - var(--sheet-top));
      position: fixed;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      max-inline-size: none;
      max-block-size: none;
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      overflow: clip;
      overscroll-behavior: contain;
    }
    .peek--page {
      background: var(--bg);
    }
    .peek__page-head {
      position: absolute;
      inset-block-start: 0;
      inset-inline: var(--space-m);
      block-size: var(--sheet-top);
      display: flex;
      align-items: center;
      overflow: auto;
    }
    .peek__page-head :global(.record-head__back) {
      display: inline-flex;
      flex-basis: auto;
    }
    @media (max-width: 47.999rem) {
      .peek__page-head :global(.record-head__crumbs) {
        display: none;
      }
    }
    .peek::backdrop {
      background: transparent;
    }
    .peek__veil {
      position: absolute;
      inset: 0;
      background: var(--peek-backdrop);
      touch-action: none;
    }
    .peek__veil--settling {
      transition: opacity var(--morph-duration) var(--ease-snappy);
    }

    /* El móvil: la hoja desde abajo. Mide la pantalla menos la franja de la
       lente y se mueve con `transform` (Peek la coloca). */
    /* A BOX ON THIS PAPER is a step over the paper. The root's `--bg-box` is
       a step over the canvas, which in dark is darker than the paper: every
       box in the sheet (the close button, a chip, a mark) read as a hole. */
    :global(:root[data-mode='dark']) .peek__sheet {
      --bg-box: color-mix(in oklch, var(--dialog-paper), var(--text-color) 6%);
      --bg-box-hover: color-mix(in oklch, var(--dialog-paper), var(--text-color) 10%);
    }
    .peek__sheet {
      /* THE GROUND a piece inside the sheet is drawn on. Whatever masks or
         backs something with «the background» (a dot over a line, a sticky
         foot over a scroll) reads `var(--ground, var(--bg))`: with the
         canvas colour it showed as a patch on the paper in dark (18-12). */
      --ground: var(--dialog-paper);
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      block-size: var(--peek-block);
      display: flex;
      flex-direction: column;
      background: var(--dialog-paper);
      color: var(--text-color);
      border-start-start-radius: var(--sheet-radius);
      border-start-end-radius: var(--sheet-radius);
      box-shadow: var(--box-shadow-4);
      transform: translateY(var(--peek-y, 100%));
      overflow: clip;
    }
    .peek__sheet--settling {
      transition: transform var(--morph-duration) var(--ease-snappy);
    }
    :global(:root[data-morph='in']) .peek:not(.peek--page) .peek__sheet,
    :global(:root[data-morph='out']) .peek:not(.peek--page) .peek__sheet {
      view-transition-name: ficha;
    }

    .peek__grab {
      position: absolute;
      inset-block-start: 0;
      inset-inline: 0;
      z-index: 1;
      block-size: var(--sheet-grab);
      display: grid;
      place-items: center;
      touch-action: none;
      cursor: grab;
    }
    .peek__grip {
      inline-size: var(--sheet-grip-inline);
      block-size: var(--sheet-grab);
      color: var(--border-color-dark);
    }

    /* La cabeza: dónde estás (o la pastilla de vuelta), a la izquierda; la
       página entera y el ×, a la derecha. Fuera del scroll: siempre a la vista. */
    .peek__head {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding: var(--sheet-grab) var(--space-m) var(--space-xs);
      margin-block-start: calc(var(--space-s) * -1);
      touch-action: none;
    }
    .peek__where {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-muted);
    }
    /* The acts under the thumb: on the card's own surface, out of the scroll. */
    .peek__foot {
      flex: none;
      display: grid;
      gap: var(--space-xs);
      padding: var(--space-xs) var(--space-l) max(var(--space-s), env(safe-area-inset-bottom));
      background: var(--bg-light);
      color: var(--heading-color);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    @media (max-width: 47.999rem) {
      .peek__foot {
        padding-inline: var(--space-m);
      }
    }
    .peek__foot :global(.piece__act-sub),
    .peek__foot :global(.piece__icon) {
      color: var(--text-muted);
    }
    .peek__back {
      min-inline-size: var(--touch-target);
      max-inline-size: calc(100% - var(--sheet-close) - var(--space-s));
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-block-size: var(--sheet-close);
      padding: 0 var(--space-s);
      border: 0;
      border-radius: var(--radius);
      background: var(--bg-box);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-m);
      cursor: pointer;
    }
    .peek__back svg {
      display: inline-block;
      vertical-align: middle;
    }
    @media (hover: hover) {
      .peek__back:hover {
        background: var(--bg-box-hover);
      }
    }
    .peek__tools {
      margin-inline-start: auto;
      display: inline-flex;
      align-items: center;
      gap: var(--space-s);
      flex: none;
    }
    .peek__tools :global(.menu) {
      max-block-size: calc(var(--peek-block) - var(--sheet-close) - var(--space-xxl));
      overflow-y: auto;
    }
    .peek__x,
    .peek__tools :global(.peek__x) {
      display: inline-grid;
      place-items: center;
      inline-size: var(--sheet-close);
      block-size: var(--sheet-close);
      padding: 0;
      border: 0;
      border-radius: var(--radius-circle);
      background: var(--bg-box);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-xl);
      line-height: 1;
      cursor: pointer;
    }
    @media (hover: hover) {
      .peek__x:hover,
      .peek__tools :global(.peek__x:hover) {
        background: var(--bg-box-hover);
      }
    }

    .peek__body {
      flex: 1;
      min-block-size: 0;
      overflow-x: hidden;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: var(--space-xs) var(--space-l) max(var(--space-xxl), env(safe-area-inset-bottom));
      /* A ficha's tinted head bleeds to the sheet's edges (ADR-307). */
      --ficha-bleed-inline: var(--space-l);
      --ficha-head-pad-inline: var(--space-l);
    }

    /* The ficha owns its full-bleed tinted heading. The grab handle (z-index 5)
       and floating tools / back pill (z-index 6) sit over .ficha__pin (z-index 4)
       so zero white band ever appears above the header. */
    .peek__sheet--sticky {
      --sheet-pad: var(--space-l);
      --sheet-chrome-top: var(--space-m);
      --sheet-tools: calc(var(--sheet-close) + var(--space-m));
      background: var(--bg-ultra-light);
    }
    .peek__sheet--sticky:has(.peek__tools > :global(:nth-child(2))) {
      --sheet-tools: calc(2 * var(--sheet-close) + var(--space-m));
    }
    .peek__sheet--sticky:has(.peek__tools > :global(:nth-child(3))) {
      --sheet-tools: calc(3 * var(--sheet-close) + var(--space-m));
    }
    .peek__sheet--sticky > .peek__grab {
      z-index: 5;
      block-size: var(--sheet-chrome-top);
      align-items: start;
      background: transparent;
    }
    .peek__sheet--sticky > .peek__grab > .peek__grip {
      margin-block-start: calc((var(--sheet-chrome-top) - var(--sheet-grab)) / 2);
      color: color-mix(in oklch, var(--text-color) 28%, transparent);
    }
    .peek__sheet--sticky > .peek__head {
      position: absolute;
      inset-block-start: var(--sheet-chrome-top);
      inset-inline: 0;
      z-index: 6;
      margin: 0;
      padding: 0 var(--space-m);
      pointer-events: none;
    }
    .peek__sheet--sticky > .peek__head .peek__back,
    .peek__sheet--sticky > .peek__head .peek__tools {
      pointer-events: auto;
      gap: var(--space-2xs);
    }
    .peek__sheet--sticky > .peek__head .peek__back {
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font-size: var(--text-s);
      font-weight: 500;
    }
    .peek__sheet--sticky > .peek__head .peek__full {
      text-decoration: none;
    }
    .peek__sheet--sticky > .peek__head .peek__full svg {
      inline-size: 1em;
      block-size: 1em;
      font-size: var(--text-l);
    }
    .peek__sheet--sticky > .peek__body {
      padding: 0 var(--sheet-pad) var(--space-l);
      scroll-padding-block-start: 10rem; /* sticky event header */
      --ficha-bleed-inline: var(--sheet-pad);
      --ficha-head-pad-inline: var(--sheet-pad);
      --ficha-chrome-top: var(--sheet-chrome-top);
      --ficha-top-end: var(--sheet-tools);
    }
    .peek__sheet--sticky:has(> .peek__head .peek__back) > .peek__body {
      --ficha-chrome-row: calc(var(--sheet-close) + var(--space-xs));
      --ficha-top-end: var(--sheet-pad);
    }
    .peek__sheet--sticky > .peek__foot {
      padding-inline: var(--sheet-pad);
      background: var(--bg-ultra-light);
      --surface-focus-act: var(--bg-box);
    }
    .peek__sheet--sticky > .peek__body > .peek__content {
      overflow-anchor: none;
      gap: 0;
    }
    .peek__sheet--sticky > .peek__head .peek__tools .peek__x,
    .peek__sheet--sticky > .peek__head .peek__tools :global(.peek__x) {
      background: transparent;
      color: var(--heading-color);
      border-radius: var(--radius-m);
    }
    @media (hover: hover) {
      .peek__sheet--sticky > .peek__head .peek__tools .peek__x:hover,
      .peek__sheet--sticky > .peek__head .peek__tools :global(.peek__x:hover) {
        background: var(--bg-box-hover);
      }
    }
    .peek__body:focus {
      outline: none;
    }
    .peek__body :global(h1[tabindex='-1']:focus) {
      outline: none;
    }
    .peek__content {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }
    .peek__content[data-slide='in'] {
      animation: peek-slide-in var(--duration-slow) var(--ease-snappy);
    }
    .peek__content[data-slide='back'] {
      animation: peek-slide-back var(--duration-slow) var(--ease-snappy);
    }
    @keyframes peek-slide-in {
      from {
        transform: translateX(var(--sheet-slide));
        opacity: 0;
      }
    }
    @keyframes peek-slide-back {
      from {
        transform: translateX(calc(var(--sheet-slide) * -1));
        opacity: 0;
      }
    }

    /* El escritorio: un diálogo centrado, la misma cabeza y el mismo cuerpo. */
    @media (min-width: 48rem) {
      .peek[open] {
        /* Same editorial measure and breathing room on the page and over a lens. */
        --peek-inline: min(44rem, calc(100vw - 3rem));
        --peek-block: min(88dvh, 56rem);
        display: grid;
        place-items: center;
      }
      .peek__sheet {
        position: relative;
        inset: auto;
        inline-size: var(--peek-inline);
        block-size: auto;
        max-block-size: var(--peek-block);
        border-radius: var(--radius-xl);
        border: var(--border-size) solid var(--dialog-edge);
        transform: none;
      }
      /* Changing tabs or loading a dossier should not jump the header or footer. */
      .peek__sheet--full,
      .peek__sheet:has(:global(.ficha__paper--dossier)) {
        block-size: var(--peek-block);
      }
      .peek__sheet .peek__grab {
        display: none;
      }

      .peek__head {
        margin-block-start: 0;
        padding-block-start: var(--space-s);
        touch-action: auto;
      }
      .peek__page-head {
        inset-inline: auto;
        inline-size: var(--peek-inline);
        block-size: calc((100dvh - var(--peek-block)) / 2);
      }
      .peek__veil {
        backdrop-filter: blur(var(--space-2xs));
      }
    }
    @media (min-width: 48rem) and (prefers-reduced-motion: no-preference) {
      .peek__sheet--appear {
        animation: peek-appear var(--duration-slow) var(--ease-snappy);
      }
      @keyframes peek-appear {
        from {
          opacity: 0;
          transform: scale(0.98);
        }
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .peek__sheet--settling,
      .peek__veil--settling {
        transition: none;
      }
      .peek__content[data-slide] {
        animation: none;
      }
    }
  }
</style>
