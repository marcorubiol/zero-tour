<script lang="ts">
  /**
   * PerfReadyBand — light horizontal readiness strip for the performance page
   * (Tramo v9 aesthetic over Zerø Tour's real readiness engine).
   *
   * Shows the four readiness columns (`Estado`, `Horas`, `Equipo`, `Hoja`) in
   * one calm paper surface: done items carry a quiet check; open items carry
   * their direct inline action verb from `passLines`. Any extra or hand-closed
   * preparation items (ADR-221) sit cleanly underneath.
   */
  import type { PassBox, PassClosed, PassLine } from './RecordPass.svelte';
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    locale: Locale;
    statusLabel: string;
    boxes: readonly PassBox[];
    lines: readonly PassLine[];
    closed?: readonly PassClosed[];
  }

  let { locale, statusLabel, boxes, lines, closed = [] }: Props = $props();

  const BOX_LINE_ID: Record<string, string> = {
    status: 'hold_deadline',
    hours: 'no_time',
    team: 'nobody_going',
    sheet: 'roadsheet_unshared',
  };

  function lineForBox(boxId: string): PassLine | null {
    const mapped = BOX_LINE_ID[boxId] ?? boxId;
    return lines.find((l) => l.id === mapped || l.id === boxId) ?? null;
  }

  let matchedLineIds = $derived(
    new Set(
      boxes
        .map((b) => lineForBox(b.id)?.id)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  let extraLines = $derived(lines.filter((l) => !matchedLineIds.has(l.id)));
  let allDone = $derived(boxes.length > 0 && boxes.every((b) => b.done) && lines.length === 0);
</script>

{#if boxes.length > 0 && (!allDone || closed.length > 0)}
  <section class="ready-band" aria-label={t('pass.ready', locale)} data-testid="perf-ready-band">
    <h2 class="ready-band__head">{t(allDone ? 'pass.ready_done' : 'pass.ready', locale)}</h2>

    <div class="ready-band__grid">
      {#each boxes as box (box.id)}
        {@const line = box.done ? null : lineForBox(box.id)}
        {@const verb = line?.verbs[0] ?? null}
        <div class="ready-band__cell" class:ready-band__cell--done={box.done} class:ready-band__cell--urgent={box.urgent && !box.done}>
          {#if box.done}
            <span class="ready-band__done">
              <svg class="ready-band__check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
              </svg>
              <span>{box.label}{#if box.id === 'status'} · {statusLabel}{/if}</span>
            </span>
          {:else}
            <span class="ready-band__label">
              {#if box.urgent}<span class="ready-band__dot" aria-hidden="true"></span>{/if}
              {box.label}
            </span>
            {#if line?.hand}
              <span class="ready-band__hand">
                <button
                  type="button"
                  class="ready-band__act"
                  disabled={line.hand.busy}
                  aria-label={t('pass.hand_done_aria', locale, { name: line.text })}
                  onclick={line.hand.onDone}>{t('pass.hand_done', locale)}</button
                >
                <button
                  type="button"
                  class="ready-band__act ready-band__act--muted"
                  disabled={line.hand.busy}
                  onclick={line.hand.onNa}>{t('pass.hand_na_short', locale)}</button
                >
              </span>
            {:else if verb}
              {#if verb.href}
                <a class="ready-band__act" href={verb.href} aria-label={verb.ariaLabel} data-testid={verb.testid}>{verb.label}</a>
              {:else}
                <button
                  type="button"
                  class="ready-band__act"
                  disabled={verb.disabled}
                  aria-label={verb.ariaLabel}
                  data-testid={verb.testid}
                  onclick={verb.onclick}>{verb.label}</button
                >
              {/if}
            {:else if line}
              <span class="ready-band__text">{line.text}</span>
            {:else}
              <span class="ready-band__text">{t('pass.box_open', locale)}</span>
            {/if}
            {#if line?.reason}
              <span class="ready-band__reason">{line.reason}</span>
            {/if}
          {/if}
        </div>
      {/each}
    </div>

    {#if extraLines.length > 0}
      <ul class="ready-band__extras" role="list">
        {#each extraLines as line (line.id)}
          <li class="ready-band__extra">
            <span class="ready-band__extra-text">
              {#if line.urgent}<span class="ready-band__dot" aria-hidden="true"></span>{/if}
              {line.text}
              {#if line.meta}<span class="ready-band__meta"> · {line.meta}</span>{/if}
            </span>
            <span class="ready-band__extra-acts">
              {#if line.hand}
                <button
                  type="button"
                  class="ready-band__act"
                  disabled={line.hand.busy}
                  aria-label={t('pass.hand_done_aria', locale, { name: line.text })}
                  onclick={line.hand.onDone}>{t('pass.hand_done', locale)}</button
                >
                <button
                  type="button"
                  class="ready-band__act ready-band__act--muted"
                  disabled={line.hand.busy}
                  onclick={line.hand.onNa}>{t('pass.hand_na_short', locale)}</button
                >
              {:else}
                {#each line.verbs as v (v.label)}
                  {#if v.href}
                    <a class="ready-band__act" href={v.href} aria-label={v.ariaLabel} data-testid={v.testid}>{v.label}</a>
                  {:else}
                    <button
                      type="button"
                      class="ready-band__act"
                      disabled={v.disabled}
                      aria-label={v.ariaLabel}
                      data-testid={v.testid}
                      onclick={v.onclick}>{v.label}</button
                    >
                  {/if}
                {/each}
              {/if}
            </span>
          </li>
        {/each}
      </ul>
    {/if}

    {#if closed.length > 0}
      <p class="ready-band__closed">
        <span class="ready-band__closed-label">{t('pass.closed', locale)}</span>
        {#each closed as item, i (item.id)}
          {#if i > 0}<span aria-hidden="true"> · </span>{/if}
          <button
            type="button"
            class="ready-band__reopen"
            disabled={item.busy}
            aria-label={t('pass.hand_reopen_aria', locale, { name: item.text })}
            onclick={item.onReopen}>{item.text}{#if item.meta} ({item.meta}){/if}</button
          >
        {/each}
      </p>
    {/if}
  </section>
{/if}

<style>
  @layer components {
    .ready-band {
      display: grid;
      gap: var(--space-m);
      padding: var(--space-m) var(--space-l);
      border-radius: var(--radius-m);
      background: var(--bg-light);
      border: var(--line-hairline) solid var(--border-color-light);
    }

    .ready-band__head {
      margin: 0;
      font-family: var(--font-sans);
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
    }

    .ready-band__grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
      gap: var(--space-m) var(--space-l);
      align-items: start;
    }

    .ready-band__cell {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }

    .ready-band__done {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      font-size: var(--text-s);
      color: var(--text-muted);
      line-height: 1.35;
    }

    .ready-band__check {
      inline-size: 0.95rem;
      block-size: 0.95rem;
      color: var(--signal-done);
      flex: none;
    }

    .ready-band__label {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      font-size: var(--text-xs);
      color: var(--text-muted);
      line-height: 1.3;
    }

    .ready-band__dot {
      inline-size: 0.42rem;
      block-size: 0.42rem;
      border-radius: var(--radius-circle);
      background: var(--signal-urgent);
      flex: none;
    }

    .ready-band__act {
      align-self: flex-start;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
      text-decoration: none;
      cursor: pointer;
      line-height: 1.35;
      transition: color var(--transition);
    }
    @media (hover: hover) {
      .ready-band__act:hover:not(:disabled) {
        color: var(--brand);
      }
    }
    .ready-band__act:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .ready-band__act--muted {
      font-weight: 500;
      color: var(--text-muted);
    }

    .ready-band__hand {
      display: inline-flex;
      flex-wrap: wrap;
      gap: var(--space-s);
    }

    .ready-band__text {
      font-size: var(--text-s);
      color: var(--text-color);
    }

    .ready-band__reason {
      font-size: var(--text-xs);
      color: var(--text-faint);
      line-height: 1.3;
    }

    .ready-band__extras {
      margin: 0;
      padding: var(--space-s) 0 0;
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      display: grid;
      gap: var(--space-xs);
    }

    .ready-band__extra {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-m);
      font-size: var(--text-s);
    }

    .ready-band__extra-text {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      color: var(--text-color);
    }

    .ready-band__meta {
      color: var(--text-faint);
      font-size: var(--text-xs);
    }

    .ready-band__extra-acts {
      display: inline-flex;
      flex-wrap: wrap;
      gap: var(--space-s);
    }

    .ready-band__closed {
      margin: 0;
      padding-block-start: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-xs);
      color: var(--text-faint);
    }

    .ready-band__closed-label {
      margin-inline-end: var(--space-2xs);
    }

    .ready-band__reopen {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    @media (hover: hover) {
      .ready-band__reopen:hover:not(:disabled) {
        color: var(--text-color);
      }
    }
  }
</style>
