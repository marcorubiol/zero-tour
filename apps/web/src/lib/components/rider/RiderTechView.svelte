<script lang="ts">
  /**
   * RiderTechView — the music rider's three blocks, to read (236, ADR-349
   * block 7): Backline (who brings each piece), Input list (the channels) and
   * Stage plot (the file or link). On a gig, a block the gig varied says so.
   * Empty blocks are not drawn; nothing at all draws one quiet line.
   */
  import { safeHref } from '$lib/utils/safe-url';
  import { tHere, type Locale } from '$lib/i18n';
  import type { BacklineItem, InputChannel } from '$lib/rider-tech';

  interface Props {
    backline: readonly BacklineItem[];
    inputList: readonly InputChannel[];
    stagePlotPath?: string | null;
    stagePlotName?: string | null;
    stagePlotNote?: string | null;
    backlineVaried?: boolean;
    inputVaried?: boolean;
    locale: Locale;
  }

  let {
    backline,
    inputList,
    stagePlotPath = null,
    stagePlotName = null,
    stagePlotNote = null,
    backlineVaried = false,
    inputVaried = false,
    locale,
  }: Props = $props();
  const t = tHere();

  let plotHref = $derived(
    !stagePlotPath ? null : stagePlotPath.startsWith('/api/files/') ? stagePlotPath : (safeHref(stagePlotPath) ?? null),
  );
  let plotIsImage = $derived(Boolean(stagePlotPath && /\.(jpg|png)$/i.test(stagePlotPath)));
  let empty = $derived(backline.length === 0 && inputList.length === 0 && !plotHref && !stagePlotNote);
</script>

<div class="rtech" data-testid="rider-tech">
  {#if empty}
    <p class="rtech__muted">{t('rider_tech.none', locale)}</p>
  {/if}

  {#if backline.length > 0}
    <section class="rtech__block" aria-label={t('rider_tech.backline', locale)} data-testid="rider-tech-backline">
      <h4 class="rtech__head">
        {t('rider_tech.backline', locale)}
        {#if backlineVaried}<span class="rtech__varied">{t('rider_tech.varied', locale)}</span>{/if}
      </h4>
      <ul class="rtech__list" role="list">
        {#each backline as piece, i (i)}
          <li class="rtech__row">
            <span class="rtech__main">{[piece.category, piece.item].filter(Boolean).join(' · ')}</span>
            <span class="rtech__by">{t(piece.provided_by === 'venue' ? 'rider_tech.by_venue' : 'rider_tech.by_band', locale)}</span>
            {#if piece.notes}<span class="rtech__muted rtech__note">{piece.notes}</span>{/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if inputList.length > 0}
    <section class="rtech__block" aria-label={t('rider_tech.input_list', locale)} data-testid="rider-tech-inputs">
      <h4 class="rtech__head">
        {t('rider_tech.input_list', locale)}
        {#if inputVaried}<span class="rtech__varied">{t('rider_tech.varied', locale)}</span>{/if}
      </h4>
      <div class="rtech__scroll">
        <table class="rtech__table">
          <thead>
            <tr>
              <th scope="col">{t('rider_tech.ch', locale)}</th>
              <th scope="col">{t('rider_tech.source', locale)}</th>
              <th scope="col">{t('rider_tech.mic', locale)}</th>
              <th scope="col">{t('rider_tech.insert', locale)}</th>
              <th scope="col">{t('rider_tech.phantom', locale)}</th>
              <th scope="col">{t('rider_tech.monitor', locale)}</th>
              <th scope="col">{t('rider_tech.notes', locale)}</th>
            </tr>
          </thead>
          <tbody>
            {#each inputList as ch (ch.channel)}
              <tr>
                <td class="rtech__num">{ch.channel}</td>
                <td>{ch.source}</td>
                <td>{ch.mic}</td>
                <td>{ch.insert}</td>
                <td>{ch.phantom ? t('rider_tech.phantom_on', locale) : ''}</td>
                <td>{ch.monitor}</td>
                <td class="rtech__muted">{ch.notes}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>
  {/if}

  {#if plotHref || stagePlotNote}
    <section class="rtech__block" aria-label={t('rider_tech.stage_plot', locale)} data-testid="rider-tech-plot">
      <h4 class="rtech__head">{t('rider_tech.stage_plot', locale)}</h4>
      {#if plotHref && plotIsImage}
        <a href={plotHref} target="_blank" rel="noopener" class="rtech__plot">
          <img src={plotHref} alt={stagePlotName ?? t('rider_tech.stage_plot', locale)} loading="lazy" />
        </a>
      {:else if plotHref}
        <a class="link-arrow" href={plotHref} target="_blank" rel="noopener">{stagePlotName || t('rider_tech.open_plot', locale)} ↗</a>
      {/if}
      {#if stagePlotNote}<p class="rtech__note-line"><span class="rtech__varied">{t('rider_tech.varied', locale)}</span> {stagePlotNote}</p>{/if}
    </section>
  {/if}
</div>

<style>
  @layer components {
    .rtech {
      display: grid;
      inline-size: 100%;
      min-inline-size: 0;
      margin-block-start: var(--space-s);
      grid-template-columns: minmax(0, 1fr);
      font-size: var(--text-s);
      gap: var(--space-m);
    }
    .rtech__block {
      display: grid;
      min-inline-size: 0;
      grid-template-columns: minmax(0, 1fr);
      overflow-wrap: anywhere;
      gap: var(--space-xs);
    }
    .rtech__head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-xs);
      margin: 0;
      font-size: var(--text-s);
      font-weight: 600;
    }
    .rtech__varied {
      color: var(--text-muted);
      font-size: var(--text-s);
      font-weight: 400;
      padding-inline-start: var(--space-xs);
      border-inline-start: var(--divider-light);
    }
    .rtech__muted {
      margin: 0;
      color: var(--text-muted);
    }
    .rtech__list {
      display: grid;
      gap: var(--space-2xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .rtech__row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2xs) var(--space-s);
      align-items: baseline;
      justify-content: space-between;
    }
    .rtech__by {
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .rtech__note {
      flex-basis: 100%;
      font-size: var(--text-s);
    }
    .rtech__scroll {
      overflow-x: auto;
      border: var(--divider-light);
      border-radius: var(--radius-l);
    }
    .rtech__table {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: var(--text-s);
    }
    .rtech__table th,
    .rtech__table td {
      padding: var(--space-xs) var(--space-s);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      text-align: start;
      vertical-align: top;
    }
    .rtech__table th {
      color: var(--text-muted);
      background: var(--bg-light);
      font-weight: 500;
      letter-spacing: normal;
      text-transform: none;
    }
    .rtech__table tbody tr:last-child td {
      border-block-end: 0;
    }
    .rtech__num {
      font-variant-numeric: tabular-nums;
    }
    .rtech__plot img {
      display: block;
      max-inline-size: 100%;
      block-size: auto;
      border-radius: var(--radius);
    }
    .rtech__note-line {
      margin: 0;
    }
  }
</style>
