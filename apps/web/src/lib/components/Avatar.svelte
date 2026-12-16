<script module lang="ts">
  export { personGlyph };
</script>

<script lang="ts">
  /**
   * Avatar (ADR-324). A person's circle shows their photo, initials or
   * the person glyph. An organization has a square (`ChatMonogram`).
   * · `home`: someone of the house (you, the team of the space or of a
   *   bolo) wears the HOUSE RING — a slot of paper and a ring of ink, both
   *   proportional to the circle. Someone from outside goes without. With a
   *   photo or without, the ring is what says inside or out, in every theme.
   *
   * The ring is drawn OUTSIDE the circle (box-shadow); its slot takes the
   * paper the face sits on, `--avatar-paper` (the page by default), so a
   * host on another paper passes its own. People never go under 20px.
   */
  import { appLocale, t } from '$lib/i18n';

  type Size = '2xs' | 'xs' | 's' | 'm' | 'l';

  interface Props {
    /** The photo, when there is one (`user_profile.avatar_url`, later a
        contact's); without it, initials or the person glyph. */
    src?: string | null;
    alt?: string;
    /** Whose face: what a screen reader hears. */
    name?: string | null;
    size?: Size;
    /** A measure of the host's instead of a size step (`var(--chat-mono)`):
        the circle takes it as is. */
    measure?: string;
    /** Someone of the house: the ring (ADR-324). */
    home?: boolean;
    /** A dot on the avatar's lower edge, in --success: «someone else is
        here» (ADR-204). Colour only, so whoever sets it says the same in
        words for a screen reader (the account trigger does, in its name). */
    signal?: boolean;
    /** Beside the name already: hidden from assistive tech. */
    decorative?: boolean;
  }

  let { src = null, alt, name, size = 'm', measure, home = false, signal = false, decorative = false }: Props = $props();

  let label = $derived(alt ?? name ?? t('ui.avatar', appLocale()));
  let imageFailed = $state(false);

  // Reset the failure flag when src changes (a new url gets its chance).
  $effect(() => {
    src;
    imageFailed = false;
  });
  let photo = $derived(Boolean(src) && !imageFailed);
  let initials = $derived.by(() => {
    const raw = (name ?? '').trim();
    if (!raw) return '';
    const clean = raw.includes('@') ? raw.split('@')[0] : raw;
    const parts = clean.split(/[\s._-]+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  });
</script>

{#snippet personGlyph(className?: string)}
  <svg width="1em" height="1em" class={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="7.25" r="3.75" />
    <path d="M4.25 20c.45-3.85 3.4-6.1 7.75-6.1s7.3 2.25 7.75 6.1" />
  </svg>
{/snippet}

{#snippet face()}
  <span
    class={measure ? 'avatar' : `avatar avatar--${size}`}
    class:avatar--home={home}
    style={measure ? `--avatar-size: ${measure}` : undefined}
    role={decorative ? undefined : 'img'}
    aria-label={decorative ? undefined : label}
    aria-hidden={decorative || undefined}
  >
    {#if photo}
      <img class="avatar__photo" src={src} alt="" onerror={() => (imageFailed = true)} />
    {:else if initials}
      <span class="avatar__initials" data-initials={initials} aria-hidden="true"></span>
    {:else}
      {@render personGlyph('avatar__calm')}
    {/if}
  </span>
{/snippet}

{#if signal}
  <span class="avatar-signal">
    {@render face()}
    <span class="avatar-signal__dot" aria-hidden="true"></span>
  </span>
{:else}
  {@render face()}
{/if}
