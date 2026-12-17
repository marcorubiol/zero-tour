<script lang="ts">
  /**
   * Dialog — the one frame for every add and edit (ADR-139 p4, p7).
   *
   * The paper sits one step above the canvas with a hairline, so it never
   * melts into a dark page. The title is one step below the lens title. The body scrolls on its
   * own and the foot stays put; on a phone the paper is a sheet from below.
   *
   * The foot has two ends: `actions` on the right (a quiet «Cancelar» and
   * the one primary), `lead` on the left for the action that is not the
   * point of the dialog (delete, switch to another form) — always a word.
   *
   * THE SAVE MODEL (p7 A): a dialog writes nothing until its primary
   * button. So the frame owns what every dialog would otherwise get wrong:
   * - Esc or a click outside, with something written, does not throw it
   *   away: the foot asks, in one line, «discard or keep editing». With
   *   nothing written it closes, as before. «Cancelar» is an explicit
   *   discard and never asks. «Written» is read from the fields themselves
   *   (any value that differs from the one the dialog opened with), plus
   *   `dirty` for what is not a field (a list of people changed in place).
   *   A host that keeps its own draft (`keepsDraft`: «Añadir al plan», whose
   *   draft comes back on reopen) has nothing to lose, so the frame just
   *   closes.
   * - ⌘↵ / Ctrl↵ presses the primary button from any field.
   * - The first focus lands on the first field, never on a type pill.
   *
   * ON A PHONE the sheet has the hoja's grip (`Peek`) and goes down with the
   * finger from it or from its head ($lib/sheet). Let go far or fast enough,
   * it asks to close as Esc does: with something written it springs back and
   * the foot asks «¿Descartar cambios?».
   */
  import type { Snippet } from 'svelte';
  import { tick } from 'svelte';
  import LensTitle from './LensTitle.svelte';
  import { firstField, isSubmitShortcut, snapshotControls, submitTarget } from '$lib/dialog-guard';
  import { claimInvalidFocus } from '$lib/field-validity';
  import { appLocale, t } from '$lib/i18n';
  import { SHEET_SLOP, dragY, sheetCloses } from '$lib/sheet';
  import { MOBILE_QUERY } from '$lib/breakpoints';

  type Size = 's' | 'm' | 'l';

  interface Props {
    open?: boolean;
    title?: string;
    description?: string;
    size?: Size;
    closeOnBackdrop?: boolean;
    /** Unsaved work that is not a field value (the frame reads fields itself). */
    dirty?: boolean;
    /** The host keeps what was written across a close (a draft that comes
        back on reopen, with its own «Descartar»), so Esc and a click outside
        simply close: there is nothing to lose, nothing to ask. */
    keepsDraft?: boolean;
    /** Do not auto-focus the first input on open (e.g. reading a chat or jumping to a pinned message). */
    noAutoFocus?: boolean;
    onclose?: () => void;
    children?: Snippet;
    actions?: Snippet;
    lead?: Snippet;
  }

  let {
    open = $bindable(false),
    title,
    description,
    size = 'm',
    closeOnBackdrop = true,
    dirty = false,
    keepsDraft = false,
    noAutoFocus = false,
    onclose,
    children,
    actions,
    lead,
  }: Props = $props();

  const locale = appLocale();

  let dialogEl: HTMLDialogElement | undefined = $state();
  let panelEl: HTMLDivElement | undefined = $state();
  let keepEl: HTMLButtonElement | undefined = $state();
  let titleId = $derived(`dialog-${Math.random().toString(36).slice(2, 8)}`);

  /** The question in the foot: «discard or keep editing». */
  let confirming = $state(false);
  /** Something was typed or picked since the dialog opened. */
  let touched = false;
  /** The fields as the dialog opened with them. */
  let snapshot = '';
  let returnFocus: HTMLElement | null = null;

  $effect(() => {
    if (!dialogEl) return;
    if (open && !dialogEl.open) {
      confirming = false;
      touched = false;
      dialogEl.showModal();
      void settle();
    } else if (!open && dialogEl.open) {
      confirming = false;
      dialogEl.close();
    }
  });

  /** After the parent's open-reset has painted: remember the fields and
      put the caret in the first one on pointer-fine devices (never on touch,
      where auto-focus pops the virtual keyboard over half the screen). */
  async function settle() {
    await tick();
    if (!panelEl) return;
    snapshot = snapshotControls(panelEl);
    const active = document.activeElement;
    const autofocused = active instanceof HTMLElement && active.hasAttribute('autofocus');
    const isTouch = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false);
    if (!autofocused && !noAutoFocus && !isTouch) {
      firstField(panelEl.querySelector<HTMLElement>('.dialog__body') ?? panelEl)?.focus();
    } else if (!autofocused) {
      // Keep focus inside the dialog without letting showModal() leave a
      // heavy focus ring on the first close/back button or opening the keyboard.
      panelEl.focus({ preventScroll: true });
    }
  }

  $effect(() => {
    if (typeof document === 'undefined') return;
    if (!open) return;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prev;
    };
  });

  function hasUnsaved(): boolean {
    if (keepsDraft) return false;
    if (dirty) return true;
    return touched && Boolean(panelEl) && snapshotControls(panelEl!) !== snapshot;
  }

  function finish() {
    confirming = false;
    if (open) {
      open = false;
      onclose?.();
    }
  }

  /** Esc or a click outside: close, or ask when something is written. */
  async function requestClose() {
    if (confirming) return;
    if (!hasUnsaved()) return finish();
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    confirming = true;
    await tick();
    keepEl?.focus();
  }

  function keepEditing() {
    confirming = false;
    returnFocus?.focus();
    returnFocus = null;
  }

  function handleClose() {
    // The native close (Esc with nothing written, or `open = false`).
    finish();
  }

  function handleCancel(event: Event) {
    // Backup for a close request that skipped keydown: never lose work.
    if (confirming || hasUnsaved()) {
      event.preventDefault();
      if (!confirming) void requestClose();
    }
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      if (confirming) {
        event.preventDefault();
        keepEditing();
      } else if (hasUnsaved()) {
        event.preventDefault();
        void requestClose();
      }
      return;
    }
    // ⌘↵ saves what is being written: a dialog with no field (a confirm
    // before sending or deleting) keeps its click.
    if (isSubmitShortcut(event) && panelEl && !confirming && firstField(panelEl)) {
      const target = submitTarget(panelEl);
      event.preventDefault();
      if (target?.kind === 'button') target.el.click();
      else target?.el.requestSubmit();
    }
  }

  function handleBackdropClick(event: MouseEvent) {
    if (!closeOnBackdrop) return;
    if (event.target === dialogEl) void requestClose();
  }

  /** No browser bubble anywhere in a dialog: a Field says it under the
      value; a bare control at least gets the caret. */
  function handleInvalid(event: Event) {
    event.preventDefault();
    const el = event.target;
    if (el instanceof HTMLElement && !el.closest('.field') && claimInvalidFocus()) el.focus();
  }

  /* ── ARRASTRAR (móvil): the grip, the head, and the body at scrollTop=0 take the finger, as in `Peek`. ── */
  /** How far the sheet has gone down with the finger, in px; null at rest. */
  let dragOffset = $state<number | null>(null);
  let settling = $state(false);
  let drag: { y0: number; lastY: number; lastT: number; v: number; moved: boolean; height: number } | null = null;
  /** Only the phone's sheet goes down: on a desk the paper is centred.
      Asked at the press, not kept: most dialogs are never dragged. */
  const onPhone = () => window.matchMedia?.(MOBILE_QUERY).matches ?? false;

  function beginDrag(clientY: number, startedAt = performance.now()) {
    if (!panelEl) return;
    drag = { y0: clientY, lastY: clientY, lastT: startedAt, v: 0, moved: false, height: panelEl.offsetHeight };
    settling = false;
  }

  function updateDrag(clientY: number) {
    if (!drag) return;
    const now = performance.now();
    drag.v = (clientY - drag.lastY) / Math.max(1, now - drag.lastT);
    drag.lastY = clientY;
    drag.lastT = now;
    const dy = clientY - drag.y0;
    if (Math.abs(dy) > SHEET_SLOP / 2) drag.moved = true;
    dragOffset = dragY(dy);
  }

  function finishDrag() {
    if (!drag) return;
    const { v, moved, height } = drag;
    drag = null;
    if (!moved || dragOffset === null) {
      dragOffset = null;
      return;
    }
    const closes = sheetCloses(dragOffset, v, height);
    settling = !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    // With nothing written it leaves with the finger; with something, it
    // comes back up and the foot asks.
    if (closes && !confirming && !hasUnsaved()) {
      dragOffset = null;
      finish();
      return;
    }
    dragOffset = null;
    if (closes) void requestClose();
  }

  function onGrabDown(event: PointerEvent) {
    // Touch is owned by the non-passive touch listeners on panelEl (iOS Safari
    // cancels pointer capture inside scrollable panels).
    if (event.pointerType === 'touch' || event.button !== 0 || !panelEl || !onPhone()) return;
    if (event.target instanceof Element && event.target.closest('button, a, input, textarea, select')) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    beginDrag(event.clientY);
  }

  function onGrabMove(event: PointerEvent) {
    if (event.pointerType === 'touch' || !drag) return;
    updateDrag(event.clientY);
  }

  function onGrabEnd(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    finishDrag();
  }

  /** True when the touch started inside a scrollable element already scrolled down. */
  function hasScrolledAncestor(target: EventTarget | null, root: HTMLElement): boolean {
    let el = target instanceof Element ? target : null;
    while (el) {
      if (el.scrollTop > 0) return true;
      if (el === root) break;
      el = el.parentElement;
    }
    return false;
  }

  // Touch pull-to-dismiss on the whole sheet (same non-passive touch pattern as Peek.svelte):
  // works from the grip, header, preview banner, or body when at scrollTop === 0 on iOS Safari.
  $effect(() => {
    const panel = panelEl;
    if (!open || !panel) return;
    let t0 = 0;
    let x0 = 0;
    let startT = 0;
    let inChrome = false;
    let blocked = false;
    const onStart = (e: TouchEvent) => {
      if (!onPhone() || e.touches.length !== 1) {
        blocked = true;
        return;
      }
      const touch = e.touches[0]!;
      t0 = touch.clientY;
      x0 = touch.clientX;
      startT = performance.now();
      const target = e.target instanceof Element ? e.target : null;
      inChrome = Boolean(target?.closest('.dialog__grab, .dialog__header'));
      // Never hijack sliders, or close button taps in the header.
      blocked = Boolean(
        target?.closest('input[type="range"], [role="slider"]') ||
          (inChrome && target?.closest('button, a')),
      );
    };
    const onMove = (e: TouchEvent) => {
      if (blocked || e.touches.length !== 1) return;
      const touch = e.touches[0]!;
      const cy = touch.clientY;
      const cx = touch.clientX;
      if (!drag) {
        const dy = cy - t0;
        const dx = Math.abs(cx - x0);
        // Horizontal gesture (e.g. scrolling a horizontal strip): hand back to browser.
        if (dx > SHEET_SLOP && dx >= Math.abs(dy)) {
          blocked = true;
          return;
        }
        // Upward scroll: let the panel scroll normally.
        if (dy <= 0) return;
        if (!inChrome && hasScrolledAncestor(e.target, panel)) {
          blocked = true;
          return;
        }
        // Claim downward pull on the very first move frame so iOS Safari does
        // not lock the gesture into native overscroll before SHEET_SLOP is met.
        if (e.cancelable) e.preventDefault();
        if (dy <= (inChrome ? SHEET_SLOP / 2 : SHEET_SLOP)) return;
        beginDrag(t0, startT);
      }
      if (e.cancelable) e.preventDefault();
      updateDrag(cy);
    };
    const onEnd = () => {
      blocked = false;
      finishDrag();
    };
    panel.addEventListener('touchstart', onStart, { passive: true });
    panel.addEventListener('touchmove', onMove, { passive: false });
    panel.addEventListener('touchend', onEnd);
    panel.addEventListener('touchcancel', onEnd);
    return () => {
      panel.removeEventListener('touchstart', onStart);
      panel.removeEventListener('touchmove', onMove);
      panel.removeEventListener('touchend', onEnd);
      panel.removeEventListener('touchcancel', onEnd);
    };
  });

  let dialogClasses = $derived(`dialog dialog--${size}`);
