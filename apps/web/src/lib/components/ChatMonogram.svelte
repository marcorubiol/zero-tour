<script module lang="ts">
  export { companyDrawing };
</script>

<script lang="ts">
  /**
   * Con quién se habla (ADR-176, 177 y 324). Una persona lleva su avatar
   * circular. Una organización lleva un cuadrado con el dibujo de su tipo
   * o el edificio si se desconoce. El nombre lo pone quien aloja la marca.
   */
  import Avatar from '$lib/components/Avatar.svelte';

  interface Props {
    name: string | null | undefined;
    shape?: 'person' | 'organization';
    /** El tipo de la organización (`organization.kind`): elige el dibujo. */
    kind?: string | null;
    /** Del equipo: el anillo de casa (ADR-324). */
    home?: boolean;
    /** Una persona: su cara, si su dossier la tiene (ADR-327). */
    src?: string | null;
  }

  let { name, shape = 'organization', kind = null, home = false, src = null }: Props = $props();
</script>

{#snippet companyDrawing()}
  <circle cx="12" cy="6.2" r="2.55" />
  <circle cx="5" cy="10" r="2.2" />
  <circle cx="19" cy="10" r="2.2" />
  <path d="M1.5 18.5V18a3.5 3.5 0 0 1 7 0v.5M15.5 18.5V18a3.5 3.5 0 0 1 7 0v.5M8.25 13.1a4.5 4.5 0 0 1 7.5 0M3 20.5h18" />
{/snippet}

{#if shape === 'person'}
  <Avatar {src} {name} {home} measure="var(--chat-mono)" decorative />
{:else}
  <span class="mono" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {#if kind === 'theatre'}
        <path d="M8 3.5h8M5.5 8q2 1.4 4.8 1.6m3.4 0q2.8-.2 4.8-1.6M4 12q2.8 2 6.3 2.2m3.4 0Q17.2 14 20 12M2 16q3.7 2.6 8.3 2.9m3.4 0q4.6-.3 8.3-2.9" />
      {:else if kind === 'festival'}
        <path d="M1.5 5.5Q12 11 22.5 5.5M2.5 6l.8 7.7 5.1-5.8M8.7 8l3.3 9.5L15.3 8M15.6 7.9l5.1 5.8.8-7.7" />
      {:else if kind === 'presenter'}
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M7.5 7h9M7.5 11.5h.2M11 11.5h5.5M7.5 16h.2M11 16h4" />
      {:else if kind === 'institution'}
        <path d="M2 20.5h20M4 20.5v-10h16v10M12 10.5v-8l6 1.8-6 2M7.5 14v1.5M16.5 14v1.5M10.5 20.5v-5h3v5" />
      {:else if kind === 'agency'}
        <circle cx="12" cy="5.5" r="3" />
        <circle cx="5" cy="18" r="2.75" />
        <circle cx="19" cy="18" r="2.75" />
        <path d="M12 8.5v3.8M5 15.25v-1.6q0-1.35 1.35-1.35h11.3q1.35 0 1.35 1.35v1.6" />
      {:else if kind === 'company'}
        {@render companyDrawing()}
      {:else}
        <rect x="5" y="3" width="14" height="18" rx="1.5" />
        <path d="M9 7.5h1M14 7.5h1M9 11.5h1M14 11.5h1M10 21v-5h4v5M3 21h18" />
      {/if}
    </svg>
  </span>
{/if}

<style>
  @layer components {
    /* The square: the same grey as a face without a photo, a corner that
       follows the theme (square in Punk), the drawing in the muted ink. */
    .mono {
      display: inline-grid;
      flex-shrink: 0;
      place-items: center;
      inline-size: var(--chat-mono);
      block-size: var(--chat-mono);
      border-radius: min(var(--radius-m), calc(var(--chat-mono) * 0.22));
      background: color-mix(in oklch, var(--text-color) 11%, var(--bg-ultra-light));
      color: var(--text-muted);
    }
    .mono svg {
      inline-size: 68%;
      block-size: 68%;
    }
  }
</style>
