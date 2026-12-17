<script module lang="ts">
  import type { ProjectIdentity } from '$lib/utils/identity';
  /** One next step in the margin, page-shaped: the page picks and words it. */
  export type StepVM = {
    id: string;
    /** «volver a escribir», «responder», «tarea»: what is asked, in the Desk's words. */
    verb: string;
    subject: string;
    /** «vencido» when its day has passed; nothing otherwise (the day is the row's). */
    late: string | null;
    href: string | null;
    project: ProjectIdentity | null;
  };
</script>

<script lang="ts">
  /**
   * THE MARGIN'S NEXT STEPS (ADR-138 § 6). The Planner owns what is done:
   * bolos and their performances. A conversation's next step and a task are
   * not events of the grid, so they never take a slot in it; they are
   * annotations of the day, here, each a way back to where it is resolved.
   * The rows are «Te espera» bounded to the day (`rankWaiting` with a window);
   * this only draws them, in the margin's voice.
   */
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { accentVarFor } from '$lib/utils/accent';
  import { urgentClaim } from '$lib/signal.svelte';

  interface Props {
    steps: StepVM[];
    /** Accessible name of the list («pasos»). */
    label: string;
  }

  let { steps, label }: Props = $props();

  // One amber per screen (S1, ADR-284): an overdue step claims it; the first
  // day that has one keeps it, the others say «vencido» in ink.
  let firstLate = $derived(steps.find((s) => s.late)?.id ?? null);
  const urgent = urgentClaim(() => (firstLate ? -1 : null));
</script>

<ul class="steps" aria-label={label} data-testid="planner-steps">
  {#each steps as s (s.id)}
    <li class="steps__l">
      <svelte:element this={s.href ? 'a' : 'span'} class="steps__a" {...s.href ? { href: s.href } : {}}>
        <span class="steps__meta">
          {#if s.project}<IdentityMark
              mini
              accent={accentVarFor(s.project)}
              name={s.project.name}
              initials={s.project.initials}
              icon={s.project.icon}
              markMode={s.project.mark_mode}
              markUrl={s.project.mark_url}
              markStyle={s.project.mark_style}
              slug={s.project.slug}
            />{/if}
          <span>{s.verb}</span>
          {#if s.late}<span class="steps__late" class:steps__late--on={s.id === firstLate && urgent.holds}>{s.late}</span>{/if}
        </span>
        <span class="steps__s">{s.subject}</span>
      </svelte:element>
    </li>
  {/each}
</ul>

<style>
  @layer components {
    .steps {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    /* What follows in the margin (a call, a post-it) keeps its distance. */
    .steps:not(:last-child) {
      margin-block-end: var(--space-s);
    }
    .steps__l + .steps__l {
      border-block-start: var(--divider-light);
    }
    .steps__a {
      display: block;
      min-block-size: var(--touch-target);
      padding-block: var(--space-xs);
      color: inherit;
      text-decoration: none;
      min-inline-size: 0;
    }
    .steps__meta {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      font-size: var(--text-xs);
      flex-wrap: wrap;
      font-weight: 500;
      color: var(--text-muted);
    }
    /* S1: overdue is what is missing and in a hurry, amber; red is a clash. */
    .steps__late {
      color: var(--text-muted);
    }
    .steps__late--on {
      color: var(--missing-ink);
    }
    .steps__s {
      display: block;
      font-size: var(--text-s);
      color: var(--text-color);
      overflow-wrap: anywhere;
      text-wrap: pretty;
    }
    @media (hover: hover) {
      a.steps__a:hover .steps__s {
        text-decoration: none;
      }
    }
  }
</style>
