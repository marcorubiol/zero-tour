<script lang="ts">
  /**
   * A PERSON PICKER that can add who is missing (ADR-107). Type a name: the
   * people it matches are offered, and a name that is nobody yet is offered
   * as «Añadir "nombre"», which creates the dossier with only that name
   * (email, phone and title wait for the person's file).
   *
   * The host decides what a pick MEANS (cast with a role, «voy» on a date):
   * the picker only hands it a person, new or not. `options` are the people
   * the host would offer; matching and creating go through `$lib/persons`,
   * so every picker agrees on when a typed name is already somebody.
   *
   * A combobox by the ARIA pattern, like PlaceField: ↑↓ move, ↵ picks while
   * the list is open, Esc closes it. The list is `styles/listbox.css`.
   */
  import { tick, untrack } from 'svelte';
  import { useQueryClient } from '@tanstack/svelte-query';
  import Field from '$lib/components/Field.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { t, type Locale } from '$lib/i18n';
  import { createPerson, matchPeople, type PersonOption } from '$lib/persons';

  interface Props {
    /** The people the host offers. */
    options: readonly PersonOption[];
    /** A roster opens with the people in view, inside the scrolling sheet. */
    inline?: boolean;
    /** The space a new person is created in. */
    workspaceId: string;
    label: string;
    placeholder?: string;
    locale: Locale;
    disabled?: boolean;
    /** Show the label above the field (the cast form); else it is only read aloud. */
    showLabel?: boolean;
    /** The text in the field; the host clears it after using a pick. */
    text?: string;
    /** Offer «Añadir "nombre"» for a name that is nobody yet (default). A
        host that only chooses among existing people (merging two files)
        turns it off. */
    canCreate?: boolean;
    /** The line under the field (what an empty field means). */
    helper?: string;
    /** A person was chosen or created. */
    onpick: (person: PersonOption) => void;
  }

  let {
    options,
    inline = false,
    workspaceId,
    label,
    placeholder = '',
    locale,
    disabled = false,
    showLabel = true,
    text = $bindable(''),
    canCreate = true,
    helper,
    onpick,
  }: Props = $props();

  const queryClient = useQueryClient();
  const uid = $props.id();
  const listId = `person-${uid}`;
  /** Enough to see who is there; typing narrows the rest. */
  const SHOWN = 8;

  let open = $state(false);
  let dismissed = $state(false);
  let cur = $state(0);
  let creating = $state(false);

  let found = $derived(matchPeople(options, text));
  let shown = $derived(inline ? found.matches : found.matches.slice(0, SHOWN));
  /** The rows of the list: the matches, then «Añadir» when it applies. */
  let rows = $derived<Array<PersonOption | null>>(found.canAdd && canCreate ? [...shown, null] : shown);

  const visible = $derived((inline ? !dismissed : open) && rows.length > 0);
  function openList() {
    dismissed = false;
    cur = 0;
    open = rows.length > 0;
  }

  // Options that arrive after the typing (a host that searches the server)
  // open the list for the field that is still being typed in.
  let inputEl: HTMLInputElement | undefined = $state();
  $effect(() => {
    void options;
    untrack(() => {
      if (inputEl && document.activeElement === inputEl && (inline || text.trim())) openList();
    });
  });

  async function choose(row: PersonOption | null) {
    if (creating || disabled) return;
    cur = 0;
    open = false;
    if (row) {
      text = row.full_name;
      onpick(row);
      return;
    }
    const name = text.trim();
    if (!name || creating) return;
    creating = true;
    try {
      const p = await createPerson(queryClient, workspaceId, name);
      text = p.full_name;
      onpick({ person_id: p.person_id, full_name: p.full_name });
    } catch (err) {
      addToast({
        tone: 'danger',
        title: t('people.not_added', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    } finally {
      creating = false;
    }
  }

  function keys(e: KeyboardEvent) {
    if (!visible) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        openList();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      cur = (cur + 1) % rows.length;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      cur = (cur - 1 + rows.length) % rows.length;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (rows[cur] !== undefined) void choose(rows[cur]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      open = false;
      dismissed = true;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      void tick().then(() => document.getElementById(listId + '-' + cur)?.scrollIntoView({ block: 'nearest' }));
    }
  }
</script>

<div class="picker" class:picker--inline={inline}>
  <Field id={`${listId}-in`} label={showLabel ? label : undefined} {helper}>
    <input
      id={`${listId}-in`}
      role="combobox"
      aria-label={showLabel ? undefined : label}
      aria-expanded={visible}
      aria-controls={visible ? listId : undefined}
      aria-autocomplete="list"
      aria-activedescendant={visible ? `${listId}-${cur}` : undefined}
      {placeholder}
      autocomplete="off"
      bind:this={inputEl}
      bind:value={text}
      oninput={() => void tick().then(openList)}
      onfocus={openList}
      onkeydown={keys}
      onblur={() => setTimeout(() => (open = false), 120)}
      disabled={disabled || creating}
    />
  </Field>
  {#if visible}
    <div class="listbox" role="listbox" id={listId} aria-label={label}>
      {#each rows as row, i (row?.person_id ?? '+')}
        <div
          class="listbox__opt"
          class:listbox__opt--cur={i === cur}
          class:picker__add={row === null}
          role="option"
          id={`${listId}-${i}`}
          aria-selected={i === cur}
          tabindex="-1"
          onmousedown={(e) => {
            e.preventDefault();
            void choose(row);
          }}
          onmouseenter={() => (cur = i)}
        >
          {#if row}
            <span>{row.full_name}</span>
            {#if row.roleLabel || row.onProject}
              <span class="picker__role">{row.roleLabel || t('ficha.on_project', locale)}</span>
            {/if}
          {:else}{t('people.add_named', locale, { name: text.trim() })}{/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  @layer components {
    .picker {
      position: relative;
      min-inline-size: 0;
    }
    .picker--inline .listbox {
      position: static;
      inline-size: 100%;
      min-inline-size: 0;
      max-block-size: min(16rem, 36dvh);
      margin-block-start: var(--space-xs);
      box-shadow: none;
      overscroll-behavior: contain;
    }
    .picker--inline .listbox__opt {
      flex: none;
      min-block-size: var(--touch-target);
      align-items: center;
      overflow-wrap: anywhere;
      font-size: var(--text-s);
    }
    .picker__role {
      color: var(--text-muted);
      font-size: var(--text-xs);
      text-align: end;
    }
    /* The verb, not a person: said in the voice of the other verbs. */
    .picker__add {
      color: var(--text-muted);
    }
  }
</style>
