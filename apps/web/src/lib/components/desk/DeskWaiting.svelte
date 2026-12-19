<script lang="ts">
  /**
   * «TE ESPERA», Hoy's third block (ADR-202 § 7, ADR-203 § 3, § 5, § 9). On
   * the ground of the page, no box: one pill per kind with its figure, which
   * always stays, and under them the rows of most weight (`rankWaiting`):
   * three on a normal day, five on a day with nothing, none on a gig day
   * nor in calm (`$lib/hoy` waitingRowCount; the page says how many).
   *
   * THE DOOR IS THE PILL (§ 8): calls and replies open «Te toca» in
   * Conversaciones, a payment Cuentas, a decision the Planner. Tasks have no
   * list of their own, so theirs opens the whole list here, by days (the
   * Desk feed as it was minus the agenda, that is the Planner's).
   *
   * One list at a time, never both: a task drawn twice is two checkboxes
   * with one name. The red is the block's, once (ADR-139 § 6): «3
   * vencidas» in the head; a row says «vencido» in its own ink. The «+» of
   * Hoy lives in this head (ADR-203 § 1), where what it makes appears.
   *
   * THE CUE (186; Marco, 29-11: hard to read at a glance, why a row is here
   * and what it wants). Every row opens with what it asks of you, one word
   * on the titles' left edge («Responder», «Reclamar», «Decidir», «Tarea»),
   * so the list reads down as a list of acts; a late row says «vencido»
   * there, carries an ink rule, and the late ones stand apart from the rest.
   * The faint verb that closed the row said the cue again: gone, the row is
   * still the door.
   */
  import type { Snippet } from 'svelte';
  import { lensOn } from '$lib/lenses.svelte';
  import Button from '$lib/components/Button.svelte';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import SystemMark from '$lib/components/SystemMark.svelte';
  import { localeDayMonth } from '$lib/datetime';
  import { relativeContactDate } from '$lib/conversation';
  import { tick } from 'svelte';
  import { t, type Locale } from '$lib/i18n';
  import { laterSummary } from '$lib/desk-feed';
  import type { DeskBucket, DeskConcern, DeskItem, DeskRun, Waiting } from '$lib/desk-feed';
  import { waitingDrawsPills, waitingKind, waitingPills, type WaitingKind } from '$lib/hoy';
  import Menu from '$lib/components/Menu.svelte';
  import { SET_ASIDE_SPANS, plusDays } from '$lib/set-aside';
  import { urgentClaim } from '$lib/signal.svelte';
  import type { ChatContext, ChatLine } from '$lib/chat-row';

  interface Props {
    /** Everything that waits, ranked (`rankWaiting` without a cut). */
    waiting: Waiting;
    /** How many of its rows to draw under the pills (`waitingRowCount`). */
    rows: number;
    /** The viewer's day (YYYY-MM-DD). */
    today: string;
    /** The head's act: Hoy's «+» (ADR-203 § 1). */
    add?: Snippet;
    /** What the «+» opens, under the head. */
    composer?: Snippet;
    feed: DeskBucket[];
    loading: boolean;
    /** The replies we owe (`/api/conversations/overview`) are on the way: the
        rest is drawn, and their place is kept (30-11, ADR-315). */
    repliesPending?: boolean;
    errored: boolean;
    /** «Reintentar»: read again what failed (the one voice of a failure). */
    onretry: () => void;
    /** False when another amber holds the screen (Hoy's «Sal ya», the late band): «vencido» goes to ink. */
    amber?: boolean;
    locale: Locale;
    contextPath: (i: DeskItem) => string;
    /** A conversation row opens its conversation, where the call is resolved. */
    conversationHref: (i: DeskItem) => string | null;
    money: (n: number, cur: string | null) => string;
    /** An AI proposal still waiting for «Añadir» or «Descartar». */
    isGhost: (i: DeskItem) => boolean;
    ontoggle: (taskId: string, done: boolean) => void;
    onremove: (taskId: string) => void;
    onaccept: (taskId: string) => void;
    /** The row being released (its id), while the write is in flight. */
    deciding?: string | null;
    /** «Liberar» on a «liberar» row (ADR-165 § 1, ADR-167 § 1). */
    ondecide?: (item: DeskItem) => void;
    /**
     * A conversation row's chat line (mesa, punto 6; `chatLine`): with whom in
     * words and the last thing said. Null draws the plain subject.
     */
    chat?: (item: DeskItem) => ChatLine | null;
    /** Set aside by the viewer («Ahora no», ADR-232), soonest back first. */
    aside?: { item: DeskItem; until: string }[];
    /** What has waited more than a month (ADR-232), oldest first. */
    old?: DeskItem[];
    /** «Ahora no» until a day, or back now with null. Without it, no «ahora no». */
    onaside?: (item: DeskItem, until: string | null) => void;
    /** «Te han convocado» (ADR-235): «Voy» or «No puedo», right on the row. */
    conflictingCalls?: ReadonlySet<string>;
    onanswer?: (item: DeskItem, state: 'going' | 'not_going') => void;
    /** ADR-241 Fase 4: «Aplicar» or «Descartar» a remote calendar edit on a date. */
    oncalendarproposal?: (proposalId: string, action: 'apply' | 'dismiss') => void;
  }

  let {
    waiting,
    rows: rowsIn,
    today,
    add,
    composer,
    feed: fullFeed,
    loading,
    repliesPending = false,
    errored,
    onretry,
    locale,
    contextPath,
    conversationHref,
    money,
    isGhost,
    ontoggle,
    onremove,
    onaccept,
    deciding = null,
    ondecide,
    chat,
    aside = [],
    old = [],
    onaside,
    conflictingCalls = new Set<string>(),
    onanswer,
    oncalendarproposal,
    amber = true,
  }: Props = $props();

  /* No fold outside calm (Marco, 20-11, ADR-238): hiding it is calm's job. */
  let rows = $derived(rowsIn);

  // ADR-349: split before counting pills or cutting the visible rows. The
  // full timeline can also contain suggestions outside the ranked week.
  const proposal = (item: DeskItem) => isGhost(item) || item.verbKey === 'calendar_proposal';
  let operational = $derived(waiting.rows.filter((item) => !proposal(item)));
  let proposals = $derived.by(() => {
    const byId = new Map<string, DeskItem>();
    for (const item of waiting.rows) if (proposal(item)) byId.set(item.id, item);
    for (const bucket of fullFeed) {
      for (const run of bucket.runs) {
        for (const item of run.items) if (proposal(item)) byId.set(item.id, item);
      }
    }
    return [...byId.values()];
  });
  let feed = $derived(
    proposals.length === 0 ? fullFeed : fullFeed.map((bucket) => ({
      ...bucket,
      runs: bucket.runs.map((run) => ({
        ...run,
        items: run.items.filter((item) => !proposal(item)),
      })).filter((run) => run.items.length > 0),
    })).filter((bucket) => bucket.runs.length > 0),
  );
  let later = $derived(laterSummary(feed));
  let proposalsOpen = $state(false);
  let asideOpen = $state(false);
  let oldOpen = $state(false);
  const asideSpanWord = (n: number) => t(`desk.aside_span_${n}`, locale);
  /** «vuelve el 23 nov», «vuelve mañana». */
  const backWord = (iso: string) =>
    iso === plusDays(today, 1)
      ? t('desk.aside_back_tomorrow', locale)
      : t('desk.aside_back', locale, { day: localeDayMonth(iso, locale) });

  /**
   * The chat row's context in Hoy: the verb is already the turn's word
   * («responder», mesa, punto 6), so the turn joins only when it says what
   * the verb does not («esperando su respuesta»); then where it belongs.
   */
  function chatContext(item: DeskItem, line: ChatLine): ChatContext[] {
    const out: ChatContext[] = [];
    if (line.turn?.reason === 'theirs') out.push({ text: line.turn.text });
    const path = contextPath(item);
    if (path) out.push({ text: path });
    return out;
  }

  let all = $state(false);
  let activeKind = $state<WaitingKind | null>(null);
  let headEl = $state<HTMLElement | null>(null);
  /** Swapping the lists removes the button that was pressed: the focus goes to
      the band's heading instead of falling to <body> (móvil #9). */
  async function showAll(on: boolean) {
    activeKind = null;
    all = on;
    await tick();
    headEl?.focus();
  }
  function toggleKind(kind: WaitingKind) {
    all = false;
    activeKind = effectiveKind === kind ? null : kind;
  }
  let laterOpen = $state(false);
  let feedCount = $derived(feed.reduce((n, b) => n + b.runs.reduce((m, r) => m + r.items.length, 0), 0));
  let shown = $derived(operational.slice(0, rows));
  /* The replies' place while they come: the rows still free, never a jump down. */
  let ghosts = $derived(repliesPending ? Math.max(0, (operational.length === 0 ? Math.min(rows, 3) : rows) - shown.length) : 0);

  // A lens the space does not use (ADR-132) is no destination.
  let LENS_HREF = $derived<Record<DeskConcern, string | null>>({
    task: null,
    conversation: lensOn('conversations') ? '/app/conversations' : null,
    decision: lensOn('planner') ? '/app/planner' : null,
    money: lensOn('books') ? '/app/books' : null,
  });
  /* Each pill filters «Te espera» in place; when active, kinds that own a lens
     offer a quiet link at the foot of the filtered list. */
  let PILL_HREF = $derived<Record<WaitingKind, string | null>>({
    calls: lensOn('conversations') ? '/app/conversations?turno=nuestro' : null,
    replies: lensOn('conversations') ? '/app/conversations?turno=nuestro' : null,
    tasks: null,
    money: LENS_HREF.money,
    decisions: LENS_HREF.decision,
  });
  let PILL_LENS_LABEL = $derived<Record<WaitingKind, string | null>>({
    calls: t('lens.conversations', locale),
    replies: t('lens.conversations', locale),
    tasks: null,
    money: t('lens.money', locale),
    decisions: t('lens.planner', locale),
  });
  let pills = $derived(waitingPills(operational));
  let effectiveKind = $derived<WaitingKind | null>(
    activeKind && pills.some((p) => p.kind === activeKind) ? activeKind : null,
  );
  /* ONE AMBER PER SCREEN (S1, ADR-284): an overdue thing claims it; if it
     keeps it, only the first overdue word is amber, the rest say it in ink. */
  let filteredRows = $derived(
    effectiveKind ? operational.filter((i) => waitingKind(i) === effectiveKind) : shown,
  );
  /* Only what is drawn claims it: a hidden overdue row cannot hold it. */
  let firstOverId = $derived(filteredRows.find((i) => isLate(i))?.id ?? null);
  const urgent = urgentClaim(() => (amber && firstOverId ? -1 : null));
  const pillWord = (kind: WaitingKind, n: number) => t(`desk.pill_${kind}_${n === 1 ? 'one' : 'many'}`, locale);
  const runHref = (run: DeskRun) => run.items[0]?.href ?? LENS_HREF[run.concern];
  const concernLabel = (c: DeskConcern) => t(`desk.concern_${c}`, locale);
  const laterText = (l: NonNullable<typeof later>) =>
    t(l.count === 1 ? 'desk.later_one' : 'desk.later_many', locale, { n: l.count, day: day(l.until) });

  /** «2 nov», never «02 nov»; today is «hoy». */
  const day = (iso: string) => (iso === today ? t('desk.next_today', locale) : localeDayMonth(iso, locale));

  /** «para el 22 oct», «para hoy»: a date in this column is a deadline unless it says otherwise. */
  const forDay = (iso: string) =>
    iso === today ? t('desk.when_for_today', locale) : t('desk.when_for', locale, { day: localeDayMonth(iso, locale) });

  /** When, in words, and which when (chat 19-10): an answer says when they
      wrote («escribió hace 6 días»), everything else when it is yours
      («para el 22 oct», «vence 25 oct», «vencido»). */
  function whenOf(i: DeskItem): string {
    if (i.concern === 'task') {
      if (i.dueLabel === 'overdue') return t('desk.due_overdue', locale);
      if (i.dueLabel === 'due' && i.dueDay) return `${t('desk.due_due', locale)} ${day(i.dueDay)}`;
      return i.dueDay ? forDay(i.dueDay) : '';
    }
    if (i.repliedAt) return relativeContactDate(i.repliedAt, locale);
    // A proposal (revive) is Zerø Tour's suggestion, not a deadline: no date.
    if (i.isProposal) return '';
    if (!i.day) return '';
    if (i.overdue) return t('desk.due_overdue', locale);
    return forDay(i.day);
  }
  /** What the row asks of you, in one word (186): a task is a task; the rest say their verb. */
  function cueOf(i: DeskItem): string {
    if (i.concern === 'task') return t('desk.concern_task', locale);
    if (i.verbKey) return t(`desk.verb_${i.verbKey}`, locale);
    return t(`desk.concern_${i.concern}`, locale);
  }
  /** Late, as `whenOf` says «vencido»: then the cue says it, and the meta does not repeat it. */
  const isLate = (i: DeskItem) =>
    i.concern === 'task' ? i.dueLabel === 'overdue' : !i.repliedAt && !i.isProposal && Boolean(i.day) && i.overdue;
  const subjectHref = (i: DeskItem) => i.href ?? (i.concern === 'conversation' ? conversationHref(i) : null);

  /* The row is a sentence (Marco, 23-11-2026): who and what, around the name,
     which stays the link. Only the calls with words of their own; a task, a
     proposal or a calendar row is already its own sentence. */
  const SAYS = new Set(['reply', 'wait', 'followup', 'chase', 'check', 'revive', 'remind', 'decide', 'release', 'answer']);
  function sayOf(i: DeskItem): { before: string; after: string } {
    if (i.isProposal || !i.verbKey || !SAYS.has(i.verbKey)) return { before: '', after: '' };
    const amount = i.amount != null ? money(i.amount, i.currency) : '';
    const [before, after = ''] = t(`desk.say_${i.verbKey}`, locale, { name: '\u0000', amount }).split('\u0000');
    return { before: before.trim(), after: after.trim() };
  }

  /* What repeats is one row (Marco, 23-11-2026): several calls to say whether
     you go are «You're on the list for 3 shows», answered all at once or one
     by one. */
  let oneByOne = $state(false);
  let answering = $state(false);
  let calls = $derived(operational.filter((i) => i.convocation));
  type Entry = { key: string; item: DeskItem | null };
  function grouped(list: readonly DeskItem[]): Entry[] {
    if (calls.length < 2 || !onanswer) return list.map((item) => ({ key: item.id, item }));
    const out: Entry[] = [];
    let placed = false;
    for (const item of list) {
      if (!item.convocation) out.push({ key: item.id, item });
      else if (!placed) {
        if (oneByOne) out.push(...calls.map(call => ({ key: call.id, item: call })));
        else out.push({ key: 'calls', item: null });
        placed = true;
      }
    }
    return out;
  }
  /* The late ones first (`rankWaiting`'s tier 0), then a breath before the rest. */
  let entries = $derived(grouped(filteredRows));
  const lateEntry = (e: Entry | undefined) => Boolean(e?.item && isLate(e.item));
  let conflict = $derived(calls.some(c => c.convocation && conflictingCalls.has(c.convocation)));
  async function goingToAll() {
    if (conflict || answering) return;
    answering = true;
    try {
      await Promise.all(calls.map(c => onanswer?.(c, 'going')));
    } finally {
      answering = false;
    }
  }
