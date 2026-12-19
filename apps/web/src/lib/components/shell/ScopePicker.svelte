<script lang="ts">
  /**
   * THE UNIFIED «QUÉ VES» PANEL (S10, ADR-281 + single-surface scope/filter):
   * One centered panel (desktop) / bottom sheet (mobile) for switching and
   * combining everything on screen — companies, shows, tour lines, personal
   * spaces, people, and saved views — with zero mode switch and zero Apply:
   *   - Click a name (company, show, tour, person, saved view, All) → switches
   *     immediately and closes in 1 click.
   *   - Click `+` / `✓` on a pad (or Shift/⌘+click) → adds or removes it live
   *     without closing; with 2+ active items, the live mix bar shows removable
   *     chips, «Save view» (`useScopes`) and «Done».
   *   - Type in the inline search box → filters companies, shows, tours and
   *     people together in place.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { MOBILE_QUERY } from '$lib/breakpoints';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { teamQueryOptions } from '$lib/nav-queries';
  import { lineKindSvg } from '$lib/utils/line-kind';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import Avatar from '$lib/components/Avatar.svelte';
  import { personPin, usePins } from '$lib/stores/pins.svelte';
  import { sameSet, useScopes } from '$lib/stores/scopes.svelte';
  import { scopePillLabel, type ScopeDoor } from '$lib/scope-door';
  import {
    filterPickerGroups,
    pickedRow,
    pickerGroups,
    pickerRows,
    pickerTrigger,
    pinIsLit,
    toggleScopePin,
    type PickerGroup,
  } from '$lib/scope-picker';
  import type { NavLine, NavProject, NavWorkspace } from '$lib/nav';
  import { appLocale, t } from '$lib/i18n';
  import { spaceName } from '$lib/utils/identity';
  import { managesSpaceIn } from '$lib/workspace-role';
  import { tryUseCreation } from '$lib/stores/creation.svelte';

  interface Props {
    door: ScopeDoor;
    workspaces: NavWorkspace[];
    projects: NavProject[];
    lines: NavLine[];
    /** Choosing or toggling a pin: the layout writes pins & URL. */
    onpick: (pins: string[]) => void;
    /** The phone's top bar: compact pill trigger. */
    compact?: boolean;
  }

  let { door, workspaces, projects, lines, onpick, compact = false }: Props = $props();

  const pins = usePins();
  const scopes = useScopes();
  const locale = appLocale();
  const creation = tryUseCreation();
  const phone = new MediaQuery(MOBILE_QUERY);

  let open = $state(false);
  let query = $state('');
  let peopleOpen = $state(false);
  let saving = $state(false);
  let saveName = $state('');

  let triggerEl: HTMLButtonElement | undefined = $state();
  let dialogEl: HTMLDialogElement | undefined = $state();
  let panelEl: HTMLDivElement | undefined = $state();
  let searchEl: HTMLInputElement | undefined = $state();
  let saveInputEl: HTMLInputElement | undefined = $state();

  let rows = $derived(pickerRows(workspaces, projects, lines));
  let picked = $derived(pickedRow(rows, pins.pins, workspaces, projects));
  let custom = $derived(picked ? '' : (scopePillLabel(pins.pins, door.tokenLabel) ?? ''));
  let head = $derived(pickerTrigger(pins.pins, workspaces, projects, lines, custom));
  let what = $derived(head.all ? t('scope.all', locale) : head.what || t('scope.personal', locale));
  let name = $derived(head.company ? `${head.company} · ${what}` : what);
  let spoken = $derived(head.company ? `${head.company}, ${what}` : what);
  let companyOnly = $derived(head.all && head.company && picked?.kind === 'space');
  let isAll = $derived(picked?.kind === 'all');

  let symbolByName = $derived(new Map(workspaces.map((w) => [spaceName(w.name), w.mark_url ?? null])));
  let symbolById = $derived(new Map(workspaces.map((w) => [w.id, w.mark_url ?? null])));
  let workspaceById = $derived(new Map(workspaces.map((w) => [w.id, w])));

  let groups = $derived(pickerGroups(workspaces, projects, lines));
  let filteredGroups = $derived(filterPickerGroups(groups, query, t('scope.personal', locale)));
  let colBucket = $derived(groups.length <= 1 ? 1 : groups.length === 2 ? 2 : groups.length === 3 ? 3 : 4);

  // People axis: reuses the warm `['planner-team', wsIds]` cache, fetched only when opened.
  const teamStore = ownedStore(() =>
    teamQueryOptions(
      workspaces.map((w) => w.id),
      { enabled: open },
    ),
  );
  const teamQuery = createQuery(teamStore);

  let people = $derived.by(() => {
    const seen = new Map<string, { id: string; name: string }>();
    for (const item of $teamQuery.data?.items ?? []) {
      if (!item.person_id || !item.full_name || seen.has(item.person_id)) continue;
      seen.set(item.person_id, { id: item.person_id, name: item.full_name });
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  });

  function normSearch(s: string): string {
    return s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  let trimmedQuery = $derived(query.trim());
  let filteredPeople = $derived.by(() => {
    const q = normSearch(trimmedQuery);
    if (!q) return people;
    return people.filter((p) => normSearch(p.name).includes(q));
  });

  let activePeopleCount = $derived(pins.personIds().length);
  let showPeopleRow = $derived(
    people.length > 0 && (peopleOpen || activePeopleCount > 0 || (trimmedQuery.length > 0 && filteredPeople.length > 0)),
  );

  let savedScopes = $derived(scopes?.saved ?? []);
  let alreadySaved = $derived(
    pins.pins.length > 0 && savedScopes.some((s) => sameSet(s.tokens, pins.pins)),
  );
  let showMixBar = $derived(pins.pins.length >= 2);
  let autoViewName = $derived(
    pins.pins
      .slice(0, 3)
      .map((tok) => door.tokenLabel(tok))
      .join(' + '),
  );

  function accentForPin(tok: string): string {
    if (tok.startsWith('p:')) {
      const id = tok.slice(2);
      const p = projects.find((x) => x.id === id);
      if (p) return p.mark?.accent ?? p.accent;
    }
    if (tok.startsWith('l:')) {
      const id = tok.slice(2);
      const l = lines.find((x) => x.id === id);
      const p = l && projects.find((x) => x.id === l.projectId);
      if (p) return p.mark?.accent ?? p.accent;
    }
    return door.tokenAccent(tok);
  }

  function groupTitle(g: PickerGroup): string {
    return g.label || t('scope.personal', locale);
  }

  // Native top-layer <dialog> for both desktop (centered panel) and mobile (bottom sheet).
  $effect(() => {
    const dlg = dialogEl;
    if (!dlg) return;
    if (open) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  });

  function openPanel() {
    if (open) return;
    query = '';
    saving = false;
    open = true;
    void tick().then(() => {
      if (phone.current) {
        panelEl?.focus({ preventScroll: true });
      } else {
        searchEl?.focus({ preventScroll: true });
      }
    });
  }

  function close(returnFocus = true) {
    if (!open) return;
    if (dialogEl?.open) dialogEl.close();
    open = false;
    saving = false;
    query = '';
    if (returnFocus) void tick().then(() => triggerEl?.focus());
  }

  function toggleOpen() {
    if (open) close(true);
    else openPanel();
  }

  function onDialogCancel(event: Event) {
    event.preventDefault();
    if (saving) {
      saving = false;
      return;
    }
    close(true);
  }

  function pickAll() {
    if (pins.pins.length > 0) onpick([]);
    close(true);
  }

  function pickSaved(tokens: string[]) {
    if (!sameSet(pins.pins, tokens)) onpick([...tokens]);
    close(true);
  }

  function pickSolo(token: string, event?: MouseEvent) {
    if (event && (event.shiftKey || event.metaKey || event.ctrlKey)) {
      toggleLive(token);
      return;
    }
    if (pins.pins.length !== 1 || pins.pins[0] !== token) {
      onpick([token]);
    }
    close(true);
  }

  function toggleLive(token: string) {
    const next = toggleScopePin(pins.pins, token, workspaces, projects, lines);
    onpick(next);
  }

  function isLit(token: string): boolean {
    return pinIsLit(pins.pins, token, workspaces, projects, lines);
  }

  function onSearchKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || !trimmedQuery) return;
    event.preventDefault();
    const firstShow = filteredGroups[0]?.shows[0];
    if (firstShow) {
      pickSolo(firstShow.pin);
      return;
    }
    const firstGroup = filteredGroups[0];
    if (firstGroup) {
      pickSolo(firstGroup.pin);
      return;
    }
    const firstPerson = filteredPeople[0];
    if (firstPerson) {
      pickSolo(personPin(firstPerson.id));
    }
  }

  function startSaveView() {
    saveName = autoViewName;
    saving = true;
    void tick().then(() => {
      saveInputEl?.focus();
      saveInputEl?.select();
    });
  }

  function commitSaveView(event: SubmitEvent) {
    event.preventDefault();
    const label = saveName.trim();
    if (!label || pins.pins.length === 0) return;
    scopes?.save(label, [...pins.pins]);
    saving = false;
  }