</script>

<dialog
  bind:this={dialogEl}
  class={dialogClasses}
  aria-labelledby={title ? titleId : undefined}
  onclose={handleClose}
  oncancel={handleCancel}
  onkeydown={handleKeydown}
  onclick={handleBackdropClick}
>
  <div
    class="dialog__panel"
    class:dialog__panel--settling={settling}
    style:--dialog-y={dragOffset === null ? null : `${dragOffset}px`}
    tabindex="-1"
    ontransitionend={() => (settling = false)}
    bind:this={panelEl}
    oninput={() => (touched = true)}
    onchange={() => (touched = true)}
    oninvalidcapture={handleInvalid}
  >
    <!-- The hoja's grip, on a phone only (base.css): a place for the finger,
         not a control; Esc, «Cancelar» and the scrim are the keyboard's way. -->
    <div
      class="dialog__grab"
      aria-hidden="true"
      onpointerdown={onGrabDown}
      onpointermove={onGrabMove}
      onpointerup={onGrabEnd}
      onpointercancel={onGrabEnd}
    >
      <span class="dialog__grip"></span>
    </div>
    {#if title || description}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <header
        class="dialog__header"
        onpointerdown={onGrabDown}
        onpointermove={onGrabMove}
        onpointerup={onGrabEnd}
        onpointercancel={onGrabEnd}
      >
        <div class="dialog__head-row">
          {#if title}<h2 id={titleId} class="dialog__title"><LensTitle text={title} /></h2>{/if}
          <button
            type="button"
            class="dialog__close hit"
            aria-label={t('peek.close', locale)}
            onclick={() => void requestClose()}
          >
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>
        {#if description}
          <p class="dialog__description">{description}</p>
        {/if}
      </header>
    {/if}

    {#if children}
      <div class="dialog__body" inert={confirming || undefined}>{@render children()}</div>
    {/if}

    {#if confirming}
      <footer class="dialog__actions">
        <p class="dialog__lead dialog__ask" role="alert">{t('dialog.unsaved', locale)}</p>
        <button type="button" class="btn--quiet btn--s" bind:this={keepEl} onclick={keepEditing}
          >{t('dialog.keep_editing', locale)}</button
        >
        <button type="button" class="btn--secondary btn--s is-warn" onclick={finish}
          >{t('dialog.discard', locale)}</button
        >
      </footer>
    {:else if actions || lead}
      <footer class="dialog__actions">
        {#if lead}<div class="dialog__lead">{@render lead()}</div>{/if}
        {#if actions}{@render actions()}{/if}
      </footer>
    {/if}
  </div>
</dialog>

<style>
  @layer components-overrides {
    .dialog {
      --dialog-radius: var(--sheet-radius);
      --dialog-padding: clamp(var(--space-m), 4vw, calc(var(--space-m) + var(--space-xs)));
    }
    .dialog::backdrop {
      background: var(--peek-backdrop);
      backdrop-filter: blur(var(--space-2xs));
    }
    .dialog__panel {
      box-shadow: var(--box-shadow-4);
      scroll-padding-block-start: var(--sheet-grab);
    }
    .dialog__panel:focus {
      outline: none;
    }
    .dialog__header {
      gap: var(--space-xs);
      overflow-wrap: anywhere;
    }
    .dialog__head-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .dialog__close {
      flex: none;
      margin-inline-start: auto;
      display: inline-grid;
      place-items: center;
      inline-size: var(--control-size-s);
      block-size: var(--control-size-s);
      border-radius: var(--radius-m);
      color: var(--text-muted);
      transition: background var(--transition), color var(--transition);
    }
    @media (hover: hover) {
      .dialog__close:hover {
        background: var(--bg-box-hover);
        color: var(--heading-color);
      }
    }
    .dialog__close:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .dialog__title {
      font-size: var(--text-l);
      font-weight: 600;
      text-wrap: balance;
    }
    .dialog__description {
      margin: 0;
      line-height: 1.5;
      color: var(--text-muted);
    }
    .dialog__body {
      gap: var(--space-m);
      min-inline-size: 0;
    }
    .dialog__body :global(.eyebrow) {
      font-size: var(--text-s);
      font-weight: 600;
      letter-spacing: normal;
      text-transform: none;
      color: var(--heading-color);
    }
    /* In the task dialog the modal already provides the frame. The inline
       composer can expand its destination picker without a second outline. */
    .dialog__body > :global(.tc) {
      padding: 0;
      border: 0;
      outline: none;
      gap: var(--space-m);
    }
    .dialog__body > :global(.tc:has(.tc__title:focus-visible)) {
      outline: none;
    }
    .dialog__body :global(.tc__title) {
      font-size: max(var(--text-m), var(--text-field-min));
    }
    .dialog__body :global(.tc__title:focus-visible) {
      box-shadow: 0 var(--line-hairline) 0 var(--field-line-focus);
    }
    .dialog__body :global(:is(.tc__cap, .tc__target-kind, .tc__label, .tc__unit)) {
      font-family: var(--font-sans);
      text-transform: none;
      letter-spacing: normal;
      font-weight: 500;
      color: var(--text-muted);
    }
    .dialog__body :global(.tc__target .sg:has(.mark--addr)) {
      display: none;
    }
    .dialog__body :global(:is(.tc__target, .tc__add)) {
      min-block-size: var(--pick-row);
      border-radius: var(--radius-m);
      border-style: solid;
      border-color: var(--border-color-light);
      padding-inline: var(--space-s);
    }
    .dialog__body :global(.tc__target) {
      gap: var(--space-xs);
    }
    .dialog__actions {
      margin-inline: calc(-1 * var(--dialog-padding));
      padding-inline: var(--dialog-padding);
      padding-block-start: var(--space-m);
      gap: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      flex-wrap: wrap;
    }
    .dialog__actions :global(button[class*="btn--"]) {
      border-radius: var(--radius-m);
      min-block-size: max(var(--field-size), var(--touch-target));
    }
    @media (min-width: 48rem) {
      .dialog__actions {
        padding-block-end: var(--space-m);
      }
      .dialog__panel {
        scroll-padding-block-end: var(--dialog-foot-room);
      }
    }
    @media (max-width: 47.999rem) {
      .dialog__panel {
        border-inline: 0;
      }
      .dialog__grip {
        background: color-mix(in oklch, var(--text-muted) 40%, var(--dialog-paper));
      }
      .dialog__actions > :global(button) {
        white-space: normal;
        overflow-wrap: anywhere;
      }
    }
  }
</style>
