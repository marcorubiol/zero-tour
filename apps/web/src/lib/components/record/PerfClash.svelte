<script lang="ts" module>
  /** One clash, ready to say: who, what holds them, and whether it was kept knowingly. */
  export interface ClashItem {
    /** `clashKey`: who and what holds them. */
    key: string;
    /** Null: the whole company is closed that day. */
    personId: string | null;
    name: string;
    /** The other events that hold them, in words («Concierto · Girona»). */
    where: readonly string[];
    away: boolean;
    acknowledged: boolean;
  }

  /** One clash in words: the notice's row, and the strip over the tabs (A2). */
  export function clashSentence(
    c: ClashItem,
    t: (key: string, locale: import('$lib/i18n').Locale, vars?: Record<string, string | number>) => string,
    locale: import('$lib/i18n').Locale,
  ): string {
    if (c.personId === null) return t('clash.company_away', locale);
    if (c.where.length > 0) {
      const where = c.where.join(' · ');
      return c.away
        ? t('clash.person_elsewhere_away', locale, { name: c.name, where })
        : t('clash.person_elsewhere', locale, { name: c.name, where });
    }
    return t('clash.person_away', locale, { name: c.name });
  }
</script>

<script lang="ts">
  /**
   * THE CLASH, SAID ONCE AND RESOLVED IN ONE STEP (ADR-349, block 4).
   *
   * One calm notice, the plan's red reserved for exactly this (`--signal-clash`:
   * a person in two places, S1), with the four ways out on the row of whom it
   * is about, each one tap:
   *
   *   Retirar   — they say «no voy» here: they leave this call;
   *   Sustituir — the same, and the team's picker opens to put someone else;
   *   Mover     — the date opens in place, on the head;
   *   Mantener  — kept knowingly: the notice goes quiet for the session and
   *               nothing is written to the plan (it never blocks the work).
   *
   * Whoever cannot edit the plan reads the notice and is offered no door.
   */
  import { tHere, type Locale } from '$lib/i18n';

  interface Props {
    items: readonly ClashItem[];
    canEdit: boolean;
    /** The person a write is out for: their doors wait. */
    busy?: string | null;
    onretire: (personId: string) => void;
    onreplace: (personId: string) => void;
    onmove: () => void;
    onkeep: (key: string) => void;
    onunkeep: (key: string) => void;
    locale: Locale;
  }

  let { items, canEdit, busy = null, onretire, onreplace, onmove, onkeep, onunkeep, locale }: Props = $props();
  const t = tHere();

  let open = $derived(items.filter((c) => !c.acknowledged));
  let kept = $derived(items.filter((c) => c.acknowledged));

  const sentence = (c: ClashItem): string => clashSentence(c, t, locale);
</script>

{#if open.length > 0}
  <section class="clash" role="status" aria-label={t('clash.title', locale)} data-testid="perf-clash" id="clash">
    <p class="clash__head">
      <span class="clash__mark" aria-hidden="true"></span>
      <span>{open.length === 1 ? t('clash.title', locale) : t('clash.title_many', locale, { n: open.length })}</span>
    </p>
    <ul class="clash__list" role="list">
      {#each open as c (c.key)}
        <li class="clash__row" data-testid="perf-clash-row">
          <p class="clash__text">{sentence(c)}</p>
          {#if canEdit}
            <div class="clash__acts" role="group" aria-label={t('clash.actions', locale)}>
              {#if c.personId}
                {@const pid = c.personId}
                <button
                  type="button"
                  class="btn--secondary btn--s"
                  data-testid="perf-clash-retire"
                  disabled={busy !== null}
                  aria-busy={busy === pid || undefined}
                  onclick={() => onretire(pid)}>{t('clash.retire', locale)}</button
                >
                <button
                  type="button"
                  class="btn--secondary btn--s"
                  data-testid="perf-clash-replace"
                  disabled={busy !== null}
                  onclick={() => onreplace(pid)}>{t('clash.replace', locale)}</button
                >
              {/if}
              <button type="button" class="btn--secondary btn--s" data-testid="perf-clash-move" onclick={onmove}
                >{t('clash.move', locale)}</button
              >
              <button type="button" class="btn--quiet btn--s" data-testid="perf-clash-keep" onclick={() => onkeep(c.key)}
                >{t('clash.keep', locale)}</button
              >
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}
{#if kept.length > 0}
  <ul class="clash__kept" role="list" data-testid="perf-clash-kept">
    {#each kept as c (c.key)}
      <li>
        <span>{t('clash.kept', locale, { what: sentence(c) })}</span>
        <button type="button" class="btn--quiet btn--xs" onclick={() => onunkeep(c.key)}>{t('clash.unkeep', locale)}</button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  @layer components {
    /* A notice, not an alarm: the paper's own surface, a clash rule on its
       edge and the mark in the plan's red. The words stay in ink. */
    .clash {
      display: grid;
      gap: var(--space-s);
      padding: var(--space-s) var(--space-m);
      border-inline-start: calc(var(--signal-clash-rule) * 3) var(--signal-clash-style) var(--signal-clash);
      border-radius: var(--radius);
      background: var(--signal-clash-wash);
    }
    .clash__head {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      margin: 0;
      font-weight: 600;
    }
    .clash__mark {
      inline-size: 0.5rem;
      block-size: 0.5rem;
      flex: none;
      border-radius: 50%;
      background: var(--signal-clash);
    }
    .clash__list {
      display: grid;
      gap: var(--space-s);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .clash__row {
      display: grid;
      gap: var(--space-xs);
    }
    .clash__text {
      margin: 0;
      color: var(--text-color);
    }
    .clash__acts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }
    .clash__acts > button {
      min-block-size: var(--touch-target);
    }
    .clash__kept {
      display: grid;
      gap: var(--space-2xs);
      margin: 0;
      padding: 0;
      list-style: none;
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .clash__kept li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
    }
  }
</style>