</script>

{#snippet layers()}
  <svg class="pick__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="m2 7 10-5 10 5-10 5z" fill="currentColor" fill-opacity=".12" />
    <path d="m2 12 10 5 10-5M2 17l10 5 10-5" />
  </svg>
{/snippet}

{#snippet checkIcon()}
  <svg class="pick__mini-svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="m4.5 10.5 3.5 3.5 7.5-8.5" />
  </svg>
{/snippet}

{#snippet plusIcon()}
  <svg class="pick__mini-svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
    <path d="M8 3.5v9M3.5 8h9" />
  </svg>
{/snippet}

<div class="pick__wrap menu-wrapper" class:pick__wrap--compact={compact}>
  <button
    type="button"
    bind:this={triggerEl}
    class={compact ? 'pick pick--compact hit' : 'pick hit'}
    aria-label={t('scope.picker_aria', locale, { scope: spoken })}
    aria-haspopup="dialog"
    aria-expanded={open}
    title={compact ? undefined : name}
    data-scoped={pins.pins.length > 0 ? '' : undefined}
    onclick={toggleOpen}
  >
    {#if head.marks.length}
      <IdentityMark
        variant="full"
        {...head.marks[0]}
        name={what}
        also={head.marks.slice(1)}
        space={head.company ? { name: head.company, mark: symbolByName.get(head.company) } : null}
        size="var(--scope-mark)"
        decorative
      />
    {:else}
      {#if head.company}
        <IdentityMark space={{ name: head.company, mark: symbolByName.get(head.company) }} size="var(--scope-mark)" decorative />
      {:else}
        {@render layers()}
      {/if}
      <span class="pick__what space-name">{companyOnly ? head.company : what}</span>
    {/if}
    <svg class="pick__caret" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m5 7.5 5 5 5-5" />
    </svg>
  </button>

  {#if open}
    <dialog
      bind:this={dialogEl}
      class="pick__dialog"
      aria-label={t('scope.group_what', locale)}
      oncancel={onDialogCancel}
    >
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="pick__veil" onclick={() => close(true)}></div>
      <div
        bind:this={panelEl}
        class="pick__panel"
        data-cols={colBucket}
        tabindex="-1"
        data-testid="scope-panel"
      >
        <div class="pick__grab" aria-hidden="true"><span class="pick__grip"></span></div>

        <header class="pick__head">
          <div class="pick__head-left">
            <span class="pick__head-title">{t('scope.group_what', locale)}</span>
            <span class="pick__head-now">{companyOnly ? head.company : what}</span>
          </div>
          {#if phone.current}
            <button type="button" class="pick__sheet-close hit" onclick={() => close(true)}>{t('scope.done', locale)}</button>
          {:else}
            <button
              type="button"
              class="pick__x hit"
              aria-label={t('scope.done', locale)}
              title={t('scope.done', locale)}
              onclick={() => close(true)}
            ><span aria-hidden="true">×</span></button>
          {/if}
        </header>

        <div class="pick__search">
          <svg class="pick__search-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" />
            <path d="m10.5 10.5 3 3" />
          </svg>
          <input
            bind:this={searchEl}
            bind:value={query}
            type="search"
            class="pick__search-input"
            placeholder={t('scope.filter_placeholder', locale)}
            aria-label={t('scope.filter_placeholder', locale)}
            autocomplete="off"
            onkeydown={onSearchKeydown}
          />
          {#if query}
            <button
              type="button"
              class="pick__search-clear hit"
              aria-label={t('scope.clear_search', locale)}
              onclick={() => {
                query = '';
                searchEl?.focus();
              }}
            >
              <span aria-hidden="true">×</span>
            </button>
          {/if}
        </div>

        <div class="pick__strip">
          <div class="pick__scenes">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={isAll}
              class="pick__pill pick__pill--all hit"
              class:pick__pill--on={isAll}
              onclick={pickAll}
            >
              {@render layers()}
              <span>{t('scope.all', locale)}</span>
            </button>

            {#each savedScopes as sc (sc.name + sc.tokens.join(','))}
              {@const scOn = sameSet(pins.pins, sc.tokens)}
              <span class="pick__saved-wrap" class:pick__saved-wrap--on={scOn}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={scOn}
                  class="pick__saved-main"
                  onclick={() => pickSaved(sc.tokens)}
                >{sc.name}</button>
                <button
                  type="button"
                  class="pick__saved-x"
                  aria-label={t('scope.remove_saved', locale, { name: sc.name })}
                  title={t('scope.remove_saved', locale, { name: sc.name })}
                  onclick={() => scopes?.remove(sc.tokens)}
                ><span aria-hidden="true">×</span></button>
              </span>
            {/each}
          </div>

          {#if people.length > 0}
            <button
              type="button"
              class="pick__pill pick__pill--people hit"
              class:pick__pill--people-on={showPeopleRow}
              aria-expanded={showPeopleRow}
              onclick={() => (peopleOpen = !peopleOpen)}
            >
              <svg class="pick__mini-svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
                <circle cx="8" cy="5.2" r="2.6" />
                <path d="M3 13.5c.8-2.3 2.5-3.5 5-3.5s4.2 1.2 5 3.5" />
              </svg>
              <span>{t('scope.people', locale)}{activePeopleCount > 0 ? ` · ${activePeopleCount}` : ''}</span>
            </button>
          {/if}
        </div>

        {#if showPeopleRow && filteredPeople.length > 0}
          <div class="pick__people" role="group" aria-label={t('scope.people', locale)}>
            {#each filteredPeople as person (person.id)}
              {@const ptok = personPin(person.id)}
              {@const pLit = pins.has(ptok)}
              <span class="pick__person" class:pick__person--on={pLit}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={pins.pins.length === 1 && pLit}
                  class="pick__person-main"
                  onclick={(e) => pickSolo(ptok, e)}
                >
                  <Avatar name={person.name} size="2xs" home decorative />
                  <span class="pick__person-name">{person.name}</span>
                </button>
                <button
                  type="button"
                  class="pick__person-plus"
                  aria-pressed={pLit}
                  aria-label={t(pLit ? 'scope.remove_from_view' : 'scope.add_to_view', locale, { name: person.name })}
                  title={t(pLit ? 'scope.remove_from_view' : 'scope.add_to_view', locale, { name: person.name })}
                  onclick={() => toggleLive(ptok)}
                >
                  {#if pLit}{@render checkIcon()}{:else}{@render plusIcon()}{/if}
                </button>
              </span>
            {/each}
          </div>
        {/if}

        <div class="pick__scroll">
          {#if filteredGroups.length === 0 && filteredPeople.length === 0}
            <p class="pick__empty">{t('scope.no_matches', locale, { query: trimmedQuery })}</p>
          {:else if filteredGroups.length > 0}
            <div class="pick__grid" data-cols={colBucket} role="group" aria-label={t('scope.group_what', locale)}>
              {#each filteredGroups as g (g.key)}
                {@const rowSpace = workspaceById.get(g.spaceId) ?? null}
                {@const canEditSpace = Boolean(rowSpace && creation && managesSpaceIn(rowSpace))}
                {@const groupName = groupTitle(g)}
                {@const directSpace = pins.has(g.pin)}
                {@const groupLit = directSpace || g.shows.some((s) => isLit(s.pin) || s.lines.some((l) => isLit(l.pin)))}
                {@const symbol = symbolById.get(g.spaceId) ?? null}
                <section class="pick__co" class:pick__co--on={groupLit}>
                  <header class="pick__co-head">
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={pins.pins.length === 1 && directSpace}
                      class="pick__co-btn"
                      onclick={(e) => pickSolo(g.pin, e)}
                    >
                      <IdentityMark space={{ name: groupName, mark: symbol }} size="var(--scope-mark)" decorative />
                      <span class="pick__co-name" class:space-name={!g.isOwnPersonal}>{groupName}</span>
                    </button>
                    <span class="pick__co-acts">
                      {#if canEditSpace && rowSpace && creation}
                        <button
                          type="button"
                          class="pick__co-act hit"
                          aria-label={`${t('workspace.edit_title', locale)}: ${groupName}`}
                          title={t('workspace.edit_title', locale)}
                          data-testid="scope-space-edit"
                          onclick={() => {
                            close(false);
                            creation.openEditWorkspace(rowSpace.id);
                          }}
                        >
                          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M11.3 2.4a1.6 1.6 0 0 1 2.3 2.3L5.4 12.9l-3 .7.7-3 8.2-8.2Z" />
                          </svg>
                        </button>
                      {/if}
                      {#if rowSpace && !g.isOwnPersonal}
                        <a
                          class="pick__co-act hit"
                          href="/app/{rowSpace.slug}"
                          aria-label={t('project.open_company', locale, { name: groupName })}
                          title={t('project.open_company', locale, { name: groupName })}
                          onclick={() => close(false)}
                        >
                          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M4.5 11.5 11.5 4.5M6 4.5h5.5V10" />
                          </svg>
                        </a>
                      {/if}
                    </span>
                  </header>

                  {#if g.shows.length > 0}
                    <div class="pick__pads" class:pick__pads--wide={colBucket === 1 && g.shows.length > 1}>
                      {#each g.shows as show (show.key)}
                        {@const showLit = isLit(show.pin)}
                        <div class="pick__show-stack">
                          <div class="pick__pad" class:pick__pad--on={showLit} style:--pick-accent={show.mark.accent}>
                            <button
                              type="button"
                              role="menuitemradio"
                              aria-checked={pins.pins.length === 1 && pins.has(show.pin)}
                              class="pick__pad-main"
                              onclick={(e) => pickSolo(show.pin, e)}
                            >
                              <span class="pick__pad-mark">
                                <IdentityMark variant="full" {...show.mark} size="var(--pick-icon)" decorative />
                                <span class="visually-hidden">{show.label}</span>
                              </span>
                            </button>
                            <button
                              type="button"
                              class="pick__plus"
                              aria-pressed={showLit}
                              aria-label={t(showLit ? 'scope.remove_from_view' : 'scope.add_to_view', locale, { name: show.label })}
                              title={t(showLit ? 'scope.remove_from_view' : 'scope.add_to_view', locale, { name: show.label })}
                              onclick={() => toggleLive(show.pin)}
                            >
                              {#if showLit}{@render checkIcon()}{:else}{@render plusIcon()}{/if}
                            </button>
                          </div>

                          {#each show.lines as line (line.key)}
                            {@const lineLit = isLit(line.pin)}
                            <div class="pick__line" class:pick__line--on={lineLit} style:--pick-accent={show.mark.accent}>
                              <button
                                type="button"
                                role="menuitemradio"
                                aria-checked={pins.pins.length === 1 && pins.has(line.pin)}
                                class="pick__line-main"
                                onclick={(e) => pickSolo(line.pin, e)}
                              >
                                <span class="pick__route">{@render lineKindSvg('tour')()}</span>
                                <span class="pick__line-name">{line.label}</span>
                              </button>
                              <button
                                type="button"
                                class="pick__plus pick__plus--line"
                                aria-pressed={lineLit}
                                aria-label={t(lineLit ? 'scope.remove_from_view' : 'scope.add_to_view', locale, { name: line.label })}
                                title={t(lineLit ? 'scope.remove_from_view' : 'scope.add_to_view', locale, { name: line.label })}
                                onclick={() => toggleLive(line.pin)}
                              >
                                {#if lineLit}{@render checkIcon()}{:else}{@render plusIcon()}{/if}
                              </button>
                            </div>
                          {/each}
                        </div>
                      {/each}
                    </div>
                  {:else}
                    <div class="pick__pads">
                      <div class="pick__pad" class:pick__pad--on={directSpace}>
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={pins.pins.length === 1 && directSpace}
                          class="pick__pad-main"
                          onclick={(e) => pickSolo(g.pin, e)}
                        >
                          <span class="pick__pad-plain">{groupName}</span>
                        </button>
                        <button
                          type="button"
                          class="pick__plus"
                          aria-pressed={directSpace}
                          aria-label={t(directSpace ? 'scope.remove_from_view' : 'scope.add_to_view', locale, { name: groupName })}
                          title={t(directSpace ? 'scope.remove_from_view' : 'scope.add_to_view', locale, { name: groupName })}
                          onclick={() => toggleLive(g.pin)}
                        >
                          {#if directSpace}{@render checkIcon()}{:else}{@render plusIcon()}{/if}
                        </button>
                      </div>
                    </div>
                  {/if}
                </section>
              {/each}
            </div>
          {/if}
        </div>

        {#if showMixBar}
          <div class="pick__mix" data-testid="scope-mix-bar">
            <div class="pick__mix-chips">
              {#each pins.pins as tok (tok)}
                {@const lbl = door.tokenLabel(tok)}
                <button
                  type="button"
                  class="pick__chip"
                  aria-label={t('scope.remove_from_view', locale, { name: lbl })}
                  onclick={() => toggleLive(tok)}
                >
                  <span class="pick__chip-dot" style:--pick-accent={accentForPin(tok)} aria-hidden="true"></span>
                  <span class="pick__chip-txt">{lbl}</span>
                  <span class="pick__chip-x" aria-hidden="true">×</span>
                </button>
              {/each}
            </div>

            <div class="pick__mix-acts">
              {#if saving}
                <form class="pick__save-form" onsubmit={commitSaveView}>
                  <input
                    bind:this={saveInputEl}
                    bind:value={saveName}
                    type="text"
                    class="pick__save-input"
                    placeholder={t('scope.save_name_placeholder', locale)}
                    aria-label={t('scope.save_name_placeholder', locale)}
                  />
                  <button type="submit" class="pick__done-btn">{t('ui.save', locale)}</button>
                </form>
              {:else}
                {#if !alreadySaved && scopes}
                  <button type="button" class="pick__ghost-btn" onclick={startSaveView}>{t('scope.save_view', locale)}</button>
                {/if}
                {#if !phone.current}
                  <button type="button" class="pick__done-btn" onclick={() => close(true)}>{t('scope.done', locale)}</button>
                {/if}
              {/if}
            </div>
          </div>
        {:else if !phone.current}
          <p class="pick__hint">{t('scope.hint_single', locale)}</p>
        {/if}
      </div>
    </dialog>
  {/if}
</div>

<style>
  @layer components-overrides {
    .pick__wrap {
      position: relative;
      display: flex;
      min-inline-size: 0;
      inline-size: 100%;
    }
    .pick__wrap--compact {
      inline-size: auto;
    }

    :global(.pick) {
      --mark-name-ink: currentColor;
      --mark-name-max: var(--scope-title-max);
      --mark-name-gap: var(--space-s);
      display: inline-flex;
      align-items: center;
      gap: var(--space-s);
      max-inline-size: 100%;
      min-inline-size: 0;
      inline-size: 100%;
      min-block-size: max(var(--touch-target), var(--space-xl));
      padding-inline: var(--space-m) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      box-shadow: var(--box-shadow-1);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-s);
      font-weight: 600;
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition);
    }
    /* The space's mark is a box on this raised button: in dark the root's
       `--bg-box` (a step over the canvas) is darker than the button's paper. */
    :global(:root[data-mode='dark'] .pick) {
      --bg-box: color-mix(in oklch, var(--bg-ultra-light), var(--text-color) 6%);
    }
    :global(.pick.pick--compact) {
      inline-size: auto;
      min-block-size: var(--control-size-s);
      padding-inline: var(--space-xs);
      gap: var(--space-2xs);
    }
    @media (max-width: 47.999rem) {
      :global(.pick.pick--compact) {
        --mark-name-max: min(44vw, 11rem);
        min-block-size: var(--shell-field-size, var(--control-size-s));
        max-inline-size: min(56vw, 14rem);
        padding-inline: var(--space-s) var(--space-xs);
        gap: var(--space-2xs);
        border-color: var(--border-color-dark);
        border-radius: var(--radius-circle);
        box-shadow: none;
      }
    }
    :global(.pick--compact) .pick__icon {
      display: none;
    }
    :global(.pick[aria-expanded='true']) {
      border-color: var(--border-color-dark);
    }
    :global(.pick:focus-visible) {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .pick__what {
      text-align: start;
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .pick__icon {
      flex: none;
      inline-size: 1.25em;
      block-size: 1.25em;
    }
    .pick__caret {
      flex: none;
      inline-size: 1.25em;
      block-size: 1.25em;
      margin-inline-start: auto;
      color: var(--text-muted);
      transition: transform var(--transition);
    }
    :global(.pick[aria-expanded='true'] > .pick__caret) {
      transform: rotate(180deg);
    }

    /* ── Top-layer <dialog>: mobile bottom sheet → desktop centered panel ── */
    .pick__dialog {
      position: fixed;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      max-inline-size: none;
      max-block-size: none;
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      color: inherit;
      overflow: clip;
    }
    .pick__dialog[open] {
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
    }
    .pick__dialog::backdrop {
      background: transparent;
    }
    .pick__veil {
      position: absolute;
      inset: 0;
      background: var(--peek-backdrop);
    }

    .pick__panel {
      --pick-icon: 1.35rem;
      --pick-accent: var(--border-color-dark);
      --mark-name-gap: var(--space-xs);
      --mark-name-ink: currentColor;
      --mark-name-max: 100%;
      position: relative;
      z-index: 1;
      inline-size: 100%;
      max-block-size: min(86svh, 46rem);
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      padding: var(--space-xs) var(--space-m) max(var(--space-m), env(safe-area-inset-bottom));
      background: var(--dialog-paper);
      color: var(--text-color);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--sheet-radius) var(--sheet-radius) 0 0;
      box-shadow: var(--box-shadow-4);
      outline: none;
    }

    .pick__grab {
      display: grid;
      place-items: center;
      padding-block: var(--space-2xs);
    }
    .pick__grip {
      inline-size: var(--sheet-grip-inline);
      block-size: var(--space-2xs);
      border-radius: var(--radius-circle);
      background: var(--border-color-dark);
    }

    @media (min-width: 48rem) {
      .pick__dialog[open] {
        display: grid;
        place-items: center;
        place-content: center;
        padding: var(--space-l);
      }
      .pick__veil {
        backdrop-filter: blur(var(--space-2xs));
      }
      .pick__grab {
        display: none;
      }
      .pick__panel {
        inline-size: min(62rem, calc(100vw - 3rem));
        max-block-size: min(84dvh, 46rem);
        padding: var(--space-l);
        gap: var(--space-m);
        border: var(--border-size) solid var(--dialog-edge);
        border-radius: var(--radius-xl);
        box-shadow: var(--box-shadow-4);
      }
      .pick__panel[data-cols='1'],
      .pick__panel[data-cols='2'] {
        inline-size: min(42rem, calc(100vw - 3rem));
      }
      .pick__panel[data-cols='3'] {
        inline-size: min(50rem, calc(100vw - 3rem));
      }
    }

    /* ── Panel header ── */
    .pick__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .pick__head-left {
      display: flex;
      align-items: baseline;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .pick__head-title {
      font-size: var(--text-l);
      font-weight: 600;
      letter-spacing: var(--heading-letter-spacing);
      color: var(--heading-color);
      white-space: nowrap;
    }
    .pick__head-now {
      font-size: var(--text-s);
      color: var(--text-muted);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .pick__x {
      display: inline-grid;
      place-items: center;
      inline-size: var(--control-size-s);
      block-size: var(--control-size-s);
      padding: 0;
      border: 0;
      border-radius: var(--radius-circle);
      background: var(--bg-box);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-l);
      line-height: 1;
      cursor: pointer;
      flex: none;
    }
    .pick__sheet-close {
      min-block-size: var(--control-size-s);
      padding-inline: var(--space-m);
      border: 0;
      border-radius: var(--radius-circle);
      background: var(--bg-box);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-s);
      font-weight: 600;
      cursor: pointer;
      flex: none;
    }

    /* ── Inline search ── */
    .pick__search {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      min-block-size: var(--control-size-m);
      padding-inline: var(--space-s);
      border-radius: var(--radius-m);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-light);
      color: var(--text-muted);
      transition: border-color var(--transition);
    }
    .pick__search:focus-within {
      border-color: var(--border-color-dark);
      color: var(--heading-color);
    }
    .pick__search-icon {
      flex: none;
      inline-size: 1em;
      block-size: 1em;
    }
    .pick__search-input {
      flex: 1 1 auto;
      min-inline-size: 0;
      border: 0;
      background: transparent;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      outline: none;
    }
    .pick__search-input::placeholder {
      color: var(--text-faint);
    }
    @media (max-width: 47.999rem) {
      .pick__search {
        min-block-size: var(--touch-target);
      }
      .pick__search-input {
        font-size: var(--text-m);
      }
    }
    .pick__search-clear {
      flex: none;
      display: inline-grid;
      place-items: center;
      inline-size: var(--control-size-xs);
      block-size: var(--control-size-xs);
      border: 0;
      border-radius: var(--radius-circle);
      background: var(--bg-box);
      color: var(--text-muted);
      font: inherit;
      cursor: pointer;
    }

    /* ── Scenes & People strip ── */
    .pick__strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs);
      flex-wrap: wrap;
    }
    .pick__scenes {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      flex-wrap: wrap;
      min-inline-size: 0;
    }
    .pick__pill {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      min-block-size: var(--control-size-s);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background var(--transition), border-color var(--transition), color var(--transition);
    }
    .pick__pill--on {
      border-color: var(--heading-color);
      background: var(--heading-color);
      color: var(--bg-ultra-light);
      font-weight: 600;
    }
    .pick__pill--people-on {
      border-color: var(--border-color-dark);
      background: var(--bg-box);
      color: var(--heading-color);
      font-weight: 600;
    }

    .pick__saved-wrap {
      display: inline-flex;
      align-items: stretch;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      overflow: hidden;
    }
    .pick__saved-wrap--on {
      border-color: var(--heading-color);
      background: var(--heading-color);
      color: var(--bg-ultra-light);
    }
    .pick__saved-main {
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      min-block-size: var(--control-size-s);
      padding-inline: var(--space-s) var(--space-xs);
      cursor: pointer;
    }
    .pick__saved-wrap--on .pick__saved-main {
      font-weight: 600;
    }
    .pick__saved-x {
      border: 0;
      border-inline-start: var(--line-hairline) solid var(--border-color-light);
      background: transparent;
      color: inherit;
      opacity: 0.65;
      padding-inline: var(--space-xs);
      font: inherit;
      font-size: var(--text-xs);
      cursor: pointer;
    }

    /* ── People drawer ── */
    .pick__people {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
      padding: var(--space-xs);
      border-radius: var(--radius-l);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-light);
      max-block-size: 9rem;
      overflow-y: auto;
    }
    .pick__person {
      display: inline-flex;
      align-items: stretch;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      overflow: hidden;
    }
    .pick__person--on {
      border-color: var(--heading-color);
      background: var(--bg-box);
    }
    .pick__person-main {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      border: 0;
      background: transparent;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-xs) 0 var(--space-2xs);
      cursor: pointer;
    }
    .pick__person--on .pick__person-main {
      color: var(--heading-color);
      font-weight: 600;
    }
    .pick__person-name {
      white-space: nowrap;
    }
    .pick__person-plus {
      display: inline-grid;
      place-items: center;
      min-inline-size: var(--control-size-s);
      border: 0;
      border-inline-start: var(--line-hairline) solid var(--border-color-light);
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
    }
    .pick__person--on .pick__person-plus {
      color: var(--heading-color);
    }

    /* ── Companies & Shows grid ── */
    .pick__scroll {
      flex: 1 1 auto;
      min-block-size: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .pick__empty {
      margin: 0;
      padding: var(--space-l) var(--space-s);
      text-align: center;
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .pick__grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--space-s);
      align-items: stretch;
    }
    .pick__grid[data-cols='1'] {
      grid-template-columns: minmax(0, 1fr);
    }
    .pick__grid[data-cols='2'] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .pick__grid[data-cols='4'] {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
    @media (max-width: 63.999rem) {
      .pick__grid[data-cols='4'],
      .pick__grid[data-cols='3'] {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 47.999rem) {
      .pick__grid,
      .pick__grid[data-cols='2'],
      .pick__grid[data-cols='3'],
      .pick__grid[data-cols='4'] {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-xs);
      }
    }

    .pick__co {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding: var(--space-s);
      border-radius: var(--radius-l);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-light);
      min-inline-size: 0;
      transition: border-color var(--transition);
    }
    .pick__co--on {
      border-color: var(--border-color-dark);
    }
    .pick__co-head {
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .pick__co-btn {
      flex: 1 1 auto;
      min-inline-size: 0;
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      padding: var(--space-2xs);
      border: 0;
      border-radius: var(--radius-m);
      background: transparent;
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-s);
      font-weight: 600;
      letter-spacing: var(--heading-letter-spacing);
      text-align: start;
      cursor: pointer;
    }
    .pick__co-name {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .pick__co-acts {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      flex: none;
    }
    .pick__co-act {
      display: inline-grid;
      place-items: center;
      inline-size: var(--control-size-xs);
      block-size: var(--control-size-xs);
      padding: 0;
      border: 0;
      border-radius: var(--radius-m);
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
      transition: opacity var(--transition), background var(--transition), color var(--transition);
    }
    .pick__co-act svg {
      inline-size: 0.9rem;
      block-size: 0.9rem;
    }
    @media (hover: hover) {
      .pick__co-acts {
        position: absolute;
        inset-inline-end: 0;
        inset-block: 0;
        padding-inline-start: var(--space-xs);
        border-radius: var(--radius-m);
        background: var(--bg-light);
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--transition);
      }
      .pick__co:is(:hover, :has(:focus-visible)) .pick__co-acts {
        opacity: 1;
        pointer-events: auto;
      }
    }

    /* ── Split pads: main = 1-click switch & close; right '+' = live toggle ── */
    .pick__pads {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    @media (min-width: 48rem) {
      .pick__pads--wide {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-xs);
        align-items: start;
      }
    }
    .pick__show-stack {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .pick__pad {
      display: flex;
      align-items: stretch;
      border-radius: var(--radius-m);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-ultra-light);
      overflow: hidden;
      transition: border-color var(--transition), background var(--transition);
    }
    .pick__pad--on {
      border-color: color-mix(in oklch, var(--pick-accent) 55%, var(--border-color-dark));
      background: color-mix(in oklch, var(--pick-accent) 10%, var(--bg-ultra-light));
    }
    .pick__pad-main {
      flex: 1 1 auto;
      min-inline-size: 0;
      min-block-size: var(--control-size-s);
      display: flex;
      align-items: center;
      padding: var(--space-2xs) var(--space-xs);
      border: 0;
      background: transparent;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      font-weight: 500;
      text-align: start;
      cursor: pointer;
    }
    .pick__pad--on .pick__pad-main {
      color: var(--heading-color);
      font-weight: 600;
    }
    .pick__pad-mark {
      display: flex;
      align-items: center;
      min-inline-size: 0;
      max-inline-size: 100%;
    }
    .pick__pad-mark :global(.mark) {
      max-inline-size: 100%;
    }
    .pick__pad-plain {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .pick__plus {
      flex: none;
      display: inline-grid;
      place-items: center;
      inline-size: var(--control-size-s);
      border: 0;
      border-inline-start: var(--line-hairline) solid transparent;
      background: transparent;
      color: var(--text-faint);
      opacity: 0.45;
      cursor: pointer;
      transition: opacity var(--transition), background var(--transition), color var(--transition), border-color var(--transition);
    }
    .pick__pad--on .pick__plus,
    .pick__line--on .pick__plus {
      opacity: 1;
      border-inline-start-color: var(--border-color-light);
      color: var(--heading-color);
    }
    .pick__mini-svg {
      inline-size: 0.9rem;
      block-size: 0.9rem;
      flex: none;
    }

    /* ── Tour sub-line under a show ── */
    .pick__line {
      display: flex;
      align-items: stretch;
      border-radius: var(--radius-m);
      border: var(--line-hairline) dashed var(--border-color-light);
      background: transparent;
      overflow: hidden;
      transition: border-color var(--transition), background var(--transition);
    }
    .pick__line--on {
      border-style: solid;
      border-color: color-mix(in oklch, var(--pick-accent) 55%, var(--border-color-dark));
      background: color-mix(in oklch, var(--pick-accent) 10%, var(--bg-ultra-light));
    }
    .pick__line-main {
      flex: 1 1 auto;
      min-inline-size: 0;
      min-block-size: var(--control-size-xs);
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      padding: var(--space-2xs) var(--space-xs);
      border: 0;
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      text-align: start;
      cursor: pointer;
    }
    .pick__line--on .pick__line-main {
      color: var(--heading-color);
      font-weight: 600;
    }
    .pick__route {
      display: grid;
      flex: none;
      color: var(--text-muted);
    }
    .pick__route :global(svg) {
      inline-size: 0.95rem;
      block-size: 0.95rem;
    }
    .pick__line-name {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .pick__plus--line {
      inline-size: var(--control-size-xs);
    }

    /* ── Live Mix bar (progressive disclosure: 2+ pins) ── */
    .pick__mix {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      flex-wrap: wrap;
      padding: var(--space-xs) var(--space-s);
      border-radius: var(--radius-l);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-light);
    }
    .pick__mix-chips {
      display: flex;
      align-items: center;
      gap: var(--space-2xs);
      flex-wrap: wrap;
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    .pick__chip {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      min-block-size: var(--control-size-xs);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
    }
    .pick__chip-dot {
      inline-size: 0.45rem;
      block-size: 0.45rem;
      border-radius: var(--radius-circle);
      background: var(--pick-accent);
      flex: none;
    }
    .pick__chip-txt {
      max-inline-size: 10rem;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .pick__chip-x {
      color: var(--text-muted);
    }
    .pick__mix-acts {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      flex: none;
    }
    .pick__save-form {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .pick__save-input {
      inline-size: 11rem;
      min-block-size: var(--control-size-s);
      padding-inline: var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-xs);
    }
    .pick__ghost-btn {
      min-block-size: var(--control-size-s);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
    }
    .pick__done-btn {
      min-block-size: var(--control-size-s);
      padding-inline: var(--space-s);
      border: 0;
      border-radius: var(--radius-m);
      background: var(--heading-color);
      color: var(--bg-ultra-light);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 600;
      cursor: pointer;
    }

    .pick__hint {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-faint);
    }

    /* ── Focus & Hover (guarded inside hover: hover) ── */
    .pick__x:focus-visible,
    .pick__sheet-close:focus-visible,
    .pick__pill:focus-visible,
    .pick__saved-main:focus-visible,
    .pick__saved-x:focus-visible,
    .pick__person-main:focus-visible,
    .pick__person-plus:focus-visible,
    .pick__co-btn:focus-visible,
    .pick__co-act:focus-visible,
    .pick__pad-main:focus-visible,
    .pick__plus:focus-visible,
    .pick__line-main:focus-visible,
    .pick__chip:focus-visible,
    .pick__ghost-btn:focus-visible,
    .pick__done-btn:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }

    @media (hover: hover) {
      :global(.pick:hover),
      .pick__x:hover,
      .pick__pill:not(.pick__pill--on):hover,
      .pick__co-btn:hover,
      .pick__co-act:hover,
      .pick__pad-main:hover,
      .pick__line-main:hover,
      .pick__person-main:hover,
      .pick__person-plus:hover,
      .pick__chip:hover,
      .pick__ghost-btn:hover {
        background: var(--bg-box-hover);
      }
      .pick__pad:hover .pick__plus,
      .pick__line:hover .pick__plus {
        opacity: 0.9;
        border-inline-start-color: var(--border-color-light);
        color: var(--text-color);
      }
      .pick__plus:hover {
        opacity: 1;
        background: var(--bg-box-hover);
        color: var(--heading-color);
      }
      .pick__co-act:hover {
        color: var(--heading-color);
      }
    }

    /* ── Touch targets on coarse pointers (44 px minimum) ── */
    @media (pointer: coarse) {
      .pick__pill,
      .pick__saved-main,
      .pick__person-main,
      .pick__person-plus,
      .pick__co-btn,
      .pick__pad-main,
      .pick__line-main,
      .pick__chip,
      .pick__ghost-btn,
      .pick__done-btn {
        min-block-size: var(--touch-target);
      }
      .pick__plus {
        inline-size: var(--touch-target);
        opacity: 0.8;
        border-inline-start-color: var(--border-color-light);
      }
      .pick__save-input {
        min-block-size: var(--touch-target);
        font-size: var(--text-m);
      }
    }
  }
</style>
