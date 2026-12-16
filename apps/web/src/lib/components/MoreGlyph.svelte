<script lang="ts">
  let { vertical = false }: { vertical?: boolean } = $props();
</script>

<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" stroke="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <g transform={vertical ? 'rotate(90 8 8)' : undefined}>
    <circle cx="3" cy="8" r="1.4" />
    <circle cx="8" cy="8" r="1.4" />
    <circle cx="13" cy="8" r="1.4" />
  </g>
</svg>
