<script lang="ts">
  /**
   * SystemMark: simbolo «Trayecto» de Zerø Tour (ADR-347).
   *
   * Mismo dibujo que `static/icon.svg` (el arco de salto de bolo a bolo que se
   * corta en el aire y el punto separado esperando en tierra), recortado sin
   * loseta para marcar a 12 px y 14 px lo que Zerø Tour propone (`Proposal` y
   * busqueda de alojamiento en `StayBlock`). Sin caja circular ni cuadrada y
   * sin letras (ADR-177, ADR-324, ADR-326).
   */
  interface Props {
    size?: number;
    class?: string;
  }
  let { size = 14, class: className = '' }: Props = $props();
</script>

<svg
  class="zmark {className}"
  width={size}
  height={size}
  viewBox="0 0 16 16"
  fill="none"
  stroke="currentColor"
  stroke-width="1.5"
  stroke-linecap="round"
  aria-hidden="true"
>
  <path d="M8 2v2.4M8 11.6V14M2 8h2.4M11.6 8H14M3.8 3.8l1.7 1.7M10.5 10.5l1.7 1.7M12.2 3.8l-1.7 1.7M5.5 10.5l-1.7 1.7" />
  <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
</svg>

<style>
  @layer components {
    .zmark {
      display: block;
      flex: none;
    }
  }
</style>
