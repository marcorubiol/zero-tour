<script lang="ts">
  /**
   * PerfClashStrip — the clash said on ONE quiet line over the six tabs
   * (ADR-349 block 4, decision A2 of Marco; 236): seen at once from any tab,
   * the road sheet included, with one door to «Equipo», where `PerfClash`
   * resolves it in one step. Only while a clash is open (not kept knowingly);
   * the mark is the plan's red, the words stay in ink.
   */
  import { tHere, type Locale } from '$lib/i18n';

  interface Props {
    /** Open clashes (not kept): their sentences, already in words. */
    count: number;
    /** The first one, said: «Marta también está en Concierto · Girona». */
    first: string;
    /** Already on «Equipo»: the door is not drawn, the notice there says it all. */
    onTeam: boolean;
    onopen: () => void;
    locale: Locale;
  }

  let { count, first, onTeam, onopen, locale }: Props = $props();
  const t = tHere();
</script>

{#if count > 0 && !onTeam}
  <div class="cstrip" role="status" data-testid="perf-clash-strip">
    <span class="cstrip__mark" aria-hidden="true"></span>
    <span class="cstrip__text">{count === 1 ? first : t('clash.title_many', locale, { n: count })}</span>
    <button type="button" class="btn--secondary btn--s cstrip__go" data-testid="perf-clash-strip-open" onclick={onopen}
      >{t('clash.strip_resolve', locale)}</button
    >
  </div>
{/if}

<style>
  @layer components {
    .cstrip {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
      padding: var(--space-2xs) var(--space-s);
      border-inline-start: calc(var(--signal-clash-rule) * 3) var(--signal-clash-style) var(--signal-clash);
      border-radius: var(--radius);
      background: var(--signal-clash-wash);
    }
    .cstrip__mark {
      inline-size: 0.5rem;
      block-size: 0.5rem;
      flex: none;
      border-radius: 50%;
      background: var(--signal-clash);
    }
    .cstrip__text {
      flex: 1;
      min-inline-size: 0;
      overflow: hidden;
      color: var(--text-color);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .cstrip__go {
      flex: none;
    }
  }
</style>
