<script lang="ts" module>
  import type { BacklineItem, InputChannel } from '$lib/rider-tech';

  /** An editor row: what the form holds before `cleanBackline` / `cleanInputList`. */
  export type BacklineDraft = { category: string; item: string; provided_by: 'band' | 'venue'; notes: string };
  export type InputDraft = {
    channel: number | null;
    source: string;
    mic: string;
    insert: string;
    phantom: boolean;
    monitor: string;
    notes: string;
  };

  export const blankPiece = (): BacklineDraft => ({ category: '', item: '', provided_by: 'band', notes: '' });
  export const blankChannel = (channel: number | null): InputDraft => ({
    channel,
    source: '',
    mic: '',
    insert: '',
    phantom: false,
    monitor: '',
    notes: '',
  });

  export function backlineDraft(rows: readonly BacklineItem[]): BacklineDraft[] {
    return rows.map((r) => ({ ...r }));
  }
  export function inputDraft(rows: readonly InputChannel[]): InputDraft[] {
    return rows.map((r) => ({ ...r }));
  }
</script>

<script lang="ts">
  /**
   * RiderTechEditor — the backline and the input list, to write (236,
   * ADR-349 block 7). Two folded blocks; each row says what it is, and the
   * empty rows the form leaves are dropped on save (`cleanBackline`,
   * `cleanInputList`). The stage plot is the parent's (it is a file).
   */
  import { tHere, type Locale } from '$lib/i18n';

  interface Props {
    backline: BacklineDraft[];
    inputs: InputDraft[];
    /** Open the blocks at first (a show without any yet: closed). */
    open?: boolean;
    idPrefix: string;
    locale: Locale;
  }

  let { backline = $bindable(), inputs = $bindable(), open = false, idPrefix, locale }: Props = $props();
  const t = tHere();

  function addPiece() {
    backline = [...backline, blankPiece()];
  }
  function removePiece(i: number) {
    backline = backline.filter((_, j) => j !== i);
  }
  function addChannel() {
    const next = inputs.reduce((max, r) => Math.max(max, r.channel ?? 0), 0) + 1;
    inputs = [...inputs, blankChannel(Math.min(next, 128))];
  }
  function removeChannel(i: number) {
    inputs = inputs.filter((_, j) => j !== i);
  }
</script>

<div class="rted">
  <details class="rted__block" open={open || backline.length > 0} data-testid={`${idPrefix}-backline`}>
    <summary class="rted__sum hit">{t('rider_tech.backline', locale)} · {backline.length}</summary>
    <ul class="rted__rows" role="list">
      {#each backline as piece, i (i)}
        <li class="rted__row rted__row--piece">
          <input class="rted__in" aria-label={t('rider_tech.category', locale)} placeholder={t('rider_tech.category_ph', locale)} bind:value={piece.category} maxlength="120" />
          <input class="rted__in" aria-label={t('rider_tech.item', locale)} placeholder={t('rider_tech.item_ph', locale)} bind:value={piece.item} maxlength="120" />
          <select class="rted__in" aria-label={t('rider_tech.provided_by', locale)} bind:value={piece.provided_by}>
            <option value="band">{t('rider_tech.by_band', locale)}</option>
            <option value="venue">{t('rider_tech.by_venue', locale)}</option>
          </select>
          <input class="rted__in" aria-label={t('rider_tech.notes', locale)} placeholder={t('rider_tech.notes', locale)} bind:value={piece.notes} maxlength="500" />
          <button type="button" class="btn--quiet btn--xs" aria-label={t('rider_tech.remove', locale)} onclick={() => removePiece(i)}>×</button>
        </li>
      {/each}
    </ul>
    <button type="button" class="rted__add verb hit" data-testid={`${idPrefix}-backline-add`} onclick={addPiece}>+ {t('rider_tech.add_piece', locale)}</button>
  </details>

  <details class="rted__block" open={open || inputs.length > 0} data-testid={`${idPrefix}-inputs`}>
    <summary class="rted__sum hit">{t('rider_tech.input_list', locale)} · {inputs.length}</summary>
    <ul class="rted__rows" role="list">
      {#each inputs as ch, i (i)}
        <li class="rted__row rted__row--channel">
          <input class="rted__in rted__ch" type="number" min="1" max="128" aria-label={t('rider_tech.ch', locale)} bind:value={ch.channel} />
          <input class="rted__in" aria-label={t('rider_tech.source', locale)} placeholder={t('rider_tech.source_ph', locale)} bind:value={ch.source} maxlength="120" />
          <input class="rted__in" aria-label={t('rider_tech.mic', locale)} placeholder={t('rider_tech.mic_ph', locale)} bind:value={ch.mic} maxlength="120" />
          <input class="rted__in" aria-label={t('rider_tech.insert', locale)} placeholder={t('rider_tech.insert', locale)} bind:value={ch.insert} maxlength="120" />
          <label class="rted__check"><input type="checkbox" bind:checked={ch.phantom} /> {t('rider_tech.phantom', locale)}</label>
          <input class="rted__in" aria-label={t('rider_tech.monitor', locale)} placeholder={t('rider_tech.monitor', locale)} bind:value={ch.monitor} maxlength="120" />
          <input class="rted__in" aria-label={t('rider_tech.notes', locale)} placeholder={t('rider_tech.notes', locale)} bind:value={ch.notes} maxlength="500" />
          <button type="button" class="btn--quiet btn--xs" aria-label={t('rider_tech.remove', locale)} onclick={() => removeChannel(i)}>×</button>
        </li>
      {/each}
    </ul>
    <button type="button" class="rted__add verb hit" data-testid={`${idPrefix}-inputs-add`} onclick={addChannel}>+ {t('rider_tech.add_channel', locale)}</button>
  </details>
</div>

<style>
  @layer components {
    .rted {
      display: grid;
      container-type: inline-size;
      font-size: var(--text-s);
      gap: var(--space-s);
    }
    .rted__block {
      display: grid;
      gap: var(--space-xs);
    }
    .rted__sum {
      cursor: pointer;
      font-weight: 600;
    }
    .rted__rows {
      display: grid;
      gap: var(--space-xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .rted__row {
      display: grid;
      gap: var(--space-xs);
      align-items: center;
      padding-block-end: var(--space-xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .rted__row--piece {
      grid-template-columns: 1fr 2fr 1fr 2fr auto;
    }
    .rted__row--channel {
      grid-template-columns: 4rem repeat(3, minmax(0, 1fr)) auto repeat(2, minmax(0, 1fr)) auto;
    }
    @container (max-width: 40rem) {
      .rted__row--piece,
      .rted__row--channel {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .rted__row button {
        justify-self: end;
        grid-column: 2;
      }
    }
    .rted__row button {
      min-inline-size: var(--touch-target);
      min-block-size: var(--touch-target);
    }
    .rted__in {
      box-sizing: border-box;
      min-inline-size: 0;
      inline-size: 100%;
      min-block-size: max(var(--control-size-s), var(--touch-target));
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg);
      color: var(--text-color);
      font: inherit;
    }
    .rted__ch {
      font-variant-numeric: tabular-nums;
    }
    .rted__check {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      min-block-size: var(--touch-target);
    }
    .rted__add {
      justify-self: start;
      min-block-size: var(--touch-target);
    }
  }
</style>