</script>

{#snippet row(item: DeskItem, split: boolean = false)}
  {@const late = isLate(item)}
  {@const when = late && !isGhost(item) ? '' : whenOf(item)}
  {#if isGhost(item)}
    <li class="row row--ai row--has-acts">
      <div class="row__body">
        <span class="row__cue"><SystemMark size={12} />{t('desk.concern_task', locale)}</span>
        <div class="row__head">
          <span class="row__title">{item.subject}</span>
        </div>
        <div class="row__meta">
          <span>{t('desk.proposed', locale)}</span>
          {#if item.reason}<span class="row__meta-sep" aria-hidden="true">·</span><span>{item.reason}</span>{/if}
          {#if when}<span class="row__meta-sep" aria-hidden="true">·</span><span class="row__meta-when">{when}</span>{/if}
        </div>
      </div>
      <div class="row__tail">
        <span class="row__acts">
          <button type="button" class="row__act row__act--main btn--secondary btn--xs" onclick={() => item.taskId && onaccept(item.taskId)}
            >{t('desk.proposal_add', locale)}</button
          ><button type="button" class="row__act row__act--quiet btn--secondary btn--xs" onclick={() => item.taskId && onremove(item.taskId)}
            >{t('desk.proposal_dismiss', locale)}</button
          >
        </span>
      </div>
    </li>
  {:else}
    {@const href = subjectHref(item)}
    {@const say = sayOf(item)}
    {@const line = item.concern === 'conversation' ? (chat?.(item) ?? null) : null}
    {@const hasInlineActs = Boolean(
      (item.convocation && onanswer) ||
        (item.option && ondecide) ||
        (item.calendarProposal && oncalendarproposal),
    )}
    {@const ctxParts = line
      ? chatContext(item, line).map((c) => c.text)
      : [contextPath(item), item.amount != null && !say.before && !say.after ? money(item.amount, item.currency) : null].filter((x): x is string => Boolean(x))}
    <li
      class="row row--{item.concern}"
      class:row--door={Boolean(href)}
      class:row--over={late}
      class:row--split={split}
      class:row--proposal={item.isProposal || proposal(item)}
      class:row--chat={line !== null}
      class:row--has-acts={hasInlineActs}
      data-peek-from
    >
      <div class="row__body" data-testid={line ? 'desk-chat' : undefined}>
        <span class="row__cue"
          >{#if item.isProposal}<SystemMark size={12} />{/if}{cueOf(item)}{#if late}<span class="row__meta-sep" aria-hidden="true">{' · '}</span><span
              class="row__late"
              class:row__when--over={amber && item.id === firstOverId && urgent.holds}>{t('desk.due_overdue', locale)}</span
            >{/if}</span
        >
        <div class="row__head">
          {#if say.before}<span class="row__say">{say.before}</span>{/if}
          {#if href}
            <a class="row__title" {href}>{item.subject}</a>
          {:else}
            <span class="row__title">{item.subject}</span>
          {/if}
          {#if say.after}<span class="row__say">{say.after}</span>{/if}
          {#if line && line.words.length > 0}
            <span class="row__qual">{line.words.join(' · ')}</span>
          {/if}
        </div>

        {#if line && (line.lead || line.last)}
          <p class="row__excerpt">
            {#if line.lead}<span class="row__lead">{line.lead}{line.last ? ':' : ''}</span>{#if line.last}{' '}{/if}{/if}{line.last ?? ''}
          </p>
        {/if}

        {#if ctxParts.length > 0 || when}
          <!-- Under the sentence, the why: where it belongs and what it is
               about, in the body's face (no mono verb line, no dot). -->
          <div class="row__meta">
            {#each ctxParts as part, i (i)}<span>{part}{#if i < ctxParts.length - 1 || when}<span class="row__meta-sep" aria-hidden="true">{'\u00a0·'}</span>{/if}</span>{/each}{#if when}<span class="row__meta-when">{when}</span>{/if}
          </div>
        {/if}
      </div>

      <div class="row__tail">
        <span class="row__acts">
          {#if onaside}
            <!-- «Ahora no» (ADR-232): the row leaves for a few days, only for
                 whoever sets it aside; nothing is deleted. -->
            <span class="row__aside-slot">
              <Menu
                align="end"
                label={t('desk.aside_aria', locale, { subject: item.subject })}
                triggerClass="row__aside hit"
                items={SET_ASIDE_SPANS.map((n) => ({ label: asideSpanWord(n), onclick: () => onaside(item, plusDays(today, n)) }))}
              >
                {#snippet trigger()}{t('desk.aside', locale)}{/snippet}
              </Menu>
            </span>
          {/if}
          {#if item.convocation && onanswer}
            <!-- Convoked (ADR-235): the answer is two words, here. -->
            <button
              type="button"
              class="row__act row__act--main btn--secondary btn--xs"
              data-testid="desk-voy"
              onclick={() => onanswer(item, 'going')}>{t('desk.voy', locale)}</button
            ><button
              type="button"
              class="row__act row__act--quiet btn--secondary btn--xs"
              onclick={() => onanswer(item, 'not_going')}>{t('desk.no_puedo', locale)}</button
            >
          {:else if item.calendarProposal && oncalendarproposal}
            <!-- ADR-241 Fase 4: remote calendar edit on a date → Aplicar · Descartar. -->
            <button
              type="button"
              class="row__act row__act--main btn--secondary btn--xs"
              data-testid="desk-cal-apply"
              onclick={() => oncalendarproposal(item.calendarProposal!, 'apply')}>{t('calendar.proposal_apply', locale)}</button
            ><button
              type="button"
              class="row__act row__act--quiet btn--secondary btn--xs"
              data-testid="desk-cal-dismiss"
              onclick={() => oncalendarproposal(item.calendarProposal!, 'dismiss')}>{t('calendar.proposal_dismiss', locale)}</button
            >
          {:else if item.concern === 'task'}
            <!-- A task ends with its word, «done», like any row ends with its
                 verb (no checkbox on the left). -->
            <button
              type="button"
              class="row__act row__act--main btn--secondary btn--xs"
              data-testid="desk-task-done"
              aria-label={t('desk.task_done_aria', locale, { subject: item.subject })}
              onclick={() => item.taskId && ontoggle(item.taskId, true)}>{t('desk.task_done', locale)}</button
            ><button
              type="button"
              class="row__remove hit"
              aria-label={t('desk.remove_aria', locale, { subject: item.subject })}
              onclick={() => item.taskId && onremove(item.taskId)}>×</button
            >
          {:else if item.option && ondecide}
            <!-- A release is answered here (ADR-165 § 1): only «Liberar», the
                 row's own verb (ADR-167 § 1); «Deshacer» comes in the notice. -->
            <button
              type="button"
              class="row__act row__act--main btn--secondary btn--xs"
              aria-label={t('desk.decision_release_aria', locale, { name: item.subject })}
              disabled={deciding !== null}
              onclick={() => ondecide(item)}>{t('desk.decision_release', locale)}</button
            >
          {/if}
        </span>
      </div>
    </li>
  {/if}
{/snippet}

{#snippet headWords()}
  {#if !loading && !errored && pills.length > 0 && waitingDrawsPills(operational.length, rows)}
    <!-- One word per kind and its figure, calm included; a word filters «Te
         espera» in place without leaving Hoy. Only kinds that are there: no
         word at zero. With three things or fewer all drawn as rows, only the
         rows (ADR-229). -->
    <span class="kinds" role="group" aria-label={t('desk.band_waiting', locale)} data-testid="desk-pills">
      {#each pills as p, i (p.kind)}
        {#if i > 0}<span class="kinds__sep" aria-hidden="true">·</span>{/if}
        <button
          type="button"
          class="kind"
          class:kind--off={effectiveKind !== null && effectiveKind !== p.kind}
          data-kind={p.kind}
          aria-pressed={effectiveKind === p.kind}
          onclick={() => toggleKind(p.kind)}><b>{p.n}</b> {pillWord(p.kind, p.n)}</button
        >
      {/each}
      {#if repliesPending}<span class="kinds__sep" aria-hidden="true">·</span><span class="ghost-line kind--ghost" aria-hidden="true">&nbsp;</span>{/if}
      {#if effectiveKind}
        <span class="kinds__sep" aria-hidden="true">·</span>
        <button type="button" class="kind" onclick={() => (activeKind = null)}>{t('desk.kinds_all', locale)}</button>
      {/if}
    </span>
  {:else if !loading && !errored && operational.length === 0 && proposals.length === 0 && !all && !repliesPending}
    <span class="kinds__none" data-testid="desk-waiting-none">{t('desk.all_quiet', locale)}</span>
  {/if}
{/snippet}

{#snippet callsRow()}
  <li class="calls" data-testid="desk-calls">
    <strong>{t('desk.calls_many', locale, { n: calls.length })}</strong>
    <ul role="list">
      {#each calls as c (c.id)}
        <li class:clashing={c.convocation && conflictingCalls.has(c.convocation)}>
          {#if c.projectName && c.projectName !== '—'}<b>{c.projectName}</b> · {/if}{c.subject}
        </li>
      {/each}
    </ul>
    {#if conflict}<p role="status">{t('desk.calls_conflict', locale)}</p>{/if}
    <div class="calls__actions">
      {#if !conflict}
        <button type="button" class="btn--primary btn--s" data-testid="desk-voy-all" disabled={answering} onclick={goingToAll}>
          {t('desk.calls_going_all', locale, { n: calls.length })}
        </button>
      {/if}
      <button type="button" class="btn--quiet btn--s" disabled={answering} onclick={() => (oneByOne = true)}>
        {t('desk.calls_one_by_one', locale)}
      </button>
    </div>
  </li>
{/snippet}

{#snippet runs(bucket: DeskBucket)}
  {#each bucket.runs as run (run.concern + run.items[0].id)}
    <div class="run run--{run.concern}">
      {#if runHref(run)}
        <a class="run__label" href={runHref(run)}>{concernLabel(run.concern)}</a>
      {:else}
        <span class="run__label">{concernLabel(run.concern)}</span>
      {/if}
      <ul class="list run__rows">
        {#each run.items as item (item.id)}{@render row(item)}{/each}
      </ul>
    </div>
  {/each}
{/snippet}

{#snippet ghostRows(n: number)}
  {#each { length: n } as _, i (i)}<li class="row row--wait" aria-hidden="true" data-ghost>
      <div class="row__body">
        <span class="ghost-line" style:inline-size="{60 - i * 8}%">&nbsp;</span>
        <span class="ghost-line" style:inline-size="30%">&nbsp;</span>
      </div>
    </li>{/each}
{/snippet}

<section class="dband waits" aria-labelledby="desk-waits-h" aria-busy={loading} data-replies={repliesPending ? 'pending' : undefined}>
  <!-- The region is named by the words alone, not by the count beside them. -->
  <!-- The pass's voice (Marco, 23-11-2026): the title alone, no figure and no
       red note (each row says its own «due» in amber); the filter is words on
       the title's line, and an empty block says so there, once. -->
  <BlockHead title={t('desk.band_waiting', locale)} titleId="desk-waits-h" focusable bind:el={headEl}>
    {#if add}{@render add()}{/if}
  </BlockHead>
  <div class="waits__sub">{@render headWords()}</div>
  {#if composer}{@render composer()}{/if}

  {#if loading}
    <ul class="list" aria-hidden="true">
      {#each [0, 1, 2] as i (i)}<li class="row row--wait">
          <div class="row__body">
            <span class="ghost-line" style:inline-size="{60 - i * 8}%">&nbsp;</span>
            <span class="ghost-line" style:inline-size="30%">&nbsp;</span>
          </div>
        </li>{/each}
    </ul>
  {:else if errored}
    <p class="load-fail" role="alert"><span>{t('desk.error', locale)}</span><Button size="xs" variant="secondary" onclick={onretry}>{t('ui.retry', locale)}</Button></p>
  {:else if all}
    <div class="timeline">
      {#each feed as bucket (bucket.sortKey)}
        {#if bucket.labelKey === 'later'}
          {#if later}
            <section class="bucket">
              <button type="button" class="bucket__head later" aria-expanded={laterOpen} onclick={() => (laterOpen = !laterOpen)}>
                <span class="bucket__label">{t('desk.bucket_later', locale)}</span>
                <span class="bucket__date">{laterText(later)}</span>
                <span class="bucket__count" aria-hidden="true">{laterOpen ? '↑' : '↓'}</span>
              </button>
              {#if laterOpen}{@render runs(bucket)}{/if}
            </section>
          {/if}
        {:else}
          <section class="bucket" class:bucket--today={bucket.sortKey === 0}>
            <header class="bucket__head" class:bucket__head--overdue={bucket.overdue && urgent.holds}>
              <span class="bucket__label"
                >{bucket.labelKey === 'weekday' ? bucket.weekday : t(`desk.bucket_${bucket.labelKey}`, locale)}</span
              >
              {#if bucket.dateLabel}<span class="bucket__date">{bucket.dateLabel}</span>{/if}
              <span class="bucket__count">{bucket.runs.reduce((n, r) => n + r.items.length, 0)}</span>
            </header>
            {@render runs(bucket)}
          </section>
        {/if}
      {/each}
    </div>
    <button type="button" class="more" onclick={() => showAll(false)}>{t('desk.see_less', locale)}</button>
  {:else if operational.length === 0}
    {#if ghosts > 0}<ul class="list">{@render ghostRows(ghosts)}</ul>{/if}
    <!-- Nothing this week: the head says so on its line, once; no prize. -->
    {#if rows > 0 && feedCount > 0}
      <button type="button" class="more" onclick={() => showAll(true)}>{t('desk.see_all', locale)} →</button>
    {/if}
  {:else if effectiveKind || rows > 0}
    <ul class="list" data-testid="desk-waiting-rows">
      {#each entries as e, i (e.key)}{#if e.item}{@render row(e.item, i > 0 && lateEntry(entries[i - 1]) && !lateEntry(e))}{:else}{@render callsRow()}{/if}{/each}
      {#if !effectiveKind}{@render ghostRows(ghosts)}{/if}
    </ul>
    {#if effectiveKind}
      {@const lensHref = PILL_HREF[effectiveKind]}
      {@const lensLabel = PILL_LENS_LABEL[effectiveKind]}
      <div class="waits__foot">
        <button type="button" class="more" onclick={() => (activeKind = null)}>{t('desk.see_less', locale)}</button>
        {#if lensHref && lensLabel}
          <a class="more waits__lens" href={lensHref} data-testid="desk-pill-lens">{lensLabel} →</a>
        {:else if feedCount > filteredRows.length}
          <button type="button" class="more" onclick={() => showAll(true)}>{t('desk.see_all', locale)} →</button>
        {/if}
      </div>
    {:else if feedCount > shown.length}
      <button type="button" class="more" onclick={() => showAll(true)}>{t('desk.see_all', locale)} →</button>
    {/if}
  {/if}

  {#if !loading && !errored && proposals.length > 0}
    <div class="folds">
      <button type="button" class="fold fold--proposals" aria-expanded={proposalsOpen} onclick={() => (proposalsOpen = !proposalsOpen)}>
        {t('desk.proposals', locale)} · {proposals.length} <span aria-hidden="true">{proposalsOpen ? '↑' : '↓'}</span>
      </button>
      {#if proposalsOpen}
        <ul class="list list--proposals">
          {#each proposals as item (item.id)}{@render row(item)}{/each}
        </ul>
      {/if}
    </div>
  {/if}
  {#if !loading && !errored && rows > 0 && (aside.length > 0 || old.length > 0)}
    <!-- The two folds at the foot (ADR-232): what you set aside, and what has
         waited more than a month. Folded; neither counts in the head. -->
    <div class="folds">
      {#if aside.length > 0}
        <button type="button" class="fold" aria-expanded={asideOpen} data-testid="desk-aside" onclick={() => (asideOpen = !asideOpen)}
          >{t('desk.aside_fold', locale)} · {aside.length} <span aria-hidden="true">{asideOpen ? '↑' : '↓'}</span></button
        >
        {#if asideOpen}
          <ul class="list list--aside">
            {#each aside as a (a.item.id)}
              <li class="row row--away row--has-acts">
                <div class="row__body">
                  <div class="row__head">
                    <span class="row__title">{a.item.subject}</span>
                  </div>
                  <div class="row__meta">
                    <span>{a.item.concern === 'task' ? t('desk.concern_task', locale) : t(`desk.verb_${a.item.verbKey}`, locale)}</span>
                    <span class="row__meta-sep" aria-hidden="true">·</span>
                    <span>{backWord(a.until)}</span>
                  </div>
                </div>
                <div class="row__tail">
                  <span class="row__acts">
                    {#if onaside}<button
                        type="button"
                        class="row__act btn--secondary btn--xs"
                        aria-label={t('desk.aside_bring_aria', locale, { subject: a.item.subject })}
                        onclick={() => onaside(a.item, null)}>{t('desk.aside_bring', locale)}</button
                      >{/if}
                  </span>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      {/if}
      {#if old.length > 0}
        <button type="button" class="fold" aria-expanded={oldOpen} data-testid="desk-old" onclick={() => (oldOpen = !oldOpen)}
          >{t(oldOpen ? 'desk.old_hide' : 'desk.old_show', locale, { n: old.length })}</button
        >
        {#if oldOpen}
          <ul class="list list--old">
            {#each old as item (item.id)}{@render row(item)}{/each}
          </ul>
        {/if}
      {/if}
    </div>
  {/if}
</section>

<style>
  @layer components {
  /* Unified editorial waiting rows: one left axis for every title (conversation,
     convocation, task, invoice), zero stranded middle date column, and tactile
     hover feedback while staying on the page ground (Height 3, design-system). */
  .waits {
    container: waits / inline-size;
  }
  .waits__sub {
    margin-block-start: var(--space-2xs);
  }
  .waits__sub:empty {
    display: none;
  }
  /* Clean hairline-divided sidebar list on white canvas (no mismatched grey/blue boxes). */
  .list {
    display: flex;
    flex-direction: column;
    gap: 0;
    list-style: none;
    margin: var(--space-s) 0 0;
    padding: 0;
  }
  .row {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'body tail';
    column-gap: var(--space-s);
    row-gap: var(--space-xs);
    align-items: start;
    padding-block: var(--space-m);
    padding-inline: var(--space-xs);
    margin-inline: calc(-1 * var(--space-xs));
    border-radius: 0;
    border-block-end: var(--line-hairline) solid var(--border-color-light);
    background: transparent;
    transition: background var(--transition);
  }
  .row:first-child {
    padding-block-start: var(--space-xs);
  }
  .row:last-child {
    border-block-end: 0;
  }
  .row--door {
    cursor: pointer;
  }
  .row--has-acts {
    align-items: center;
  }
  @container waits (max-width: 26rem) {
    .row--has-acts {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'body' 'tail';
      align-items: start;
    }
    .row--has-acts .row__tail {
      justify-self: start;
      margin-block-start: var(--space-2xs);
    }
  }
  @media (hover: hover) and (pointer: fine) {
    .row:not(.row--wait):hover {
      background: var(--bg-hover);
      border-radius: var(--radius-m);
    }
    .row--door:active:not(:has(.row__tail :active)) {
      background: color-mix(in oklch, var(--bg), var(--text-color) 6%);
    }
  }
  .row:not(.row--wait):focus-within {
    background: var(--bg-hover);
    border-radius: var(--radius-m);
  }
  .row--wait {
    display: block;
  }
  /* Late rows already carry amber overdue typography; no harsh inset box border. */
  .row--split {
    margin-block-start: var(--space-2xs);
  }
  /* Center body: unified title + optional 1-line excerpt + quiet metadata line. */
  .row__body {
    grid-area: body;
    display: flex;
    flex-direction: column;
    gap: var(--space-2xs);
    min-inline-size: 0;
  }
  /* The cue: what the row asks, first, in the body's face (no mono). */
  .row__cue {
    font-size: var(--text-xs);
    font-weight: 500;
    line-height: 1.2;
    color: var(--text-muted);
  }
  .row__cue::first-letter {
    text-transform: uppercase;
  }
  .row__late {
    color: var(--text-color);
  }
  .row__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--space-xs);
    min-inline-size: 0;
  }
  .row__title {
    font-size: var(--text-s);
    font-weight: 500;
    line-height: 1.35;
    color: var(--heading-color);
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  a.row__title::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 0;
    border-radius: inherit;
  }
  a.row__title:focus-visible {
    text-decoration: none;
    outline: none;
  }
  @media (hover: hover) {
    a.row__title:hover {
      text-decoration: none;
    }
  }
  a.row__title:focus-visible::after {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: var(--focus-offset);
  }
  /* Zerø Tour proposals: calm white row with subtle suggest-ink cue and sparkle mark. */
  .row--proposal,
  .row--ai {
    background: transparent;
    border-inline-start: var(--line-thin) solid var(--suggest-edge);
    border-start-start-radius: 0;
    border-end-start-radius: 0;
    padding-inline-start: var(--space-s);
  }
  .row--proposal .row__cue,
  .row--ai .row__cue {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2xs);
    color: var(--suggest-ink);
  }
  .row--away .row__title {
    color: var(--text-muted);
    font-weight: 400;
  }
  .row__qual {
    font-size: var(--text-xs);
    color: var(--text-faint);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row__excerpt {
    margin: 0;
    font-size: var(--text-s);
    line-height: 1.35;
    color: var(--text-muted);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 1;
    line-clamp: 1;
    overflow: hidden;
  }
  .row__lead {
    color: var(--text-color);
  }
  .row__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--space-xs);
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
  .row__meta-sep {
    opacity: 0.6;
  }
  .row__meta-when {
    color: var(--text-muted);
  }

  /* Right tail: flush-right date OR flush-right inline action buttons, never
     stranded in the middle of the row. On non-action rows, «not now» sits to
     the left of the date so the date lands flush against the right edge. */
  .row__tail {
    position: relative;
    z-index: 2;
    grid-area: tail;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-s);
    justify-self: end;
    min-block-size: 1.35em;
  }
  /* Lift the row whose «Ahora no» menu is open above every subsequent row's
     tail so tapping a menu item never lands on the next row's remove button. */
  .row:has(.menu),
  .row__tail:has(.menu) {
    z-index: var(--z-dropdown);
  }
  /* The head no longer says «3 vencidas» (Marco, 23-11-2026): each row says
     its own, and only the word that is due goes orange, never the row. */
  .row__when--over {
    color: var(--signal-urgent-strong);
    font-weight: 500;
  }
  .row__say {
    font-size: var(--text-s);
    line-height: 1.35;
    color: var(--text-color);
  }
  .row__acts {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-xs);
  }
  .row__acts:not(:has(*)) {
    display: none;
  }
  .row__aside-slot {
    display: inline-flex;
    align-items: center;
  }
  .calls {
    display: grid;
    gap: var(--space-s);
    padding: var(--space-m);
    border-radius: var(--radius-l);
    background: var(--bg-light);
    color: var(--heading-color);
    overflow-wrap: anywhere;
  }
  .calls ul {
    display: grid;
    gap: var(--space-xs);
    list-style: none;
    padding: 0;
    margin: 0;
    font-size: var(--text-s);
    color: var(--text-color);
  }
  .calls b { font-weight: 500; }
  .calls p, .clashing { margin: 0; color: var(--signal-clash); font-size: var(--text-s); }
  .calls__actions { display: flex; flex-wrap: wrap; gap: var(--space-xs); }
  .calls__actions button { min-block-size: var(--touch-target); }
  .row__act--main { font-weight: 600; }
  .row__act--quiet {
    --btn-border-color: transparent;
    --btn-background: transparent;
    --btn-text-color: var(--text-muted);
  }
  .row__remove {
    border: 0;
    padding: 0;
    background: none;
    color: var(--text-faint);
    font-size: var(--text-m);
    line-height: 1;
    cursor: pointer;
    opacity: 0;
    transition:
      color var(--transition),
      opacity var(--transition);
  }
  .row__remove:focus-visible {
    opacity: 1;
  }
  @media (hover: hover) {
    .row:hover .row__remove {
      opacity: 1;
    }
  }
  /* A finger's room without moving a pixel: the hit area grows, the line
     does not (subject links, the box, the band's own buttons). On contiguous
     row actions, each button owns a real 44px touch box so «Hecho» and «×»
     never overlap their expanded hit areas. */
  @media (pointer: coarse) {
    .row__title {
      padding-block: var(--space-xs);
      margin-block: calc(-1 * var(--space-xs));
    }
    .row__acts {
      gap: var(--space-s);
    }
    .row__act {
      min-block-size: var(--touch-target);
      min-inline-size: var(--touch-target);
    }
    .row__remove {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-inline-size: var(--touch-target);
      min-block-size: var(--touch-target);
    }
    .row__acts :global(.row__aside) {
      display: inline-flex;
      align-items: center;
      min-inline-size: var(--touch-target);
      min-block-size: var(--touch-target);
      padding-inline: var(--space-xs);
    }
    .more {
      min-block-size: var(--touch-target);
    }
  }
  /* No hover on a finger: the × is always there; `.hit` gives 44px reach without inflating the row. */
  @media (hover: none) {
    .row__remove {
      opacity: 1;
      padding-inline: var(--space-2xs);
    }
  }
  @media (hover: hover) {
    .row__remove:hover {
      color: var(--signal-error);
    }
  }
  /* «Ahora no» (ADR-232): a quiet secondary verb; on a mouse it
     shows with the row, like the ×. Its button is the Menu's. */
  .row__acts :global(.row__aside) {
    padding: 0;
    border: 0;
    background: none;
    font-size: var(--text-xs);
    color: var(--text-faint);
    white-space: nowrap;
    cursor: pointer;
  }
  .row__acts :global(.row__aside[aria-expanded='true']) {
    color: var(--text-color);
  }
  @media (hover: hover) {
    .row__acts :global(.row__aside:hover) {
      color: var(--text-color);
    }
  }
  @media (hover: hover) {
    .row__acts :global(.row__aside) {
      opacity: 0;
      transition: opacity var(--transition);
    }
    .row:hover .row__acts :global(.row__aside),
    .row:focus-within .row__acts :global(.row__aside) {
      opacity: 1;
    }
  }
  .folds {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-xs);
    margin-block-start: var(--space-s);
  }
  /* Says what it holds and what a tap does, at the reading voice (ADR-248):
     «Old · 1 ↓» in mono hid what was under it. */
  .fold {
    padding: 0;
    border: 0;
    background: none;
    font-family: inherit;
    font-size: var(--text-s);
    color: var(--text-muted);
    cursor: pointer;
  }
  @media (hover: hover) {
    .fold:hover {
      color: var(--text-color);
    }
  }
  @media (pointer: coarse) {
    .fold {
      min-block-size: var(--touch-target);
    }
  }
  .fold--proposals {
    color: var(--suggest-ink);
  }
  .list--proposals,
  .list--aside,
  .list--old {
    align-self: stretch;
  }
  .more {
    margin-block-start: var(--space-s);
    padding: 0;
    border: 0;
    background: none;
    font-size: var(--text-xs);
    color: var(--text-faint);
    cursor: pointer;
  }
  @media (hover: hover) {
    .more:hover {
      color: var(--text-color);
    }
  }
  .waits__foot {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-s);
    margin-block-start: var(--space-s);
  }
  .waits__foot .more {
    margin-block-start: 0;
  }
  .waits__lens {
    text-decoration: none;
  }
  @media (hover: hover) {
    .waits__lens:hover {
      text-decoration: none;
    }
  }

  /* THE FILTER IS WORDS on the head's line (Marco, 23-11-2026), «3
     conversations · 1 payment · 3 tasks»: only what is there, never a zero;
     the one pressed is underlined and the others step back. Not named
     `.pill`: base.css reads any class containing the word as the filter pill. */
  .kinds {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--space-xs);
    /* Each word carries its hover padding: the line bleeds it out, so the
       first word starts on the heading's edge (design-system § 25). */
    margin-inline-start: calc(-1 * var(--space-xs));
    font-size: var(--text-s);
    color: var(--text-faint);
  }
  .kind {
    padding: var(--space-2xs) var(--space-xs);
    margin-block: calc(-1 * var(--space-2xs));
    border: 0;
    border-radius: var(--radius-circle);
    background: none;
    font: inherit;
    color: var(--text-muted);
    text-decoration: none;
    cursor: pointer;
    transition:
      background var(--transition),
      color var(--transition),
      opacity var(--transition);
  }
  .kind b {
    font-weight: 500;
    color: var(--text-color);
    font-variant-numeric: tabular-nums;
  }
  @media (hover: hover) {
    .kind:hover {
      color: var(--text-color);
    }
  }
  .kind[aria-pressed='true'] {
    background: var(--bg-box);
    color: var(--heading-color);
    font-weight: 500;
    text-decoration: none;
  }
  .kind--off {
    opacity: 0.55;
  }
  .kind--ghost {
    display: inline-block;
    inline-size: 5.5em;
  }
  .kinds__none {
    font-size: var(--text-s);
    color: var(--text-faint);
  }

  /* ── The whole list, by days ── */
  .timeline {
    display: flex;
    flex-direction: column;
  }
  .bucket {
    display: flex;
    flex-direction: column;
    gap: var(--space-xs);
    margin-block-start: var(--space-l);
    padding-block-start: var(--space-s);
    border-block-start: var(--line-hairline) solid var(--border-color-light);
  }
  .bucket:first-child {
    margin-block-start: 0;
  }
  .bucket__head {
    display: flex;
    align-items: baseline;
    gap: var(--space-s);
  }
  .bucket__count {
    margin-inline-start: auto;
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }
  /* Today is the app's one «today» (tokens.css `--today-*`), never a colour. */
  .bucket--today .bucket__label {
    color: var(--today-ink);
    font-weight: var(--today-weight);
  }
  .bucket__head--overdue .bucket__label {
    color: var(--signal-urgent-strong);
  }
  .bucket__date {
    font-variant-numeric: tabular-nums;
    font-size: var(--text-xs);
    color: var(--text-faint);
  }
  .later {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: inherit;
    text-align: start;
    cursor: pointer;
  }
  @media (hover: hover) {
    .later:hover .bucket__date,
    .later:hover .bucket__count {
      color: var(--text-muted);
    }
  }
  .run {
    display: grid;
    grid-template-columns: 7rem minmax(0, 1fr);
    align-items: start;
  }
  .bucket__label {
    font-size: var(--text-s);
    font-weight: 500;
    color: var(--text-muted);
  }
  .run__label {
    font-size: var(--text-s);
    color: var(--text-muted);
    text-decoration: none;
    padding-block: var(--space-s) 0;
  }
  @media (hover: hover) {
    a.run__label:hover {
      color: var(--text-color);
      text-decoration: none;
    }
  }
  .run__rows {
    border-block-start: 0;
  }

  /* Narrow (tablets and phones < 34rem): only rows with inline action buttons
     drop the tail below the body; rows with only «not now» keep it inline so
     every row stays compact (`.hit` keeps the 44px touch reach). */
  @container waits (max-width: 34rem) {
    .row--has-acts,
    .row--task {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'body' 'tail';
      align-items: start;
      row-gap: var(--space-2xs);
    }
    .row__excerpt {
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }
    .row--has-acts .row__tail,
    .row--task .row__tail {
      justify-self: start;
      justify-content: flex-start;
      flex-wrap: wrap;
    }
    .row__tail:not(:has(*)) {
      display: none;
    }
    .row--has-acts .row__aside-slot,
    .row--task .row__aside-slot {
      order: 2;
    }
    .run {
      grid-template-columns: 1fr;
    }
  }
  }
</style>
