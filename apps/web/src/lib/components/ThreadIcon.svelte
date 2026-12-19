<script lang="ts" module>
  /**
   * Los glifos del hilo y del campo de escribir de una conversación (ADR-184):
   * qué fue cada cosa, de un vistazo, siempre al lado de su palabra (ADR-177
   * § 3: la forma nunca va sola). Un trazo, el tamaño del texto que acompaña,
   * el color del texto. Un canal nuevo trae aquí su glifo.
   */
  export type ThreadIconName = 'mail' | 'call' | 'message' | 'meeting' | 'team' | 'private' | 'note' | 'mailout' | 'done' | 'details' | 'plus' | 'whatsapp' | 'sms' | 'telegram';
</script>

<script lang="ts">
  let { name }: { name: ThreadIconName } = $props();
</script>

{#if name === 'mail'}
  <svg class="ticon" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="1.5" y="3" width="13" height="10" rx="1.7" />
    <path d="m2 4.2 6 4.6 6-4.6" />
  </svg>
{:else if name === 'call'}
  <svg class="ticon" focusable="false" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M2 3Q4 1 5 3l.8 1.8-1 1.4a9 9 0 0 0 3 3l1.4-1 1.8.8q2 1 0 3C6.5 12 2 7.5 2 3Z" />
  </svg>
{:else if name === 'message'}
  <svg class="ticon" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 2.5h8A2.5 2.5 0 0 1 14.5 5v4A2.5 2.5 0 0 1 12 11.5H7l-3.5 2.4v-2.45a2.5 2.5 0 0 1-2-2.45V5A2.5 2.5 0 0 1 4 2.5Z" />
  </svg>
{:else if name === 'meeting'}
  <svg class="ticon" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M8 2.5h8a2 2 0 0 1 2 2V7a2 2 0 0 1-2 2h-2l-3.5 2.5V9H8a2 2 0 0 1-2-2V4.5a2 2 0 0 1 2-2Z" />
    <circle cx="6" cy="14" r="2.2" />
    <circle cx="18" cy="14" r="2.2" />
    <path d="M1.8 21a4.4 4.4 0 0 1 8.4 0m3.6 0a4.4 4.4 0 0 1 8.4 0" />
  </svg>
{:else if name === 'private'}
  <svg class="ticon" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" />
    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
  </svg>
{:else if name === 'note'}
  <svg class="ticon" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3.5" y="2" width="9.5" height="12" rx="1.5" />
    <path d="M2 5h2.75M2 8h2.75M2 11h2.75M7.5 5.25h2.75" />
  </svg>
{:else if name === 'mailout'}
  <svg class="ticon" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M2 6h3.5l6-3v10l-6-3H2zM5.5 6v4M3.5 10l1 3.5M14 6.4a4 4 0 0 1 0 3.2" />
  </svg>
{:else if name === 'done'}
  <svg class="ticon" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
  </svg>
{:else if name === 'whatsapp'}
  <svg class="ticon" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    <path d="M21.5 11.6a9.45 9.45 0 0 1-13.86 8.36L2.3 21.5l1.57-5.22A9.45 9.45 0 1 1 21.5 11.6Z" />
    <path transform="translate(12.32 11.32) scale(.91) translate(-12.51 -11.74)" stroke="none" fill="currentColor" d="M7.35 6.46Q7.95 5.84 8.67 5.84H9.4Q9.93 5.84 10.15 6.39L11.23 8.95Q11.4 9.4 11.07 9.8L10.05 11.01Q11.08 13.11 13.25 14.19L14.46 13.17Q14.86 12.84 15.31 13.01L17.87 14.09Q18.42 14.31 18.42 14.84V15.57Q18.42 16.29 17.8 16.89C17.0 17.69 15.9 17.84 14.56 17.42C11.1 16.33 7.91 13.16 6.82 9.7Q6.19 7.69 7.35 6.46Z" />
  </svg>
{:else if name === 'sms'}
  <svg class="ticon" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="6.5" y="2.5" width="11" height="19" rx="2.2" />
    <path d="M9.5 8h5M9.5 11.5h5M11 18h2" />
  </svg>
{:else if name === 'telegram'}
  <svg class="ticon" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M21 4 3 11l6 2.5L19 7l-8 8 .5 5 3-3.5L19 20z" />
  </svg>
{:else if name === 'plus'}
  <svg class="ticon" focusable="false" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7 2.5v9M2.5 7h9" />
  </svg>
{:else if name === 'details'}
  <svg class="ticon" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M15 4v16" />
  </svg>
{:else if name === 'team'}
  <svg class="ticon" focusable="false" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="4.65" cy="5.25" r="2" />
    <circle cx="11.35" cy="5.25" r="2" />
    <path d="M1.3 12.65a3.35 3.35 0 0 1 6.7 0 3.35 3.35 0 0 1 6.7 0" />
  </svg>
{/if}

<style>
  @layer components {
    .ticon {
      display: inline-block;
      flex: none;
      inline-size: var(--icon-size);
      block-size: var(--icon-size);
      /* In running text it sits a touch under the baseline, like a letter's
         descender; in a flex row it is centred on the line. A pixel nudge
         (`translateY(2px)`) did the first and broke the second: the icon
         hung under its label wherever the parent already centred it. */
      vertical-align: -0.15em;
      align-self: center;
    }
  }
</style>
