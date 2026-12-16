<script lang="ts">
  import TransportIcon from '$lib/components/TransportIcon.svelte';
  interface Props {
    /** «it is real» */
    confirmedLabel: string;
    /** «asked for — not real yet» */
    holdLabel: string;
    /** «there is a call to make here» */
    clashLabel: string;
  }

  let { confirmedLabel, holdLabel, clashLabel }: Props = $props();
</script>

<dl class="marks">
  <div class="marks__row">
    <dt class="marks__swatch marks__swatch--firm" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <rect x="1.5" y="3" width="13" height="10" rx="2" stroke-width="1" stroke-opacity=".45" /><path d="M2 4.5v7" stroke-width="2.3" />
      </svg>
    </dt>
    <dd class="marks__word">{confirmedLabel}</dd>
  </div>
  <div class="marks__row">
    <dt class="marks__swatch marks__swatch--held grain" aria-hidden="true"></dt>
    <dd class="marks__word">{holdLabel}</dd>
  </div>
  <div class="marks__row">
    <dt class="marks__swatch marks__swatch--clash" aria-hidden="true"><TransportIcon mode="clash" /></dt>
    <dd class="marks__word">{clashLabel}</dd>
  </div>
</dl>

<style>
  @layer components {
    .marks {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      margin: 0;
      padding: 0;
    }
    .marks__row {
      display: flex;
      align-items: center;
      gap: var(--space-s);
    }
    .marks__swatch {
      flex: none;
      inline-size: 1.375rem;
      block-size: 0.875rem;
      display: grid;
      place-items: center;
    }
    .marks__swatch--held {
      border-radius: var(--radius-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-inline-start: var(--line-thick) solid var(--text-faint);
      background: var(--bg-light);
    }
    .marks__swatch--held::after { mask-image: none; opacity: 1; background-size: 5px 5px; }
    .marks__swatch--clash { color: var(--signal-clash); }
    .marks__word {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
  }
</style>
