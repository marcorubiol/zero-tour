<script lang="ts">
  import { onMount } from 'svelte';
  import BrandMark from '$lib/components/BrandMark.svelte';
  import { appLocale, t } from '$lib/i18n';

  const locale = appLocale();

  let online = $state(true);

  onMount(() => {
    // Show the actual current state on mount, then live-update.
    online = navigator.onLine;
    const onChange = () => (online = navigator.onLine);
    window.addEventListener('online', onChange);
    window.addEventListener('offline', onChange);
    return () => {
      window.removeEventListener('online', onChange);
      window.removeEventListener('offline', onChange);
    };
  });

  function retry() {
    location.reload();
  }
</script>

<svelte:head>
  <title>{t('offline.title', locale)}</title>
</svelte:head>

<main class="offline" lang={locale}>
  <div class="offline__body">
    <BrandMark size="m" />
    <p class="offline__status" role="status">{t(online ? 'offline.back' : 'offline.away', locale)}</p>
    {#if online}
      <button type="button" class="btn--primary btn--s" onclick={retry}>{t('offline.reload', locale)}</button>
    {/if}
  </div>
</main>

<style>
  @layer components {
    .offline {
      display: grid;
      place-items: center;
      min-block-size: 100dvh;
      padding: var(--space-m);
      background: var(--bg);
    }
    .offline__body {
      display: grid;
      justify-items: start;
      gap: var(--space-m);
      inline-size: min(100%, 32rem);
      padding: clamp(var(--space-l), 4vw, var(--space-xl));
      border: var(--divider-light);
      border-radius: var(--radius-xl);
      background: var(--bg-ultra-light);
    }
    .offline__status {
      margin: 0;
      font-size: var(--text-m);
      line-height: 1.55;
      text-wrap: pretty;
    }
  }
</style>
