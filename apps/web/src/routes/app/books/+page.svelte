<script lang="ts">
  /**
   * Cuentas (`/app/books`): four questions on top, the book below (ADR-259,
   * after ADR-117).
   *
   *   0. The company and its tax id (ADR-349, bloque 6): Cuentas stands on
   *      ONE company at a time; with several in the scope the bar on top is
   *      where you change. No figure, row or export adds two tax ids
   *      (`$lib/books-company`).
   *   1. Me deben · Tengo que facturar · Debo · Ha quedado (`$lib/books-front`).
   *      The bank with its taxes, the business without (ADR-258); each card
   *      says which under its figure.
   *   2. Pide atención: what the cards do not say (contract, no fee).
   *   3. Por proyecto: the margin of the season, per show (and its tours).
   *   4. The book (tabs Bolos · Documentos · Gastos · Otros ingresos), a table
   *      whose filters are the cards' questions. A row opens the bolo's ONE
   *      sheet, its vistazo (K7); `#bolo-<id>` marks the row and opens it.
   *
   * Every number comes from the pure functions in `$lib/money` (one look at
   * each bolo, `boloMoney`, summed), so a figure and its filter cannot count
   * different things. The BOLO is the money unit (ADR-087); filter = pins
   * (ADR-038). Season = September to August by function date (ADR-117 § 3);
   * por cobrar, vencido and por facturar ignore it (a debt does not expire with
   * the season), only the season figure and the ledger's «all» use it.
   *
   * Reads are money-gated by the RPCs; the lens itself is gated on read:money
   * in SOME project (`/api/money/access`), so a reader without it is told so
   * instead of «no bolos». Fee editing lives here by design (ADR-043).
   */

  import { docTitle } from '$lib/doc-title';
  import { createMutation, createQueries, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import CalmLine from '$lib/components/CalmLine.svelte';
  import { useCalm } from '$lib/stores/calm.svelte';
  import { shows } from '$lib/calm';
  import Button from '$lib/components/Button.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import Chip from '$lib/components/Chip.svelte';
  import MoneyInvoices from '$lib/components/MoneyInvoices.svelte';
  import IssueInvoiceDialog from '$lib/components/IssueInvoiceDialog.svelte';
  import IssuerFiscalDialog from '$lib/components/IssuerFiscalDialog.svelte';
  import { draftNeed, draftNeedKeys, issuerNoticeKey, issuerNotices, issuerReadiness, workspaceFiscalQueryOptions, type IssuerNotice, type IssuerReadiness } from '$lib/issue-readiness';
  import { spaceName } from '$lib/utils/identity';
  import { accentVarFor } from '$lib/utils/accent';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { REQUIRED_FISCAL } from '$lib/proforma';
  import ResultSum from '$lib/components/ResultSum.svelte';
  import CompanyBar, { type BarCompany } from '$lib/components/books/CompanyBar.svelte';
  import ProjectMargins, { type MarginRow } from '$lib/components/books/ProjectMargins.svelte';
  import DealTerms, { dealDraftOf, type DealDraft } from '$lib/components/books/DealTerms.svelte';
  import { boloDealAmount, dealPatchIssues, type DealPatch } from '$lib/deal-math';
  import { bookCompanies, boloSpace, companyActivity, companyFeedIds, companyFeeds, companyTax, resolveCompany } from '$lib/books-company';
  import type { WorkspaceFiscalResponse } from '$lib/fiscal';
  import LensHeader from '$lib/components/LensHeader.svelte';
  import LensTitle from '$lib/components/LensTitle.svelte';
  import FirstVisitCard from '$lib/components/FirstVisitCard.svelte';
  import FirstTimeNote from '$lib/components/FirstTimeNote.svelte';
  import { cardKey, cardVisible, hasSeen } from '$lib/help';
  import { ensureHelp, help, markHelpSeen } from '$lib/help-seen.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Input from '$lib/components/Input.svelte';
  import Textarea from '$lib/components/Textarea.svelte';
  import { undoableRemovals } from '$lib/undo-remove.svelte';
  import Select from '$lib/components/Select.svelte';
  import StateBadge from '$lib/components/StateBadge.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import { toastCreated } from '$lib/created';
  import { urgentClaim } from '$lib/signal.svelte';
  import { FormErrors } from '$lib/form-errors.svelte';
  import { localDayISO, localeDayMonthNear, localeWeekdayShort, formatDay, formatMonth } from '$lib/datetime';
  import { DASH } from '$lib/glyphs';
  import { categoryLabel, owedToTeam, parseAmountInput, type ExpenseItem } from '$lib/expense';
  import { INCOME_CURRENCY, INCOME_KINDS, actFits, expensesInScope, frontEmpty, marginFigures, moneyResult, projectMargins, remindKey, settleAll, owedRows, teamDebts, toInvoiceRows, type IncomeKind, type OtherIncome, type TeamDebt, type ToInvoiceRow } from '$lib/books-front';
  import { seasonAt, seasonLabel, seasonStartFor, seasonYearOf } from '$lib/season-year';
  import { screenSeasonStart, seasonStarts } from '$lib/season-start.svelte';
  import {
    applyTaxLines,
    attentionItems,
    boloInScope,
    boloMoney,
    boloSeason,
    boloCertainty,
    boloStatusLabel,
    boloStatusTone,
    collectTarget,
    esTaxLines,
    fmtFee,
    fmtAmount,
    moneyColumn,
    fmtMoney,
    invoicesByBolo as groupInvoicesByBolo,
    boloCredits,
    invoiceStatusLabel,
    LEDGER_FILTERS,
    matchesLedgerFilter,
    moneyPosition,
    observedPayerTermsDays,
    PAYMENT_METHODS,
    paymentProposal,
    paymentMethodLabel,
    payerFiscalState,
    seasonsOf,
    sharedTaxNote,
    totalsByCurrency,
    type AttentionItem,
    type BoloMoney,
    type InvoicingMode,
    type LedgerFilter,
    type MoneyBolo,
    type MoneyContext,
    type MoneyInvoiceItem,
    type MoneyPayer,
  } from '$lib/money';
  import { moneyAccessAnyQueryOptions, SCOPE_BOLOS_CAP as BOLOS_CAP, scopeBolosQueryOptions, scopeExpensesQueryOptions } from '$lib/bolo-queries';
  import { useCreation } from '$lib/stores/creation.svelte';
  import { appLocale, LOCALE_TAG, t, tradeFor } from '$lib/i18n';
  import { plannerDayHref } from '$lib/planner';
  import { lensOn } from '$lib/lenses.svelte';
  import { usePins } from '$lib/stores/pins.svelte';
  import {
    buildLineIndex,
    buildProjectIndex,
    resolveScope,
    type NavWorkspace,
    type RawLine,
  } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions } from '$lib/nav-queries';
  import { goto, replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import { peekFromLink } from '$lib/peek';
  import { openPeek } from '$lib/peek.svelte';
  import { onMount, tick, untrack } from 'svelte';
  import {
    QUARTER_COLUMNS,
    defaultQuarter,
    parseQuarterKey,
    quarterCsv,
    quarterFileName,
    quarterKey,
    recentQuarters,
    type QuarterData,
  } from '$lib/quarter-export';

  type WorkspaceLite = { id: string; slug: string; name: string; invoicing_mode: InvoicingMode | null; mark_url?: string | null };

  const pins = usePins();
  const locale = appLocale();
  const localeTag = LOCALE_TAG[locale];
  /** A day as the rest of the app says it («Thu 8 Oct»; the year only when
      it is not near), not «Thu, 08 Oct 2026» (ADR-248). */
  function dayLabel(iso: string): string {
    return `${formatDay(iso, { locale: localeTag, today: localDayISO() })}`;
  }

  const queryClient = useQueryClient();
  const accessQuery = createQuery(moneyAccessAnyQueryOptions());
  /** Only an explicit «no» closes the lens; pending or failed, it draws. */
  let noAccess = $derived($accessQuery.data?.read_money === false);

  const workspacesQuery = createQuery({
    queryKey: ['workspaces'],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<{ items: WorkspaceLite[] }>('/api/workspaces', signal),
  });
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());

  let workspaceSlugById = $derived(
    new Map(($workspacesQuery.data?.items ?? []).map((w) => [w.id, w.slug])),
  );
  let workspaceModeById = $derived(
    new Map(($workspacesQuery.data?.items ?? []).map((w) => [w.id, (w.invoicing_mode ?? 'legal') as InvoicingMode])),
  );
  let defaultWorkspaceSlug = $derived($workspacesQuery.data?.items[0]?.slug ?? '');

  // ── Pins → scope (Adaptive Digest) ────────────────────────────────────
  let projectIndex = $derived(
    buildProjectIndex(($workspacesQuery.data?.items ?? []) as unknown as NavWorkspace[], $projectsQuery.data?.items ?? []),
  );
  let lineIndex = $derived(
    buildLineIndex(($workspacesQuery.data?.items ?? []) as unknown as NavWorkspace[], ($linesQuery.data?.items as RawLine[]) ?? []),
  );
  let scope = $derived(resolveScope(pins.pins, ($workspacesQuery.data?.items ?? []) as unknown as NavWorkspace[], lineIndex, projectIndex));
  let scopeUnresolved = $derived(
    (pins.lineIds().length > 0 && scope.lines.length !== pins.lineIds().length) ||
      (pins.projectIds().length > 0 && scope.projects.length !== pins.projectIds().length),
  );

  function feedParams(k: { projectIds: string[]; workspaceIds: string[] }, extra: Record<string, string> = {}): string {
    const p = new URLSearchParams(extra);
    if (k.projectIds.length > 0) p.set('project_ids', k.projectIds.join(','));
    if (k.workspaceIds.length > 0) p.set('workspace_ids', k.workspaceIds.join(','));
    return p.toString();
  }
  let filterIds = $derived({ projectIds: scope.projectIds, workspaceIds: scope.workspaceIds });

  function openProject(projectSlug: string, workspaceId: string) {
    const ws = workspaceSlugById.get(workspaceId) ?? defaultWorkspaceSlug;
    void goto(`/app/${ws}/project/${projectSlug}/`);
  }

  // The feeds' ceilings. Past them the oldest rows drop silently (the
  // invoices come newest first, and the oldest are the most overdue), so the
  // page says so instead (`capped` below). Desk reads the same URLs.
  const INVOICES_CAP = 200;
  // The bolos feed comes whole (up to 500) and the season is cut here: por
  // cobrar and por facturar must see every season, the season figure only one.
  const bolosOptions = ownedStore(() => scopeBolosQueryOptions(filterIds, !scopeUnresolved && !noAccess));
  const invoicesOptions = ownedStore(() => {
    const k = { ...filterIds, unresolved: scopeUnresolved, gated: noAccess };
    return {
      queryKey: ['invoices', { p: k.projectIds, w: k.workspaceIds }] as const,
      enabled: !k.unresolved && !k.gated,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: MoneyInvoiceItem[] }>(`/api/invoices?${feedParams(k, { limit: String(INVOICES_CAP) })}`, signal),
    };
  });
  const expensesOptions = ownedStore(() => scopeExpensesQueryOptions(filterIds, !scopeUnresolved && !noAccess));
  const payersOptions = ownedStore(() => {
    const k = { ...filterIds, unresolved: scopeUnresolved, gated: noAccess };
    return {
      queryKey: ['money-payers', { p: k.projectIds, w: k.workspaceIds }] as const,
      enabled: !k.unresolved && !k.gated,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: MoneyPayer[] }>(`/api/money/payers?${feedParams(k)}`, signal),
    };
  });

  // Other income (K4, ADR-259): what came in that is no bolo's nor invoice's,
  // hung from a project or a line. Read per space; the scope cuts it below.
  let allWorkspaceIds = $derived([...workspaceSlugById.keys()].sort());
  let incomeSpaceIds = $derived(filterIds.workspaceIds.length > 0 ? filterIds.workspaceIds : allWorkspaceIds);
  const incomesOptions = ownedStore(() => {
    const ids = incomeSpaceIds;
    return {
      queryKey: ['payments', 'other', ids] as const,
      enabled: ids.length > 0 && !scopeUnresolved && !noAccess,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: OtherIncome[] }>(`/api/payments?other=1&limit=500&workspace_ids=${ids.join(',')}`, signal),
    };
  });
  const incomesQuery = createQuery(incomesOptions);

  const bolosQuery = createQuery(bolosOptions);
  const invoicesQuery = createQuery(invoicesOptions);
  const expensesQuery = createQuery(expensesOptions);
  const payersQuery = createQuery(payersOptions);

  // «Quitar» an other income or an expense (review B6): it leaves at once, the
  // notice says so with «Deshacer», and the DELETE goes when the notice ends
  // (`undoableRemovals`, tarea 134): a typo of 60.000 is not stuck for ever.
  const removals = undoableRemovals({
    locale,
    onsettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
  });

  let lineNames = $derived(new Map(lineIndex.map((l) => [l.id, { name: l.name, projectId: l.projectId }])));
  let projectNames = $derived(new Map(projectIndex.map((p) => [p.id, { name: p.name }])));
  /** Which space each show is of: a bolo's company when it comes without its show. */
  let projectSpace = $derived(new Map(projectIndex.map((p) => [p.id, p.workspaceId])));

  // What the scope brings, every company in it together. NOTHING BELOW SUMS
  // THESE: Cuentas stands on one company (ADR-349, bloque 6) and each feed is
  // cut to it first (`companyFeeds`). The feeds keep the scope's own keys.
  let scopeBolos = $derived(($bolosQuery.data?.items ?? []).filter((b) => boloInScope(scope, b)));
  let scopeInvoices = $derived($invoicesQuery.data?.items ?? []);
  // A pinned tour sees its own expenses, not its show's other tours' (review 2).
  let scopeExpenses = $derived(
    expensesInScope(
      ($expensesQuery.data?.items ?? []).filter((e) => !removals.hidden.has(e.id)),
      scope,
      new Set(scopeBolos.map((b) => b.id)),
      new Map(lineIndex.map((l) => [l.id, { projectId: l.projectId }])),
    ),
  );
  let scopePayers = $derived($payersQuery.data?.items ?? []);
  /** Other income (K4): grants, sponsors, co-productions, hung from a project or a line. */
  let scopeIncomes = $derived(
    ($incomesQuery.data?.items ?? []).filter((i) => {
      if (removals.hidden.has(i.id)) return false;
      if (scope.isEmpty || scope.workspaceIds.includes(i.workspace_id)) return true;
      const projectId = i.project_id ?? lineNames.get(i.line_id ?? '')?.projectId ?? null;
      if (projectId && scope.projects.some((p) => p.id === projectId)) return true;
      return Boolean(i.line_id && scope.lineIds.includes(i.line_id));
    }),
  );

  // ── The company on screen (ADR-349, bloque 6) ─────────────────────────
  // One company, one tax id: the one the address asks for (`?company=<slug>`)
  // or the one picked last, while the scope still holds it; else the first
  // with bolos. The global scope is not touched: this is Cuentas' own cut.
  const COMPANY_KEY = 'zerotour_books_company';
  let companies = $derived(bookCompanies($workspacesQuery.data?.items ?? [], scope));
  let companyAsk = $state<string | null>(page.url.searchParams.get('company'));
  onMount(() => {
    if (companyAsk) return;
    try {
      companyAsk = localStorage.getItem(COMPANY_KEY);
    } catch {
      // Storage disabled: the default company.
    }
  });
  let companyAsked = $derived(companies.some((c) => c.slug === companyAsk || c.id === companyAsk));
  // With several companies and none asked for, the default is the first that
  // has bolos: it waits for them, so the page never opens on one company and
  // jumps to another.
  let companySettled = $derived(companies.length <= 1 || companyAsked || $bolosQuery.status !== 'pending');
  let activeCompany = $derived(
    companySettled
      ? resolveCompany(
          companies,
          companyAsk,
          companyActivity({ bolos: scopeBolos, invoices: scopeInvoices, expenses: scopeExpenses, incomes: scopeIncomes }, projectSpace),
        )
      : null,
  );
  let own = $derived(
    companyFeeds(
      activeCompany?.id,
      { bolos: scopeBolos, invoices: scopeInvoices, expenses: scopeExpenses, incomes: scopeIncomes, payers: scopePayers },
      projectSpace,
    ),
  );
  let bolos = $derived(own.bolos);
  let invoices = $derived(own.invoices);
  let expenses = $derived(own.expenses);
  let payers = $derived(own.payers);
  function pickCompany(c: { slug: string }) {
    if (c.slug === activeCompany?.slug) return;
    companyAsk = c.slug;
    // What was marked and filtered was the other company's.
    ledgerProjectPick = null;
    markedId = null;
    focusInvoiceId = null;
    try {
      localStorage.setItem(COMPANY_KEY, c.slug);
    } catch {
      // Storage full or disabled: the choice holds while the page is open.
    }
    const url = new URL(location.href);
    url.searchParams.set('company', c.slug);
    replaceState(url, page.state);
  }

  // The companies' fiscal data. Each company's tax id, for the bar; and for
  // the one on screen, when it bills legally and has bolos (ADR-295), whether
  // it can issue: Cuentas says it is missing before anyone tries to, and
  // every draft says what it lacks. Read by the space's id, never by its
  // place in the list: a tax id is not shown beside another company's name.
  const fiscalQueries = createQueries({
    queries: ownedStore(() => companies.map((w) => workspaceFiscalQueryOptions(w.id))),
  });
  let fiscalById = $derived.by(() => {
    void $fiscalQueries;
    return new Map(
      companies.map((w) => [w.id, queryClient.getQueryData<WorkspaceFiscalResponse>(workspaceFiscalQueryOptions(w.id).queryKey)]),
    );
  });
  let barCompanies = $derived<BarCompany[]>(
    companies.map((w) => ({ id: w.id, slug: w.slug, name: w.name, mark: w.mark_url ?? null, tax: companyTax(fiscalById.get(w.id)) })),
  );
  /** «NIF B12345678» of the company on screen, for the quarter's dialog; empty when not on file. */
  let activeTaxWords = $derived.by(() => {
    const tax = companyTax(fiscalById.get(activeCompany?.id ?? ''));
    return tax.kind === 'set' ? t('books.company_tax_id', locale, { id: tax.taxId }) : tax.kind === 'missing' ? t('books.company_tax_missing', locale) : '';
  });
  let billingSpaces = $derived.by(() => {
    const withBolos = new Set(bolos.map((b) => b.project?.workspace_id).filter((id): id is string => !!id));
    return ($workspacesQuery.data?.items ?? [])
      .filter((w) => withBolos.has(w.id) && (w.invoicing_mode ?? 'legal') === 'legal')
      .map((w) => ({ id: w.id, name: spaceName(w.name), mode: 'legal' as const }));
  });
  let issuerById = $derived(
    new Map<string, IssuerReadiness | null>(billingSpaces.map((w) => [w.id, issuerReadiness(fiscalById.get(w.id))])),
  );
  function issuerOf(workspaceId: string | null | undefined): IssuerReadiness | null {
    return issuerById.get(workspaceId ?? '') ?? null;
  }

  function boloMode(b: MoneyBolo): InvoicingMode {
    return workspaceModeById.get(b.project?.workspace_id ?? '') ?? 'legal';
  }
  // From the spaces, not the bolos: they answer first, so the Documentos tab
  // is there from the start instead of appearing once the feed lands.
  let anyDocMode = $derived(
    (activeCompany ? [activeCompany] : ($workspacesQuery.data?.items ?? [])).some((w) => (w.invoicing_mode ?? 'legal') !== 'off'),
  );

  // Live "today" so aging re-derives across midnight on a dashboard left open.
  let nowMs = $state(Date.now());
  $effect(() => {
    const id = setInterval(() => (nowMs = Date.now()), 60_000);
    return () => clearInterval(id);
  });
  let today = $derived(new Date(nowMs));

  let docsByBolo = $derived(groupInvoicesByBolo(invoices));
  let credits = $derived(boloCredits(bolos, docsByBolo));
  let termsByPayer = $derived(observedPayerTermsDays(invoices, invoices.flatMap((i) => i.payments)));
  let ctx = $derived<MoneyContext>({ invoicesByBolo: docsByBolo, termsByPayer, modeOf: boloMode, today, seasonStarts: seasonStarts() });
  let moneyById = $derived(new Map(bolos.map((b) => [b.id, boloMoney(b, ctx)])));
  const moneyOf = (b: MoneyBolo): BoloMoney => moneyById.get(b.id) ?? boloMoney(b, ctx);

  // ── Season ────────────────────────────────────────────────────────────
  // The season starts in the month of the spaces on screen (tarea 78); each
  // bolo counts in its own space's (`seasonStarts`).
  // With a company on screen, its own month (ADR-349): one company, one season.
  let startMonth = $derived(activeCompany ? seasonStartFor(seasonStarts(), activeCompany.id) : screenSeasonStart());
  let currentSeason = $derived(seasonYearOf(localDayISO(today), startMonth));
  let seasons = $derived(seasonsOf(bolos, today, seasonStarts(), startMonth));
  let pickedSeason = $state<number | null>(null);
  let season = $derived(pickedSeason ?? currentSeason);
  let seasonBolos = $derived(bolos.filter((b) => boloSeason(b, today, seasonStarts()) === season));
  function seasonSpan(start: number): string {
    const { start: from, end: to } = seasonAt(start, startMonth);
    const m = (day: string) => `${formatMonth(day, localeTag, 'short')} ${day.slice(2, 4)}`;
    return t('books.season_span', locale, { from: m(from), to: m(to) });
  }

  // ── The four questions (K1, ADR-259) ───────────────────────────────────
  // Me deben · Tengo que facturar · Debo · Ha quedado: each card is the sum
  // of the rows it shows (`$lib/books-front`). Debts read every season; only
  // «Ha quedado» reads the season on screen. The book stays below, second.
  let position = $derived(moneyPosition(bolos, ctx, season));
  // Calm (ADR-139 § 5, S8): what asks for a hand, Me deben and Tengo que
  // facturar; the other two cards and the book fold into one line.
  const calm = useCalm();
  let attention = $derived(attentionItems(bolos, ctx));
  /** What the cards do not already say: an unsigned contract, a deal with no fee. */
  let attentionRest = $derived(attention.filter((a) => a.kind === 'contract' || a.kind === 'no_fee'));
  const CARD_ROWS = 3;
  /** What each figure is for the taxman (ADR-349, bloque 6). Literal keys: the dictionaries' guard reads them. */
  const TAX_WORD = {
    owed: 'books.tax_owed',
    to_invoice: 'books.tax_to_invoice',
    debts: 'books.tax_debts',
    result: 'books.tax_result',
  } as const;
  let owedList = $derived(owedRows(bolos, moneyOf));
  let invoiceList = $derived(toInvoiceRows(bolos, moneyOf));
  let debts = $derived(teamDebts(expenses));
  let incomes = $derived(own.incomes);
  function incomeHome(i: OtherIncome): string {
    if (i.line_id) return lineNames.get(i.line_id)?.name ?? DASH;
    return projectNames.get(i.project_id ?? '')?.name ?? DASH;
  }
  function incomeKindLabel(kind: string | null): string {
    const key = `books.income_${kind ?? 'other'}`;
    const out = t(key, locale);
    return out === key ? (kind ?? t('books.income_other', locale)) : out;
  }

  // ── Otro ingreso (K4): a grant, a sponsor, a co-production ──────────────
  let incomeOpen = $state(false);
  let incKind = $state<IncomeKind>('grant');
  let incAmount = $state('');
  let incOn = $state('');
  let incFrom = $state('');
  let incHome = $state('');
  let incNote = $state('');
  let incKey = $state('');
  /** Where an income can hang: the projects on screen and their lines, of the company on screen. */
  let incomeHomes = $derived([
    ...projectIndex
      .filter((p) => p.workspaceId === activeCompany?.id)
      .filter((p) => scope.isEmpty || scope.workspaceIds.includes(p.workspaceId) || scope.projects.some((x) => x.id === p.id))
      .map((p) => ({ value: `project:${p.id}`, label: p.name })),
    ...lineIndex
      .filter((l) => l.workspaceId === activeCompany?.id)
      .filter((l) => scope.isEmpty || scope.workspaceIds.includes(l.workspaceId) || scope.projects.some((x) => x.id === l.projectId) || scope.lineIds.includes(l.id))
      .map((l) => ({ value: `line:${l.id}`, label: `${projectNames.get(l.projectId)?.name ?? ''} · ${l.name}` })),
  ]);
  function openIncome() {
    incKind = 'grant';
    incAmount = '';
    incOn = localDayISO();
    incFrom = '';
    incHome = incomeHomes[0]?.value ?? '';
    incNote = '';
    incKey = crypto.randomUUID();
    formErrors.clear();
    incomeOpen = true;
  }
  const createIncome = createMutation({
    mutationFn: async (amount: number) => {
      const [kind, id] = incHome.split(':');
      const body = await mutateJSON<{ payment?: { id: string } }>('POST', '/api/payments', {
        amount,
        received_on: incOn || localDayISO(),
        method: 'transfer',
        ...(kind === 'line' ? { line_id: id } : { project_id: id }),
        counterparty: incFrom.trim() || null,
        category: incKind,
        notes: incNote.trim() || null,
        idempotency_key: incKey,
      });
      if (!body?.payment) throw new Error(t('books.unexpected_response', locale));
      return body.payment;
    },
    onSuccess: (payment) => {
      incomeOpen = false;
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      toastCreated({
        locale,
        message: t('books.income_recorded', locale),
        undo: async () => {
          await mutateJSON('DELETE', `/api/payments/${payment.id}`);
          await queryClient.invalidateQueries({ queryKey: ['payments'] });
        },
      });
    },
    onError: (err) => addToast({ tone: 'danger', title: t('books.income_not_recorded', locale), message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });
  function submitIncome() {
    if ($createIncome.isPending) return;
    formErrors.clear();
    const amount = parseAmountInput(incAmount);
    if (amount === null || amount <= 0) formErrors.set('inc-amount', t('books.amount_gt_zero', locale));
    if (!incHome) formErrors.set('inc-home', t('books.income_home_required', locale));
    if (amount === null || formErrors.any) return void formErrors.focusFirst();
    $createIncome.mutate(amount);
  }
  let result = $derived(
    moneyResult({ bolos, moneyOf, expenses, incomes, lines: lineNames, projects: projectNames, season, today, seasonStarts: seasonStarts() }),
  );
  // «Por proyecto» (ADR-349, bloque 6): the margin of each show of the company.
  let seasonBoloCount = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const b of seasonBolos) if (b.status !== 'cancelled') counts.set(b.project_id, (counts.get(b.project_id) ?? 0) + 1);
    return counts;
  });
  let marginRows = $derived<MarginRow[]>(
    projectMargins(result.projects, seasonBoloCount).map((p) => {
      const nav = projectIndex.find((x) => x.id === p.projectId);
      const archived = nav ? null : seasonBolos.find((b) => b.project_id === p.projectId)?.project;
      return {
        ...p,
        accent: nav?.mark?.accent ?? null,
        initials: nav?.mark?.initials ?? null,
        icon: nav?.mark?.icon ?? archived?.icon ?? null,
        markMode: nav?.mark?.markMode ?? archived?.mark_mode ?? null,
        markUrl: nav?.mark?.markUrl ?? archived?.mark_url ?? null,
        markStyle: nav?.mark?.markStyle ?? archived?.mark_style ?? null,
        slug: nav?.slug ?? archived?.slug ?? null,
        href: nav ? `/app/${nav.workspaceSlug}/project/${nav.slug}/` : null,
        voice: tradeFor(nav?.workspaceId ?? activeCompany?.id),
        lines: result.lines
          .filter((l) => l.projectId === p.projectId && l.id)
          .map((l) => ({ id: l.id, name: l.name || DASH, href: lineHref(l.id), figures: l.figures.map((f) => marginFigures(f)) })),
      };
    }),
  );
  /** Per currency, the largest first: a card says its main figure big and the others after it. */
  function sums<T>(rows: readonly T[], currency: (r: T) => string, amount: (r: T) => number): [string, number][] {
    return totalsByCurrency(rows, currency, amount).sort((a, b) => b[1] - a[1]);
  }
  let owedSums = $derived(sums(owedList, (r) => r.money.currency, (r) => r.amount));
  let owedLate = $derived(sums(owedList.filter((r) => r.money.overdue), (r) => r.money.currency, (r) => r.amount));
  let invoiceSums = $derived(sums(invoiceList, (r) => r.money.currency, (r) => r.amount));
  let debtSums = $derived(sums(debts.flatMap((d) => d.totals), ([c]) => c, ([, n]) => n));
  /** «2.544 €», and the other currencies after it in small. */
  function figure(rows: [string, number][]): { main: string; rest: string } {
    const [first, ...rest] = rows.length > 0 ? rows : [[currencies[0] ?? 'EUR', 0] as [string, number]];
    return { main: fmtAmount(first![1], first![0]), rest: rest.map(([c, n]) => fmtAmount(n, c)).join(' · ') };
  }
  /** What a draft lacks, in one word, and the verb that fixes it (ADR-295). */
  function needOf(doc: MoneyInvoiceItem) {
    const issuer = issuerOf(doc.workspace_id);
    const need = draftNeed(doc, issuer) ?? 'ready';
    const keys = draftNeedKeys(need, issuer);
    return { need, what: keys.what ? t(keys.what, locale, { payer: doc.payer?.name ?? '' }) : null, verb: t(keys.verb, locale) };
  }
  function lastDayWords(row: ToInvoiceRow): string {
    const voice = tradeFor(row.bolo.project?.workspace_id);
    if (row.why === 'draft' && row.money.doc?.status === 'draft') return needOf(row.money.doc).what ?? t('books.card_inv_draft', locale);
    const tax = row.money.doc && row.money.doc.doc_type === 'factura' && payerFiscalState(row.money.doc) !== 'ready';
    if (row.why === 'draft') return t(tax ? 'books.card_inv_draft_fiscal' : 'books.card_inv_draft', locale);
    if (!row.lastDay) return t('books.card_inv_nodate', locale, undefined, voice);
    const todayIso = localDayISO(today);
    if (row.why === 'done') return t('books.card_inv_done', locale, { date: dayLabel(row.lastDay) }, voice);
    if (row.lastDay === todayIso) return t('books.card_inv_today', locale, undefined, voice);
    return t('books.card_inv_soon', locale, { date: dayLabel(row.lastDay) }, voice);
  }
  /**
   * The verb of a row to invoice. A draft is «Emitir»: the invoice as it will
   * go out, with what it lacks (K2, ADR-271); without one, «Hacer factura».
   */
  function invoiceAct(row: ToInvoiceRow): { label: string; run: () => void } {
    const doc = row.money.doc;
    if (doc?.status === 'draft') return { label: needOf(doc).verb, run: () => openIssueSheet(doc.id) };
    if (doc) return { label: t('books.card_inv_open_draft', locale), run: () => void showDocument(doc.id) };
    const mode = boloMode(row.bolo);
    return { label: t(mode === 'interno' ? 'books.create_proforma' : 'books.att_act_invoice', locale), run: () => openInvoice(row.bolo) };
  }
  function owedWhy(m: BoloMoney): string {
    if (m.overdue) return t(m.daysLate === 1 ? 'books.att_late_one' : 'books.att_late_many', locale, { n: m.daysLate });
    if (m.aging?.expectedOn) return t('books.card_owed_expected', locale, { date: dayLabel(m.aging.expectedOn) });
    return '';
  }
  /** A tour's page: its line, in its space. */
  function lineHref(lineId: string): string {
    const l = lineIndex.find((x) => x.id === lineId);
    return l ? `/app/${l.workspaceSlug}/project/${l.projectSlug}/line/${l.slug}` : '#';
  }
  /** The bolo's one sheet (K7): its vistazo, over Cuentas. */
  function openBolo(b: MoneyBolo) {
    openPeek({ kind: 'bolo', projectId: b.project_id, id: b.id });
  }
  async function showExpenses() {
    ledgerProjectPick = null;
    calm.set(false);
    tabPick = 'expenses';
    await tick();
    document.getElementById('mny-ledger')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // The bank's figures carry their taxes, and say which (K8, ADR-258).
  let owedNote = $derived.by(() => {
    const docs = bolos.map((b) => moneyOf(b)).filter((m) => m.owed > 0 && m.doc).map((m) => m.doc!);
    if (docs.length === 0) return null;
    // «IVA incluido» is the card's own word; this adds which taxes, when
    // every document carries the same.
    return sharedTaxNote(docs, locale) || null;
  });

  // The welcome card's extra line is for whoever can turn Books off (ADR-132):
  // an admin of one of these spaces. Asked only while the card is up.
  const lensesAdminQuery = createQuery(
    ownedStore(() => {
      const ids = [...workspaceSlugById.keys()].sort();
      return {
        queryKey: ['workspace-lenses-admin', ids] as const,
        enabled: ids.length > 0 && cardVisible(help, cardKey('books')),
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const rows = await Promise.all(
            ids.map((id) =>
              fetchJSON<{ can_edit: boolean }>(`/api/workspaces/${id}/lenses`, signal).catch(() => ({ can_edit: false })),
            ),
          );
          return rows.some((r) => r.can_edit);
        },
      };
    }),
  );
  function where(b: MoneyBolo): string {
    return [b.venue_name, b.city].filter(Boolean).join(' · ') || b.project?.name || DASH;
  }

  /** The why of an attention row, in words («68 days, usually pays at 45»). */
  function attentionWhy(item: AttentionItem): string {
    const b = item.bolo;
    const day = b.first_performed_at ? dayLabel(b.first_performed_at) : null;
    const voice = tradeFor(b.project?.workspace_id);
    switch (item.kind) {
      case 'overdue': {
        const late = t(item.daysLate === 1 ? 'books.att_late_one' : 'books.att_late_many', locale, { n: item.daysLate });
        if (item.observedDays != null) return t('books.att_late_observed', locale, { late, days: Math.round(item.observedDays) });
        if (item.aging?.source === 'default') return t('books.att_late_default', locale, { late });
        if (item.aging?.expectedOn) return t('books.att_late_expected', locale, { late, date: dayLabel(item.aging.expectedOn) });
        return late;
      }
      case 'to_invoice':
        return day ? t('books.att_to_invoice', locale, { date: day }, voice) : t('books.att_to_invoice_nodate', locale, undefined, voice);
      case 'draft':
        return day ? t('books.att_draft', locale, { date: day }, voice) : t('books.att_draft_nodate', locale, undefined, voice);
      case 'fiscal':
        return t('books.att_fiscal', locale);
      case 'contract':
        return t(b.contract_sent_at ? 'books.att_contract_sent' : 'books.att_contract_unsent', locale, { date: day ?? DASH });
      case 'no_fee':
        if (b.status === 'done') return day ? t('books.att_no_fee_done', locale, { date: day }, voice) : t('books.att_no_fee_done_nodate', locale, undefined, voice);
        return day ? t('books.att_no_fee', locale, { date: day }) : t('books.att_no_fee_nodate', locale);
    }
  }
  const ATTENTION_ACTION: Record<AttentionItem['kind'], string> = {
    overdue: 'books.record_payment',
    to_invoice: 'books.att_act_invoice',
    draft: 'books.att_act_issue',
    fiscal: 'books.att_act_fiscal',
    contract: 'books.att_act_contract',
    no_fee: 'books.att_act_fee',
  };
  /** The bolo's conversation, where a late payment is chased. */
  function conversationHref(b: MoneyBolo): string | null {
    if (!b.conversation_id || !b.project) return null;
    return `/app/${workspaceSlugById.get(b.project.workspace_id) ?? defaultWorkspaceSlug}/conversation/${b.conversation_id}`;
  }
  /** Late money is chased, not recorded: the row opens the conversation; «Registrar pago» stays in the sheet. */
  function actionKey(item: AttentionItem): string {
    if (item.kind === 'overdue' && conversationHref(item.bolo)) return 'books.att_act_chase';
    return ATTENTION_ACTION[item.kind];
  }
  /** The conversation opens in its vistazo, over Cuentas (ADR-139 p1). */
  function chaseIn(href: string) {
    const here = new URL(location.href);
    const target = peekFromLink(new URL(href, here), here);
    if (target) openPeek(target);
    else void goto(href);
  }
  function act(item: AttentionItem) {
    const chase = item.kind === 'overdue' ? conversationHref(item.bolo) : null;
    if (chase) chaseIn(chase);
    else if (item.kind === 'overdue') openPay(item.bolo);
    else if (item.kind === 'to_invoice') openInvoice(item.bolo);
    else if (item.kind === 'no_fee') openFee(item.bolo);
    // The contract is marked in the bolo's record, in its vistazo (ADR-163).
    else if (item.kind === 'contract') openPeek({ kind: 'bolo', projectId: item.bolo.project_id, id: item.bolo.id });
    // A draft, whatever it lacks: «Emitir», which completes it in place (ADR-295).
    else if ((item.kind === 'draft' || item.kind === 'fiscal') && item.doc?.status === 'draft') openIssueSheet(item.doc.id);
    else if (item.doc) void showDocument(item.doc.id);
  }

  // ── The ledger ────────────────────────────────────────────────────────
  type Tab = 'bolos' | 'documents' | 'expenses' | 'income';
  let tabPick = $state<Tab>('bolos');
  // A company that does not bill here has no Documentos tab to stand on.
  let tab = $derived<Tab>(tabPick === 'documents' && !anyDocMode ? 'bolos' : tabPick);
  let filter = $state<LedgerFilter>('all');
  // «Por proyecto» is a door to the book: a show pressed there cuts every tab
  // to it, until pressed again or its chip is taken off.
  let ledgerProjectPick = $state<string | null>(null);
  let ledgerProject = $derived(marginRows.find((p) => p.projectId === ledgerProjectPick) ?? null);
  function inLedgerProject(projectId: string | null | undefined): boolean {
    return !ledgerProject || projectId === ledgerProject.projectId;
  }
  let ledgerInvoices = $derived(
    ledgerProject
      ? invoices.filter((i) => inLedgerProject(i.project_id ?? bolos.find((b) => i.lines.some((l) => l.bolo_id === b.id))?.project_id))
      : invoices,
  );
  let ledgerExpenses = $derived(
    ledgerProject
      ? expenses.filter((e) => inLedgerProject(e.bolo_id ? bolos.find((b) => b.id === e.bolo_id)?.project_id : lineNames.get(e.line_id ?? '')?.projectId))
      : expenses,
  );
  let ledgerIncomes = $derived(
    ledgerProject ? incomes.filter((i) => inLedgerProject(i.project_id ?? lineNames.get(i.line_id ?? '')?.projectId)) : incomes,
  );
  async function pickLedgerProject(projectId: string) {
    if (ledgerProjectPick === projectId) {
      ledgerProjectPick = null;
      return;
    }
    ledgerProjectPick = projectId;
    await tick();
    document.getElementById('mny-ledger')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  /** The row the address points at (`#bolo-<id>`): marked, and scrolled to. */
  let markedId = $state<string | null>(null);
  let focusInvoiceId = $state<string | null>(null);

  // «all» and «in progress» read the chosen season; owed, overdue and to
  // invoice are debts and read every season, so a chip counts exactly what
  // its figure says.
  function ledgerSource(f: LedgerFilter): MoneyBolo[] {
    return (f === 'all' || f === 'in_progress' ? seasonBolos : bolos).filter((b) => inLedgerProject(b.project_id));
  }
  let filterCounts = $derived(
    Object.fromEntries(
      LEDGER_FILTERS.map((f) => [f, ledgerSource(f).filter((b) => matchesLedgerFilter(moneyOf(b), f)).length]),
    ) as Record<LedgerFilter, number>,
  );
  let ledgerRows = $derived(
    ledgerSource(filter)
      .filter((b) => matchesLedgerFilter(moneyOf(b), filter))
      .sort((a, c) => (a.first_performed_at ?? '9999').localeCompare(c.first_performed_at ?? '9999')),
  );
  type LedgerGroup = {
    projectId: string;
    name: string;
    accent: string;
    slug: string;
    icon: string | null;
    markMode: string | null;
    markUrl: string | null;
    markStyle: string | null;
    initials: string | null;
    workspaceId: string;
    rows: MoneyBolo[];
  };
  let projectMetaById = $derived(
    new Map(($projectsQuery.data?.items ?? []).map((p) => [p.id, p])),
  );
  let ledgerGroups = $derived.by<LedgerGroup[]>(() => {
    const map = new Map<string, LedgerGroup>();
    for (const b of ledgerRows) {
      const key = b.project?.id ?? b.project_id;
      const meta = projectMetaById.get(key);
      const slug = meta?.slug ?? b.project?.slug ?? '';
      const group =
        map.get(key) ??
        {
          projectId: key,
          name: b.project?.name ?? meta?.name ?? DASH,
          accent: accentVarFor({ slug: slug || null, accent: meta?.accent ?? b.project?.accent ?? null }),
          slug,
          icon: meta?.icon ?? b.project?.icon ?? null,
          markMode: meta?.mark_mode ?? b.project?.mark_mode ?? null,
          markUrl: meta?.mark_url ?? b.project?.mark_url ?? null,
          markStyle: meta?.mark_style ?? b.project?.mark_style ?? null,
          initials: meta?.initials ?? null,
          workspaceId: b.project?.workspace_id ?? meta?.workspace_id ?? '',
          rows: [],
        };
      group.rows.push(b);
      map.set(key, group);
    }
    return [...map.values()];
  });
  /* One precision per table (review m4): «1.200,00» beside «148,35», never «1.200». */
  let bookMoney = $derived(
    moneyColumn(ledgerGroups.flatMap((g) => g.rows.flatMap((b) => { const m = moneyOf(b); return [boloDealAmount(b), m.collected, m.owed]; }))),
  );
  /** Group by obra only when there is more than one: with one, the group is noise. */
  let grouped = $derived(ledgerGroups.length > 1);
  const FILTER_LABEL: Record<LedgerFilter, string> = {
    all: 'books.filter_all',
    owed: 'books.filter_owed',
    overdue: 'books.filter_overdue',
    to_invoice: 'books.filter_to_invoice',
    in_progress: 'books.filter_in_progress',
  };

  // The book is not in calm: a door to it (a figure, a row of «Pide
  // atención») leaves calm first, so it never opens onto nothing.
  async function showLedger(f: LedgerFilter) {
    ledgerProjectPick = null;
    calm.set(false);
    filter = f;
    tabPick = 'bolos';
    await tick();
    document.getElementById('mny-ledger')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // «Emitir» (K2): the sheet with the invoice as it will go out.
  let issueOpen = $state(false);
  let issueId = $state<string | null>(null);
  function openIssueSheet(id: string) {
    issueId = id;
    issueOpen = true;
  }
  // The company's fiscal data, from the notice on top: a sheet over Cuentas.
  let issuerSheetOpen = $state(false);
  let issuerSheetId = $state<string | null>(null);
  let issuerSheetName = $state<string | null>(null);
  function openIssuerSheet(n: Pick<IssuerNotice, 'id' | 'name'>) {
    issuerSheetId = n.id;
    issuerSheetName = n.name;
    issuerSheetOpen = true;
  }
  // ONE notice for every space that lacks them (Marco, 29-11: two ambers in a
  // row with «Todo»). «Ahora no» sets them aside for this person, kept in
  // their `help_seen` row; each draft still says what it lacks and «Emitir»
  // completes it, so nothing is lost by not shouting it on top.
  void ensureHelp();
  let issuerNoticeList = $derived(
    help.settled || help.ready
      ? issuerNotices(
          billingSpaces,
          issuerById,
          new Set(invoiceList.map((r) => r.bolo.project?.workspace_id).filter((id): id is string => !!id)),
          (id) => hasSeen(help.seen, issuerNoticeKey(id)),
        )
      : [],
  );
  let issuerToEdit = $derived(issuerNoticeList.filter((n) => n.canEdit));
  let issuerNoticeText = $derived.by(() => {
    const list = issuerNoticeList;
    if (list.length === 0) return '';
    const fields = (n: IssuerNotice) =>
      // All five missing is «none on file»: the sheet asks for them; naming five is noise.
      n.missing.length > 0 && n.missing.length < REQUIRED_FISCAL.length
        ? new Intl.ListFormat(LOCALE_TAG[locale], { type: 'conjunction' }).format(n.missing.map((f) => t(`proforma.field_${f}`, locale)))
        : '';
    if (list.length === 1) {
      const what = fields(list[0]);
      return what ? t('books.fiscal_notice_fields', locale, { fields: what }) : t('books.fiscal_notice', locale);
    }
    const spaces = list.map((n) => (fields(n) ? `${n.name} (${fields(n)})` : n.name));
    return t('books.fiscal_notice_named', locale, { space: new Intl.ListFormat(LOCALE_TAG[locale], { type: 'conjunction' }).format(spaces) });
  });
  /** Saved complete: on to the next space that lacks them, or close. */
  function nextIssuer() {
    const next = issuerToEdit.find((n) => n.id !== issuerSheetId);
    if (next) openIssuerSheet(next);
    else issuerSheetOpen = false;
  }
  function dismissIssuerNotice() {
    for (const n of issuerNoticeList) markHelpSeen(issuerNoticeKey(n.id));
    addToast({ tone: 'info', message: t('books.fiscal_notice_hidden', locale), duration: 8000 });
  }
  async function showDocument(invoiceId: string) {
    calm.set(false);
    tabPick = 'documents';
    focusInvoiceId = invoiceId;
    await tick();
    document.getElementById('mny-ledger')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  /**
   * Bring one bolo into view: its season (a July overdue lives in last
   * season's ledger), the filter in «all», the Bolos tab, its row marked. With
   * `sheet`, its one sheet opens too (K7): the vistazo, over Cuentas. The
   * table waits for invoices too, so the scroll waits for its row.
   */
  let pendingFocus = $state<string | null>(null);
  function focusBolo(id: string, sheet: boolean) {
    // The address names a bolo: its company comes with it (ADR-349).
    const target = scopeBolos.find((b) => b.id === id);
    if (!target) return;
    const home = companies.find((c) => c.id === boloSpace(target, projectSpace));
    if (home && home.id !== activeCompany?.id) companyAsk = home.slug;
    ledgerProjectPick = null;
    calm.set(false);
    const s = boloSeason(target, today, seasonStarts());
    pickedSeason = s === currentSeason ? null : s;
    filter = 'all';
    tabPick = 'bolos';
    markedId = id;
    pendingFocus = id;
    if (sheet) openBolo(target);
  }
  $effect(() => {
    const id = pendingFocus;
    if (!id || !documentsReady) return;
    void tick().then(() => {
      const row = document.getElementById(`bolo-${id}`);
      if (!row) return;
      row.scrollIntoView({ block: 'center' });
      pendingFocus = null;
    });
  });
  /** A click anywhere on the row opens the bolo's sheet; its own buttons keep theirs. */
  function rowClick(event: MouseEvent, b: MoneyBolo) {
    if ((event.target as HTMLElement).closest('button, a, input, select')) return;
    openBolo(b);
  }

  function shortDay(day: string): string {
    return formatDay(day, { locale: localeTag });
  }
  // The ledger leaves the amber to the notice or «Me deben» (S1).
  function collectLabel(b: MoneyBolo, m: BoloMoney): { tone: 'neutral' | 'faint'; label: string } | null {
    if (m.overdue) return { tone: 'neutral', label: t('books.pill_overdue', locale, { n: m.daysLate }) };
    if (m.invoiceWhy) return { tone: 'neutral', label: t('books.filter_to_invoice', locale).toLowerCase() };
    // A deal whose status already says «paid» needs no second «collected».
    if (m.collect === 'full') return b.status === 'paid' ? null : { tone: 'neutral', label: t('books.collected', locale) };
    // Owed and not late yet: when it is expected says more than «unpaid».
    const expected = m.owed > 0 && m.aging?.expectedOn ? shortDay(m.aging.expectedOn) : null;
    if (m.collect === 'partial') return { tone: 'faint', label: expected ? t('books.pill_partial_expected', locale, { date: expected }) : t('books.pill_partial', locale) };
    // Nothing owed yet (no issued document, or the deal is not confirmed): not a debt, no pill.
    if (m.collect === 'unpaid' && m.owed === 0) return null;
    if (m.collect === 'unpaid') return { tone: 'faint', label: expected ? t('books.pill_expected', locale, { date: expected }) : t('books.pill_unpaid', locale) };
    return null;
  }

  // ── States ────────────────────────────────────────────────────────────
  let indexes = $derived([$workspacesQuery, $projectsQuery, $linesQuery].map((q) => ({
    isPending: q.isPending, isError: q.isError, refetch: q.refetch,
  })));
  let scopeFailed = $derived(indexes.some((q) => q.isError));
  let scopeLoading = $derived(indexes.some((q) => q.isPending) || scopeUnresolved);
  // Read every status in one pass so TanStack tracks every transition.
  let feeds = $derived({
    bolos: { status: $bolosQuery.status, key: 'books.err_bolos', retry: $bolosQuery.refetch },
    invoices: { status: $invoicesQuery.status, key: 'books.err_invoices', retry: $invoicesQuery.refetch },
    expenses: { status: $expensesQuery.status, key: 'books.err_expenses', retry: $expensesQuery.refetch },
    income: { status: $incomesQuery.status, key: 'books.err_income', retry: $incomesQuery.refetch },
  });
  let baseLoading = $derived(scopeLoading || feeds.bolos.status === 'pending');
  let documentsLoading = $derived(baseLoading || feeds.invoices.status === 'pending');
  let expensesLoading = $derived(baseLoading || feeds.expenses.status === 'pending');
  let incomeLoading = $derived(scopeLoading || (incomeSpaceIds.length > 0 && feeds.income.status === 'pending'));
  let loading = $derived(documentsLoading || expensesLoading || incomeLoading);
  let busy = $derived(!noAccess && !scopeFailed && ($accessQuery.isPending || loading));
  let bolosError = $derived(feeds.bolos.status === 'error');
  let invoicesError = $derived(feeds.invoices.status === 'error');
  let expensesError = $derived(feeds.expenses.status === 'error');
  let resultFailures = $derived(Object.values(feeds).filter((f) => f.status === 'error'));
  let resultReady = $derived(!loading && !scopeFailed && resultFailures.length === 0);
  let documentsReady = $derived(!noAccess && !scopeFailed && !documentsLoading && !bolosError && !invoicesError);
  const fiscalUrgent = urgentClaim(() => documentsReady && issuerNoticeList.some((n) => n.urgent) ? 0 : null);
  const overdueUrgent = urgentClaim(() => documentsReady && owedLate.length ? -owedList[0].money.daysLate : null);
  let currencies = $derived([...new Set(bolos.map((b) => b.fee_currency ?? 'EUR'))].sort());
  /** With more than one currency every amount carries its code: a column of numbers invites summing. */
  let capped = $derived(
    ($bolosQuery.data?.items.length ?? 0) >= BOLOS_CAP || ($invoicesQuery.data?.items.length ?? 0) >= INVOICES_CAP,
  );
  let expenseTotals = $derived(totalsByCurrency(ledgerExpenses, (e) => e.currency, (e) => Number(e.amount)));
  let seasonEmpty = $derived(resultReady && frontEmpty({ bolos, expenses, incomes }));

  // ── Fee editor (ADR-043) — writes the bolo fee ────────────────────────
  let feeOpen = $state(false);
  let feeEditing = $state<MoneyBolo | null>(null);
  let fAmount = $state('');
  let fCurrency = $state('EUR');
  /** «Hacer factura» on a bolo without its fee: the fee first, then the invoice. */
  let feeThenInvoice = $state(false);
  /** 236: the deal of the bolo (fixed, door or hybrid) and its merch, typed in the same dialog. */
  let fDeal = $state<DealDraft>(dealDraftOf({}, (n) => String(n)));
  function invoiceOrFee(b: MoneyBolo) {
    const amount = boloDealAmount(b);
    if (amount !== null && amount > 0) return openInvoice(b);
    openFee(b);
    feeThenInvoice = true;
  }
  function openFee(b: MoneyBolo) {
    feeThenInvoice = false;
    feeEditing = b;
    fAmount = b.fee_amount === null ? '' : fmtMoney(Number(b.fee_amount), locale);
    fCurrency = b.fee_currency ?? 'EUR';
    fDeal = dealDraftOf(b, (n) => fmtMoney(n, locale));
    feeOpen = true;
  }
  const feeMutation = createMutation({
    mutationFn: async (input: { id: string; fee_amount: number | null; fee_currency: string; deal: DealPatch }) => {
      const body = await mutateJSON<{ bolo?: unknown }>('PATCH', `/api/money/bolos/${input.id}`, {
        fee_amount: input.fee_amount,
        fee_currency: input.fee_currency,
        deal: input.deal,
      });
      if (!body?.bolo) throw new Error(t('books.unexpected_response', locale));
      return body.bolo as Partial<MoneyBolo>;
    },
    onSuccess: async (saved, input) => {
      const merged = feeEditing ? ({ ...feeEditing, ...saved, fee_amount: input.fee_amount, fee_currency: input.fee_currency } as MoneyBolo) : null;
      const amount = merged ? boloDealAmount(merged) : null;
      const next = feeThenInvoice && amount !== null && amount > 0 ? merged : null;
      feeOpen = false;
      feeEditing = null;
      feeThenInvoice = false;
      await queryClient.invalidateQueries({ queryKey: ['money-bolos'] });
      if (next) openInvoice(bolos.find((b) => b.id === next.id) ?? next);
    },
    onError: (err) => addToast({ tone: 'danger', title: t('books.fee_not_saved', locale), message: t('books.try_again', locale, { error: err instanceof Error ? err.message : t('perf.unexpected', locale) }) }),
  });
  // ADR-139 p7: each dialog below checks itself and says what is wrong
  // under the field, never as a toast; ⌘↵ and Enter submit its form.
  const formErrors = new FormErrors();
  function saveFee() {
    if (!feeEditing || $feeMutation.isPending) return;
    formErrors.clear();
    const amount = parseAmountInput(fAmount);
    if (fAmount.trim() && (amount === null || amount < 0)) {
      formErrors.set('fee-amount', t('books.fee_invalid', locale));
      return void formErrors.focusFirst();
    }
    // 236: the deal goes with the fee, checked as the base will check it.
    const num = (raw: string) => (raw.trim() ? (parseAmountInput(raw) ?? Number.NaN) : null);
    const door = fDeal.type !== 'fixed';
    const deal: DealPatch = {
      deal_type: fDeal.type,
      box_office_basis: fDeal.basis,
      box_office_split_pct: door ? num(fDeal.pct) : null,
      box_office_threshold: fDeal.type === 'hybrid' ? num(fDeal.threshold) : null,
      box_office_gross: door ? num(fDeal.gross) : null,
      box_office_deductions: door && fDeal.basis === 'net' ? num(fDeal.deductions) : null,
      merch_amount: num(fDeal.merch),
    };
    const fieldOf: Partial<Record<keyof DealPatch, string>> = {
      box_office_split_pct: 'deal-pct',
      box_office_threshold: 'deal-threshold',
      box_office_gross: 'deal-gross',
      box_office_deductions: 'deal-deductions',
      merch_amount: 'deal-merch',
    };
    const issues = dealPatchIssues(deal);
    for (const issue of issues) {
      const id = fieldOf[issue.field];
      if (id) formErrors.set(id, t(issue.issue === 'split_range' ? 'deal.pct_invalid' : 'books.fee_invalid', locale));
    }
    if (issues.length > 0) return void formErrors.focusFirst();
    $feeMutation.mutate({ id: feeEditing.id, fee_amount: amount, fee_currency: fCurrency, deal });
  }

  // ── Record payment — anchored to the deal's fee (ADR-086 D3) ───────────
  let payOpen = $state(false);
  let payBolo = $state<MoneyBolo | null>(null);
  let payAmount = $state('');
  let payReceivedOn = $state('');
  let payMethod = $state<string>('transfer');
  let payCounterparty = $state('');
  let payCategory = $state('');
  let payReference = $state('');
  // Stable per dialog-open, so a double-submit (two clicks before the button
  // disables) or a two-tab race carries the SAME key — create_payment dedups on
  // it (unique index + ON CONFLICT), preventing a duplicated, over-counted
  // payment. Fresh key each time openPay runs = each intended payment is new.
  let payIdempotencyKey = $state('');
  // With an issued document the payment goes against it, for what it still
  // lacks WITH taxes (ADR-123); without one, against the bolo's fee.
  let payInvoiceId = $state<string | null>(null);
  function openPay(b: MoneyBolo) {
    payBolo = b;
    const proposal = paymentProposal(b, moneyOf(b));
    payInvoiceId = proposal.invoiceId;
    payAmount = proposal.amount ? fmtMoney(proposal.amount, locale) : '';
    payReceivedOn = localDayISO();
    payMethod = 'transfer';
    payCounterparty = proposal.counterparty;
    payCategory = '';
    payReference = '';
    payIdempotencyKey = crypto.randomUUID();
    formErrors.clear();
    payOpen = true;
  }
  function submitPay() {
    if ($payMutation.isPending) return;
    formErrors.clear();
    const amount = parseAmountInput(payAmount);
    if (amount === null || amount <= 0) formErrors.set('pay-amount', t('books.amount_gt_zero', locale));
    if (amount === null || formErrors.any) return void formErrors.focusFirst();
    $payMutation.mutate(amount);
  }
  const payMutation = createMutation({
    mutationFn: async (amount: number) => {
      const body = await mutateJSON<{ payment?: unknown }>('POST', '/api/payments', {
        amount,
        received_on: payReceivedOn || localDayISO(),
        method: payMethod,
        ...(payInvoiceId ? { invoice_id: payInvoiceId } : { bolo_id: payBolo!.id }),
        counterparty: payCounterparty.trim() || null,
        category: payCategory.trim() || null,
        reference: payReference.trim() || null,
        idempotency_key: payIdempotencyKey,
      });
      if (!body?.payment) throw new Error(t('books.unexpected_response', locale));
      return body.payment;
    },
    onSuccess: (payment) => {
      payOpen = false;
      payBolo = null;
      void queryClient.invalidateQueries({ queryKey: ['money-bolos'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      // The bolo's history reads its own payments (tarea 120).
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      const id = (payment as { id?: string } | null)?.id;
      toastCreated({
        locale,
        message: t(payInvoiceId ? 'books.payment_recorded_doc' : 'books.payment_recorded_fee', locale),
        undo: id
          ? async () => {
              await mutateJSON('DELETE', `/api/payments/${id}`);
              await queryClient.invalidateQueries({ queryKey: ['money-bolos'] });
              await queryClient.invalidateQueries({ queryKey: ['invoices'] });
              await queryClient.invalidateQueries({ queryKey: ['payments'] });
            }
          : undefined,
      });
    },
    onError: (err) => addToast({ tone: 'danger', title: t('books.payment_not_recorded', locale), message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  // ── Recordar (K7, M3): the reminder to the payer, written for you ───────
  // Zerø Tour has no mailbox of its own here: the text is proposed, then copied or
  // opened in the mail app, or taken to the bolo's conversation.
  let remindOpen = $state(false);
  let remindBolo = $state<MoneyBolo | null>(null);
  let remindText = $state('');
  let remindSubject = $state('');
  function openRemind(b: MoneyBolo) {
    const m = moneyOf(b);
    const doc = m.doc;
    remindBolo = b;
    const voice = tradeFor(b.project?.workspace_id);
    const venue = b.venue_name ?? b.city ?? '';
    const what = b.first_performed_at
      ? t(b.function_count > 1 ? 'books.remind_what_many' : 'books.remind_what', locale, { date: dayLabel(b.first_performed_at), venue }, voice)
      : venue;
    const vars = {
      number: doc?.number ?? '',
      total: fmtAmount(Number(doc?.total ?? m.owed), m.currency),
      owed: fmtAmount(m.owed, m.currency),
      what,
      date: m.aging?.expectedOn ? dayLabel(m.aging.expectedOn) : '',
    };
    remindSubject = t('books.remind_subject', locale, { number: doc?.number ?? '' });
    remindText = t(remindKey(m), locale, vars);
    remindOpen = true;
  }
  let remindMailto = $derived(
    `mailto:?subject=${encodeURIComponent(remindSubject)}&body=${encodeURIComponent(remindText)}`,
  );
  async function copyRemind() {
    try {
      await navigator.clipboard.writeText(remindText);
      addToast({ tone: 'success', message: t('books.remind_copied', locale) });
    } catch {
      addToast({ tone: 'danger', message: t('books.remind_copy_failed', locale) });
    }
  }

  // ── Invoice creation (ADR-050) — doc_type driven by workspace mode ─────
  let invOpen = $state(false);
  let invBolo = $state<MoneyBolo | null>(null);
  let iVat = $state('');
  let iIrpf = $state('');
  let iDueOn = $state('');
  let iExpectedOn = $state('');
  let iPaymentCondition = $state('');
  let iPayerId = $state('');
  let availablePayers = $derived(
    invBolo?.project ? payers.filter((payer) => payer.workspace_id === invBolo?.project?.workspace_id) : [],
  );
  /** A chosen payer without fiscal data: a factura from it cannot be issued yet. */
  let invPayerNoFiscal = $derived(availablePayers.find((payer) => payer.id === iPayerId)?.has_fiscal_identity === false);
  let invDocType = $derived(invBolo ? (boloMode(invBolo) === 'interno' ? 'proforma' : 'factura') : 'factura');
  /**
   * The rates of the space's latest document, as a starting point: a company
   * that bills town halls types 21 and 15 every time otherwise.
   */
  function lastRates(b: MoneyBolo): { vat: string; irpf: string } {
    const last = invoices
      .filter((inv) => inv.workspace_id === b.project?.workspace_id && inv.status !== 'cancelled' && inv.tax_lines.length > 0)
      .sort((x, y) => (y.issued_on ?? '').localeCompare(x.issued_on ?? ''))[0];
    const rate = (kind: 'add' | 'withhold') => last?.tax_lines.find((l) => l.kind === kind)?.rate_pct;
    const display = (n: number | null | undefined) => n == null ? '' : fmtMoney(n, locale);
    return { vat: display(rate('add')), irpf: display(rate('withhold')) };
  }
  function openInvoice(b: MoneyBolo) {
    invBolo = b;
    const rates = lastRates(b);
    iVat = rates.vat;
    iIrpf = rates.irpf;
    iDueOn = '';
    iExpectedOn = '';
    iPaymentCondition = '';
    // 236: the deal's promoter pays by default (the RPC defaults to it too).
    iPayerId = b.promoter_organization_id ?? '';
    formErrors.clear();
    invOpen = true;
  }
  function pctOrNull(raw: unknown): number | null {
    const s = String(raw ?? '').trim();
    if (s === '') return null;
    return parseAmountInput(s) ?? NaN;
  }
  let invTotal = $derived(
    applyTaxLines((invBolo ? boloDealAmount(invBolo) : null) ?? 0, esTaxLines(pctOrNull(iVat), pctOrNull(iIrpf))),
  );
  const createInvoice = createMutation({
    mutationFn: async () => {
      const body = await mutateJSON<{ invoice?: unknown }>('POST', '/api/invoices', {
        bolo_id: invBolo!.id,
        // ES preset → generic tax lines; the model stays country-agnostic (grill).
        tax_lines: esTaxLines(pctOrNull(iVat), pctOrNull(iIrpf)),
        country: invBolo!.country ?? null,
        due_on: iDueOn || null,
        expected_on: iExpectedOn || null,
        payment_condition: iPaymentCondition.trim() || null,
        payer_organization_id: iPayerId || null,
        doc_type: invDocType,
      });
      if (!body?.invoice) throw new Error(t('books.unexpected_response', locale));
      return body.invoice;
    },
    onSuccess: (invoice) => {
      invOpen = false;
      invBolo = null;
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      const id = (invoice as { id?: string } | null)?.id;
      // Straight on to «Emitir» (ADR-295): the draft as it will go out, and
      // what it still lacks, completed there.
      if (id) openIssueSheet(id);
      toastCreated({
        locale,
        message: t(invDocType === 'proforma' ? 'books.draft_proforma_created' : 'books.draft_invoice_created', locale),
        // A draft is discarded with the same DELETE the row's «Descartar» uses.
        undo: id
          ? async () => {
              // «Emitir» open on it closes: there is nothing left to issue (review m3).
              if (issueId === id) issueOpen = false;
              await mutateJSON('DELETE', `/api/invoices/${id}`);
              await queryClient.invalidateQueries({ queryKey: ['invoices'] });
            }
          : undefined,
      });
    },
    onError: (err) => addToast({ tone: 'danger', title: t('books.doc_not_created', locale), message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });
  function submitInvoice() {
    if ($createInvoice.isPending) return;
    formErrors.clear();
    const bad = (p: number | null) => p !== null && (Number.isNaN(p) || p < 0 || p > 100);
    if (bad(pctOrNull(iVat))) formErrors.set('inv-vat', t('books.vat_irpf_invalid', locale));
    if (bad(pctOrNull(iIrpf))) formErrors.set('inv-irpf', t('books.vat_irpf_invalid', locale));
    if (formErrors.any) return void formErrors.focusFirst();
    $createInvoice.mutate();
  }

  // ── Add expense (money out) — anchored to a deal or a line (ADR-087) ────
  // The dialog is the shell's (163): the anchors are the scope's, as here.
  const creation = useCreation();
  function openExpense(b?: MoneyBolo) {
    creation.openExpense({ anchor: b ? `bolo:${b.id}` : undefined, currency: b?.fee_currency ?? currencies[0] ?? 'EUR' });
  }

  // ── Se debe al equipo (79, ADR-170): advances not yet given back ──────
  let owed = $derived(owedToTeam(ledgerExpenses));
  // What «Se debe al equipo» already lists is not listed again below it (A5).
  let owedIds = $derived(new Set(owed.flatMap((o) => o.items.map((e) => e.id))));
  let otherExpenses = $derived(ledgerExpenses.filter((e) => !owedIds.has(e.id)));
  const setReimbursed = createMutation({
    mutationFn: ({ id, reimbursed }: { id: string; reimbursed: boolean }) =>
      mutateJSON('POST', `/api/expenses/${id}/reimbursed`, { reimbursed }),
    onSuccess: (_body, { id, reimbursed }) => {
      void queryClient.invalidateQueries({ queryKey: ['expenses'] });
      if (!reimbursed) return;
      addToast({
        tone: 'success',
        message: t('books.reimbursed_done', locale),
        action: {
          label: t('ui.undo', locale),
          run: () => $setReimbursed.mutate({ id, reimbursed: false }),
        },
      });
    },
    onError: (err) =>
      addToast({
        tone: 'danger',
        title: t('books.reimbursed_not_saved', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      }),
  });

  // ── «Pagado» (K5): everything owed to one person, given back at once ──
  // Each advance is marked returned today, one write each: one can fail (no
  // edit:money in its project) while the others are saved. The card refreshes
  // either way, and «Deshacer» unmarks only what was marked (review 3).
  async function markAll(ids: readonly string[], reimbursed: boolean) {
    try {
      return await settleAll(ids, (id) => mutateJSON('POST', `/api/expenses/${id}/reimbursed`, { reimbursed }));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['expenses'] });
    }
  }
  let payingPerson = $state<string | null>(null);
  async function undoPaid(ids: string[]) {
    const { failed } = await markAll(ids, false);
    if (failed.length > 0) addToast({ tone: 'danger', title: t('books.reimbursed_not_saved', locale), message: t('books.debt_undo_partial', locale, { n: failed.length }) });
  }
  async function payPerson(d: TeamDebt) {
    if (payingPerson) return;
    payingPerson = d.personId;
    try {
      const { saved, failed } = await markAll(d.advances.map((e) => e.id), true);
      const name = d.name ?? t('books.owed_someone', locale);
      const undo = saved.length > 0 ? { label: t('ui.undo', locale), run: () => void undoPaid(saved) } : undefined;
      if (failed.length === 0) {
        addToast({
          tone: 'success',
          message: t('books.debt_paid', locale, { name, amount: d.totals.map(([c, n]) => fmtAmount(n, c)).join(' · ') }),
          action: undo,
        });
      } else {
        addToast({
          tone: 'danger',
          title: t('books.reimbursed_not_saved', locale),
          message: t('books.debt_paid_partial', locale, { name, saved: saved.length, n: d.advances.length }),
          action: undo,
        });
      }
    } finally {
      payingPerson = null;
    }
  }

  // ── New deal — a bolo by hand (ADR-087), the shell's dialog (163) ───────
  function openDeal(projectId?: string) {
    // With several companies, a new deal starts in the one on screen.
    const here = (p: { workspaceId: string }) => !activeCompany || p.workspaceId === activeCompany.id;
    const start = projectId ?? scope.projects.find(here)?.id ?? (companies.length > 1 ? projectIndex.find(here)?.id : null) ?? null;
    creation.openDeal({ projectId: start, currency: currencies[0] ?? 'EUR' });
  }

  // ── El trimestre para la gestoría (ADR-168) ─────────────────────────────
  // Facturas emitidas y cobros del trimestre elegido, de la compañía en
  // pantalla y de nadie más (ADR-349, bloque 6: un CSV, un NIF), en un CSV
  // (`$lib/quarter-export`). Se pide al pulsar, no antes: no es algo que la
  // lente pinte.
  let quarterOpen = $state(false);
  let quarterPick = $state('');
  let quarterBusy = $state(false);
  let quarterOptions = $derived(
    recentQuarters(localDayISO(today)).map((qq) => ({
      value: quarterKey(qq),
      label: t('books.quarter_label', locale, { q: qq.q, year: qq.year }),
    })),
  );
  function openQuarter() {
    quarterPick = quarterKey(defaultQuarter(localDayISO(today)));
    quarterOpen = true;
  }
  async function downloadQuarter() {
    const picked = parseQuarterKey(quarterPick);
    // Without a company there is nothing to export: an empty filter would read every space.
    const ids = companyFeedIds(filterIds, activeCompany?.id, projectSpace);
    if (!picked || !ids || quarterBusy) return;
    quarterBusy = true;
    try {
      const params = feedParams(ids, { year: String(picked.year), q: String(picked.q) });
      const data = await fetchJSON<QuarterData & { capped?: boolean }>(`/api/money/quarter?${params}`);
      const csv = quarterCsv(data, {
        headers: QUARTER_COLUMNS.map((c) => t(`books.csv_${c}`, locale)),
        invoice: t('books.csv_row_invoice', locale),
        payment: t('books.csv_row_payment', locale),
        exempt: t('books.exempt', locale),
        reverseCharge: t('books.csv_reverse_charge', locale),
        rectificativa: t('books.csv_row_rectificativa', locale),
        replaced: t('books.csv_row_replaced', locale),
        mode: { difference: t('invoice_doc.mode_difference', locale), substitution: t('invoice_doc.mode_substitution', locale) },
        state: {
          paid: t('books.csv_state_paid', locale),
          partial: t('books.csv_state_partial', locale),
          pending: t('books.csv_state_pending', locale),
          cancelled: t('books.csv_state_cancelled', locale),
          credit: t('books.csv_state_credit', locale),
        },
      });
      const href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = href;
      // Two companies' quarters must not overwrite each other in Downloads.
      a.download = companies.length > 1 && activeCompany ? `${activeCompany.slug}-${quarterFileName(picked)}` : quarterFileName(picked);
      a.click();
      URL.revokeObjectURL(href);
      quarterOpen = false;
      const n = data.invoices.length + data.payments.length;
      addToast({
        tone: data.capped ? 'warning' : 'success',
        message: data.capped
          ? t('books.quarter_capped', locale)
          : n === 0
            ? t('books.quarter_empty', locale)
            : t('books.quarter_done', locale, { invoices: data.invoices.length, payments: data.payments.length }),
      });
    } catch (err) {
      addToast({ tone: 'danger', title: t('books.quarter_failed', locale), message: err instanceof Error ? err.message : t('perf.unexpected', locale) });
    } finally {
      quarterBusy = false;
    }
  }

  // ── Llegadas desde el alta y la ficha de una función (`_tasks.md § 36`) ──
  // `?new_bolo=<proyecto>` abre «New deal» con ese proyecto puesto (el ámbito
  // ya viene en `scope=`, que aplica el shell). Una vez, y el parámetro se
  // quita para que recargar no vuelva a abrirlo.
  let newBoloHandled = false;
  $effect(() => {
    const want = new URL(location.href).searchParams.get('new_bolo');
    if (!want || newBoloHandled || !projectIndex.some((p) => p.id === want)) return;
    newBoloHandled = true;
    openDeal(want);
    const url = new URL(location.href);
    url.searchParams.delete('new_bolo');
    replaceState(url, {});
  });
  // `#bolo-<id>` es el bolo: su fila marcada y su ficha abierta (K7). La fila
  // existe solo cuando el feed llega, así que el navegador no puede
  // desplazarse solo. Cada vez que la dirección cambia de bolo, también desde
  // el vistazo abierto aquí mismo (sus verbos traen `act=`): `page.url`.
  let lastHash = '';
  $effect(() => {
    const url = page.url;
    if (!$bolosQuery.isSuccess) return;
    const hash = url.hash;
    // From the address bar, not `page.url`: after the `replaceState` below,
    // `page.url` keeps the verb, and the next shallow navigation (the vistazo
    // opening or closing) would run it again, reopening «Emitir» on an
    // invoice just issued (ADR-295).
    const kind = new URL(location.href).searchParams.get('act');
    if (!hash.startsWith('#bolo-')) {
      lastHash = hash;
      return;
    }
    if (hash === lastHash && !kind) return;
    lastHash = hash;
    const id = hash.slice('#bolo-'.length);
    if (kind) {
      const next = new URL(url);
      next.searchParams.delete('act');
      replaceState(next, {});
      pendingAct = { id, kind };
    }
    // With a verb the dialog is the point; without one, the sheet.
    void untrack(() => focusBolo(id, !kind && !url.searchParams.has('peek')));
  });
  // `&act=<tipo>` (los verbos de «Falta» del vistazo del bolo) abre el diálogo
  // que resuelve ese «Pide atención», como su botón aquí. Una vez, con los
  // documentos dentro; si el bolo ya no pide eso, solo queda la tarjeta.
  let pendingAct = $state<{ id: string; kind: string } | null>(null);
  $effect(() => {
    const want = pendingAct;
    if (!want || !documentsReady) return;
    pendingAct = null;
    // «Apuntar cobro» under the bolo's history (tarea 120): the payment
    // dialog, whether or not the bolo is late.
    const target = bolos.find((b) => b.id === want.id);
    if (want.kind === 'pay' || want.kind === 'remind' || want.kind === 'invoice') {
      // Only if the bolo still asks for it: an old link or a stale sheet
      // must not make a second live invoice (review 7). Else, the sheet.
      if (!target) return;
      // A draft to issue: «Emitir», not a second invoice (K2).
      const draft = moneyOf(target).doc;
      if (want.kind === 'invoice' && draft?.status === 'draft') return void openIssueSheet(draft.id);
      if (!actFits(want.kind, moneyOf(target))) return void openBolo(target);
      if (want.kind === 'pay') openPay(target);
      else if (want.kind === 'remind') openRemind(target);
      else invoiceOrFee(target);
      return;
    }
    const item = attention.find((a) => a.bolo.id === want.id && a.kind === want.kind);
    if (!item) return;
    // Here the verb was already chosen: a late payment is recorded, not chased.
    if (item.kind === 'overdue') openPay(item.bolo);
    else act(item);
  });
</script>

{#snippet failed(key: string, retry: () => unknown)}
  <p class="load-fail" role="alert">
    <span>{t(key, locale)}</span>
    <Button size="xs" variant="secondary" onclick={() => void retry()}>{t('ui.retry', locale)}</Button>
  </p>
{/snippet}

<!-- The dashboards' one skeleton (base.css `.ghost-line`): lines a line high. -->
{#snippet ghost(n: number)}
  <div class="mny__ghost" aria-hidden="true">
    {#each Array(n) as _, i (i)}<span class="ghost-line" style:inline-size="{70 - (i % 3) * 15}%">&nbsp;</span>{/each}
  </div>
{/snippet}

<svelte:head>
  <title>{docTitle(t('lens.money', locale))}</title>
</svelte:head>

<section class="mny" class:mny--calm={calm.on} aria-busy={busy}>
  <LensHeader help={noAccess ? undefined : 'books'}>
    {#snippet title()}<LensTitle text={t('lens.money', locale)} />{/snippet}
    {#snippet tools()}
      <!-- The section's act at the end of the title row, as Conversations' «Añadir» (tarea 131). -->
      {#if !noAccess}
        <Button size="s" variant="secondary" onclick={() => openDeal()} disabled={projectIndex.length === 0}>+ {t('books.new_deal', locale)}</Button>
      {/if}
    {/snippet}
    {#snippet sub()}
      {#if !noAccess}
        <!-- One child, so the sub line's «·» separators stay out of it (as Desk's «+ Tarea»). -->
        <span class="mny__subrow">
          <!-- ONE SELECTOR, ONE SEASON (ADR-145, fase 2): «Temporada 26-27 ▾»,
               the native list, instead of every season in a row and the one
               obra after them, which read as noise. One way to write a season,
               the «26-27» of the figure and of Desk: «sept 26» read as a day. -->
          <span class="mny__subleft">
            {#if seasons.length > 1}
              <label class="mny__seasons">
                <span class="visually-hidden">{t('books.season_pick', locale)}</span>
                <select
                  class="mny__season"
                  value={season}
                  title={seasonSpan(season)}
                  onchange={(e) => {
                    const s = Number(e.currentTarget.value);
                    pickedSeason = s === currentSeason ? null : s;
                  }}
                >
                  {#each seasons as s (s)}
                    <option value={s}>{t('books.season_sub', locale, { season: seasonLabel(s, startMonth) })}</option>
                  {/each}
                </select>
                <svg class="status-caret" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>
              </label>
            {:else}
              <span>{t('books.season_sub', locale, { season: seasonLabel(season, startMonth) })}</span>
            {/if}
          </span>
          <Button size="xs" variant="quiet" onclick={openQuarter} disabled={!activeCompany}>{t('books.quarter_export', locale)}</Button>
        </span>
      {/if}
    {/snippet}
  </LensHeader>

  <!-- 0 · La compañía y su NIF (ADR-349, bloque 6): de quién son estas cuentas, siempre a la vista. -->
  {#if !noAccess && !scopeFailed}
    <CompanyBar
      companies={barCompanies}
      activeId={activeCompany?.id ?? null}
      onpick={pickCompany}
      onfill={(c) => openIssuerSheet({ id: c.id, name: spaceName(c.name) })}
    />
    <!-- With several companies, said once and in words: these figures are one company's. -->
    {#if companies.length > 1 && activeCompany}
      <p class="mny__only" data-testid="books-company-only">{t('books.company_only', locale, { name: spaceName(activeCompany.name) })}</p>
    {/if}
  {/if}

  {#if !noAccess}
    <FirstVisitCard
      section="books"
      steps={['books-figs', 'books-att', 'books-ledger']}
      note={$lensesAdminQuery.data ? t('help.card.books_admin', locale) : null}
    />
  {/if}

  {#if noAccess}
    <p class="empty-line" data-testid="money-no-access">{t('books.no_access', locale)}</p>
  {:else}

    <!-- Before anyone tries to issue (ADR-295): the company's fiscal data
         missing, said on top, with the way to complete it here. Amber while
         something waits to be invoiced; else in ink. -->
    {#if documentsReady && issuerNoticeList.length > 0}
      <section class="fiscal-notice" class:fiscal-notice--urgent={fiscalUrgent.holds} data-testid="books-fiscal-notice" aria-live="polite">
        <p class="fiscal-notice__text">
          {issuerNoticeText}{#if issuerToEdit.length === 0}<span class="fiscal-notice__who">{` ${t('books.fiscal_notice_admin', locale)}`}</span>{/if}
        </p>
        <span class="fiscal-notice__acts">
          <Button size="xs" variant="quiet" onclick={dismissIssuerNotice}>{t('books.fiscal_notice_dismiss', locale)}</Button>
          {#if issuerToEdit.length > 0}
            <Button size="xs" variant="secondary" onclick={() => openIssuerSheet(issuerToEdit[0])}>{t('books.fiscal_notice_act', locale)}</Button>
          {/if}
        </span>
      </section>
    {/if}

    {#if scopeFailed}
      {@render failed('books.err_scope', () => indexes.filter((q) => q.isError).forEach((q) => void q.refetch()))}
    {:else if bolosError}
      {#each resultFailures as { retry, key } (key)}
        {@render failed(key, () => retry())}
      {/each}
    {:else}
      <!-- 1 · Las cuatro preguntas (K1, ADR-259): Me deben · Tengo que facturar · Debo · Ha quedado -->
      <!-- Under each figure, what it is for the taxman (ADR-349, bloque 6): the
           bank's with its VAT, the business' without, and what is left is
           not cash. Always there, in ink, at a label's size. -->
      {#snippet cardHead(title: string, count: number, jump: () => void)}
        <BlockHead {title}>
          <button
            type="button"
            class="card__jump"
            onclick={jump}
            aria-label={`${title} · ${t('books.card_see_all', locale, { n: count })}`}
          >›</button>
        </BlockHead>
      {/snippet}
      {#snippet cardFigure(rows: [string, number][], card: 'owed' | 'to_invoice' | 'debts' | 'result', note: string | null, ready: boolean)}
        {@const f = figure(rows)}
        <p class="card__num stat">{ready ? f.main : DASH}{#if ready && f.rest}<span class="card__rest">{` · ${f.rest}`}</span>{/if}</p>
        <p class="card__tax" data-testid={`books-tax-${card}`}>{t(TAX_WORD[card], locale)}</p>
        {#if ready && note}<p class="card__note">{note}</p>{/if}
      {/snippet}
      {#if seasonEmpty}
        <div class="mny__empty">
          <EmptyLine text={t('books.season_empty', locale, { season: seasonLabel(season, startMonth) })} />
        </div>
      {:else}
      <div class="cards" class:cards--calm={calm.on} aria-busy={loading} data-help-step="books-figs">
        <section class="card" class:card--active={owedList.length > 0} data-card="owed" aria-label={t('books.card_owed', locale)}>
          <div class="card__summary">
            {@render cardHead(t('books.card_owed', locale), owedList.length, () => showLedger('owed'))}
            {@render cardFigure(owedSums, 'owed', owedSums.length > 0 ? owedNote : null, documentsReady)}
          </div>
          <div class="card__detail">
            {#if documentsReady && (owedLate.length > 0 || owedList.length > 0 || (position[0] && position[0].inflow30 > 0))}
              <p class="card__sub">
                <!-- The one amber of the screen (S1): what is late. -->
                {#if owedLate.length > 0}<span class:card__urgent={overdueUrgent.holds}>{t('books.card_owed_late', locale, { amount: owedLate.map(([c, n]) => fmtAmount(n, c)).join(' · ') })}</span>{:else if owedList.length > 0}{t('books.fig_nothing_late', locale)}{/if}{#if position[0] && position[0].inflow30 > 0}{owedList.length > 0 ? ' · ' : ''}{t('books.card_inflow30', locale, { amount: fmtAmount(position[0].inflow30, position[0].currency) })}{/if}
              </p>
            {/if}
            {#if invoicesError}
              {@render failed('books.err_invoices', () => $invoicesQuery.refetch())}
            {:else if documentsLoading}
              {@render ghost(2)}
            {:else if owedList.length === 0}
              <p class="card__empty">{t('books.card_owed_none', locale)}</p>
            {:else}
              <ul class="card__rows" role="list">
                {#each owedList.slice(0, CARD_ROWS) as r (r.bolo.id)}
                  <li class="card__row">
                    <button type="button" class="card__what hit" onclick={() => openBolo(r.bolo)}>
                      <span class="card__who">{r.money.doc?.payer?.name ?? r.bolo.venue_name ?? r.bolo.project?.name ?? DASH}</span>
                      <span class="card__why">{[r.money.doc?.number, owedWhy(r.money)].filter(Boolean).join(' · ')}</span>
                    </button>
                    <span class="card__amt">{fmtAmount(r.amount, r.money.currency)}</span>
                    <span class="card__acts">
                      <Button size="xs" variant="secondary" onclick={() => openPay(r.bolo)}>{t('books.paid_it', locale)}</Button>
                      <Button size="xs" variant="quiet" onclick={() => openRemind(r.bolo)}>{t('books.remind', locale)}</Button>
                    </span>
                  </li>
                {/each}
              </ul>
              {#if owedList.length > CARD_ROWS}
                <button type="button" class="card__more hit" onclick={() => showLedger('owed')}>{t('books.card_see_all', locale, { n: owedList.length })}</button>
              {/if}
            {/if}
          </div>
        </section>

        <section class="card" data-card="to_invoice" aria-label={t('books.card_to_invoice', locale)}>
          <div class="card__summary">
            {@render cardHead(t('books.card_to_invoice', locale), invoiceList.length, () => showLedger('to_invoice'))}
            {@render cardFigure(invoiceSums, 'to_invoice', null, documentsReady)}
          </div>
          <div class="card__detail">
            {#if invoicesError}
              {@render failed('books.err_invoices', () => $invoicesQuery.refetch())}
            {:else if documentsLoading}
              {@render ghost(2)}
            {:else if invoiceList.length === 0}
              <p class="card__empty">{t('books.card_to_invoice_none', locale)}</p>
            {:else}
              <ul class="card__rows" role="list">
                {#each invoiceList.slice(0, CARD_ROWS) as r (r.bolo.id)}
                  {@const verb = invoiceAct(r)}
                  <li class="card__row" data-why={r.why}>
                    <button type="button" class="card__what hit" onclick={() => openBolo(r.bolo)}>
                      <span class="card__who">{r.bolo.venue_name ?? r.bolo.city ?? r.bolo.project?.name ?? DASH}{#if r.bolo.city && r.bolo.venue_name}<span class="card__city">{` · ${r.bolo.city}`}</span>{/if}</span>
                      <span class="card__why" class:card__need={r.money.doc?.status === 'draft' && !!needOf(r.money.doc).what}>{lastDayWords(r)}</span>
                    </button>
                    <span class="card__amt">{fmtAmount(r.amount, r.money.currency)}</span>
                    <span class="card__acts"><Button size="xs" variant="secondary" onclick={verb.run}>{verb.label}</Button></span>
                  </li>
                {/each}
              </ul>
              {#if invoiceList.length > CARD_ROWS}
                <button type="button" class="card__more hit" onclick={() => showLedger('to_invoice')}>{t('books.card_see_all', locale, { n: invoiceList.length })}</button>
              {/if}
            {/if}
          </div>
        </section>

        {#if shows('books', 'debts', calm.on)}
        <section class="card" data-card="debts" aria-label={t('books.card_debts', locale)} data-testid="books-owed">
          <div class="card__summary">
            {@render cardHead(t('books.card_debts', locale), debts.length, showExpenses)}
            {@render cardFigure(debtSums, 'debts', null, !expensesLoading && !expensesError)}
          </div>
          <div class="card__detail">
            {#if expensesError}
              {@render failed('books.err_expenses', () => $expensesQuery.refetch())}
            {:else if expensesLoading}
              {@render ghost(2)}
            {:else if debts.length === 0}
              <p class="card__empty">{t('books.card_debts_none', locale)}</p>
            {:else}
              <ul class="card__rows" role="list">
                {#each debts.slice(0, CARD_ROWS) as d (d.personId)}
                  <li class="card__row">
                    <button type="button" class="card__what hit" onclick={showExpenses}>
                      <span class="card__who">{d.name ?? t('books.owed_someone', locale)}</span>
                      <span class="card__why">{t(d.advances.length === 1 ? 'books.card_debts_advances_one' : 'books.card_debts_advances_many', locale, { n: d.advances.length })}</span>
                    </button>
                    <span class="card__amt">{d.totals.map(([c, n]) => fmtAmount(n, c)).join(' · ')}</span>
                    <span class="card__acts"><Button size="xs" variant="secondary" loading={payingPerson === d.personId} disabled={payingPerson !== null} onclick={() => void payPerson(d)}>{t('books.debt_pay', locale)}</Button></span>
                  </li>
                {/each}
              </ul>
              {#if debts.length > CARD_ROWS}
                <button type="button" class="card__more hit" onclick={showExpenses}>{t('books.card_see_all', locale, { n: debts.length })}</button>
              {/if}
            {/if}
          </div>
        </section>
        {/if}

        {#if shows('books', 'result', calm.on)}
        {@const r = result.total[0] ?? { currency: currencies[0] ?? 'EUR', collected: 0, other: 0, pending: 0, spent: 0, left: 0 }}
        <section class="card" data-card="result" aria-label={t('books.card_result', locale)}>
          <div class="card__summary">
            <BlockHead title={t('books.card_result', locale)}>
              {#snippet inline()}<span class="card__season">{seasonLabel(season, startMonth)}</span>{/snippet}
            </BlockHead>
            {@render cardFigure([[r.currency, r.left], ...result.total.slice(1).map((x): [string, number] => [x.currency, x.left])], 'result', null, resultReady)}
          </div>
          <div class="card__detail">
            {#if resultFailures.length}
              {#each resultFailures as { retry, key } (key)}
                {@render failed(key, () => retry())}
              {/each}
            {:else if loading}
              {@render ghost(3)}
            {:else}
              <!-- A subtraction anyone can check: collected + to collect − spent (K3). -->
              <!-- The card says «Sin IVA · No es caja» under its figure: not twice. -->
              <div class="card__sum"><ResultSum figures={r} fiscal={false} /></div>
            {/if}
            <button type="button" class="block-head__act hit" onclick={openIncome} disabled={incomeHomes.length === 0}>{t('books.income_add_short', locale)}</button>
          </div>
        </section>
        {/if}
      </div>
      {/if}
      <FirstTimeNote event="first_payment" when={documentsReady && position.some((p) => p.collected > 0)} />

      <!-- 2 · Lo que las tarjetas no dicen: un contrato sin firmar, un trato sin caché -->
      {#if documentsReady && attentionRest.length > 0}
        <section class="att" aria-label={t('books.attention', locale)} data-help-step="books-att">
          <BlockHead title={t('books.attention', locale)} />
          <ul class="att__list" role="list">
            {#each attentionRest as item (item.kind + item.bolo.id)}
              <li class="att__row" data-kind={item.kind}>
                <span class="att__what">
                  <button type="button" class="att__who hit" onclick={() => openBolo(item.bolo)}>
                    {item.bolo.venue_name ?? item.bolo.project?.name ?? DASH}
                  </button>
                  {#if item.bolo.city}<span class="att__ctx">{` · ${item.bolo.city}`}</span>{/if}
                  <span class="att__why">{attentionWhy(item)}</span>
                </span>
                <span class="att__amt">{#if item.amount !== null}{fmtAmount(item.amount, item.currency)}{/if}</span>
                <Button size="xs" variant="secondary" onclick={() => act(item)}>{t(actionKey(item), locale)}</Button>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      <!-- 3 · Por proyecto (ADR-349, bloque 6; K3): ingresos sin IVA − gastos directos = margen, por espectáculo.
           Una fila es una puerta al libro: lo corta a ese proyecto. -->
      {#if shows('books', 'result', calm.on) && resultReady && marginRows.length > 0}
        <ProjectMargins
          rows={marginRows}
          selectedId={ledgerProject?.projectId ?? null}
          onpick={(id) => void pickLedgerProject(id)}
          note={t('books.by_project_note', locale, { season: seasonLabel(season, startMonth) })}
        />
      {/if}

      {#if capped}
        <p class="mny__note" data-testid="money-capped">{t('books.capped', locale, { bolos: BOLOS_CAP, invoices: INVOICES_CAP })}</p>
      {/if}

      <!-- 4 · El libro -->
      {#if !shows('books', 'ledger', calm.on)}
        <CalmLine text={t('books.calm_rest', locale)} action={t('calm.see_all', locale)} onclick={() => calm.set(false)} />
      {:else}
      <section class="ledger" id="mny-ledger" aria-label={t('books.ledger', locale)} data-help-step="books-ledger">
        <div class="ledger__tabrow">
        <div class="ledger__tabs" role="tablist" aria-label={t('books.ledger', locale)}>
          <button type="button" class="hit" role="tab" aria-selected={tab === 'bolos'} onclick={() => (tabPick = 'bolos')}>{t('books.tab_bolos', locale)}</button>
          {#if anyDocMode}
            <button type="button" class="hit" role="tab" aria-selected={tab === 'documents'} onclick={() => (tabPick = 'documents')}>{t('books.documents', locale)}</button>
          {/if}
          <button type="button" class="hit" role="tab" aria-selected={tab === 'expenses'} onclick={() => (tabPick = 'expenses')}>{t('books.expenses', locale)}</button>
          <button type="button" class="hit" role="tab" aria-selected={tab === 'income'} onclick={() => (tabPick = 'income')}>{t('books.income_tab', locale)}</button>
        </div>
        {#if ledgerProject}
          <!-- The book cut to one show, from «Por proyecto»: said here, and taken off here. -->
          <span class="ledger__project" data-testid="books-project-filter">
            <Chip size="xs" selected onRemove={() => (ledgerProjectPick = null)} removeLabel={t('books.project_filter_clear', locale, { name: ledgerProject.name })}>
              {t('books.project_filter', locale, { name: ledgerProject.name })}
            </Chip>
          </span>
        {/if}
        </div>

        {#if tab === 'bolos'}
          <div class="ledger__filters" role="group" aria-label={t('books.filters', locale)}>
            {#each LEDGER_FILTERS as f (f)}
              <Chip size="xs" selected={filter === f} onclick={() => (filter = f)}>
                {t(FILTER_LABEL[f], locale)}
                {#snippet tail()}<span class="ledger__count">{documentsReady ? filterCounts[f] : DASH}</span>{/snippet}
              </Chip>
            {/each}
            <!-- Debts do not expire with the season: these three read every season, «all» only the chosen one. -->
            {#if filter === 'owed' || filter === 'overdue' || filter === 'to_invoice'}
              <span class="ledger__scope">{t('books.filter_all_seasons', locale)}</span>
            {/if}
          </div>

          {#if invoicesError}
            {@render failed('books.err_invoices', () => $invoicesQuery.refetch())}
          {:else if documentsLoading}
            {@render ghost(4)}
          {:else if ledgerRows.length === 0}
            {#if !(seasonEmpty && filter === 'all')}
              <EmptyLine text={t(filter === 'all' ? 'books.ledger_empty' : 'books.ledger_empty_filter', locale)} />
            {/if}
          {:else}
            <p class="mny__note">{t('books.ledger_bases', locale)}</p>
            <table class="book">
              <thead>
                <tr>
                  <th scope="col">{t('books.col_date', locale)}</th>
                  <th scope="col">{t('books.col_venue', locale)}</th>
                  <th scope="col">{t('books.col_status', locale)}</th>
                  <th scope="col">{t('books.col_doc', locale)}</th>
                  <th scope="col" class="book__num">{t('books.fee', locale)}</th>
                  <th scope="col" class="book__num">{t('books.collected', locale)}</th>
                  <th scope="col" class="book__num book__owed">{t('books.col_owed', locale)}</th>
                  <th scope="col" class="book__collect">{t('books.col_collect', locale)}</th>
                </tr>
              </thead>
              {#each ledgerGroups as group (group.projectId)}
                <tbody style={`--c: ${group.accent}`}>
                  {#if grouped}
                    <tr class="book__group">
                      <th colspan="8" scope="rowgroup">
                        <button type="button" class="book__obra hit" onclick={() => group.slug && openProject(group.slug, group.workspaceId)} disabled={!group.slug}>
                          <IdentityMark decorative accent={group.accent} icon={group.icon} markMode={group.markMode} markUrl={group.markUrl} markStyle={group.markStyle} initials={group.initials} slug={group.slug} name={group.name} size="1.375rem" />{group.name}
                        </button>
                      </th>
                    </tr>
                  {/if}
                  {#each group.rows as b (b.id)}
                    {@const m = moneyOf(b)}
                    {@const pill = collectLabel(b, m)}
                    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
                    <tr class="book__row" class:is-open={markedId === b.id} class:has-owed={m.owed > 0} id={`bolo-${b.id}`} onclick={(e) => rowClick(e, b)}>
                      <td class="book__date">{b.first_performed_at ? dayLabel(b.first_performed_at) : t('books.no_date', locale)}{#if b.function_count > 1}<span class="book__fns">{` · ${t('books.fn_count', locale, { n: b.function_count })}`}</span>{/if}</td>
                      <td class="book__venue">
                        <button type="button" class="book__toggle hit" aria-haspopup="dialog" onclick={() => openBolo(b)}>
                          {#if b.venue_name}{b.venue_name}{#if b.city}<span class="book__city">{` · ${b.city}`}</span>{/if}{:else}{b.city || b.project?.name || DASH}{/if}
                        </button>
                      </td>
                      <td class="book__status"><StateBadge label={boloStatusLabel(boloCertainty(b.status), locale)} tone={boloStatusTone(boloCertainty(b.status))} /></td>
                      <td class="book__doc">{#if m.doc}<span class="book__chip">{m.doc.number ?? invoiceStatusLabel(m.doc.status, locale)}</span>{:else}<span class="book__faint">{DASH}</span>{/if}</td>
                      <td class="book__num" data-label={t('books.fee', locale).toLowerCase()}><button type="button" class="book__fee hit" title={t('books.edit_fee', locale)} onclick={() => openFee(b)}>{boloDealAmount(b) === null ? t('books.no_fee', locale) : bookMoney(boloDealAmount(b) ?? 0, m.currency)}</button></td>
                      <td class="book__num">{#if m.fee === null && !m.doc}<span class="book__faint">{DASH}</span>{:else}{bookMoney(m.collected, m.currency)}{/if}</td>
                      <td class="book__num book__owed" data-label={t('books.owed_short', locale)}>{#if m.owed > 0}{bookMoney(m.owed, m.currency)}{:else}<span class="book__faint">{DASH}</span>{/if}</td>
                      <td class="book__collect">
                        {#if pill}<StateBadge label={pill.label} tone={pill.tone} />{/if}
                        <!-- K7: what is owed is settled from the row, in two words. -->
                        {#if m.owed > 0}
                          <span class="book__acts">
                            <Button size="xs" variant="secondary" onclick={() => openPay(b)}>{t('books.paid_it', locale)}</Button>
                            <Button size="xs" variant="quiet" onclick={() => openRemind(b)}>{t('books.remind', locale)}</Button>
                          </span>
                        {/if}
                      </td>
                    </tr>
                  {/each}
                </tbody>
              {/each}
            </table>
          {/if}
        {:else if tab === 'documents'}
          {#if invoicesError}
            {@render failed('books.err_invoices', () => $invoicesQuery.refetch())}
          {:else if documentsLoading}
            {@render ghost(4)}
          {:else}
            <MoneyInvoices invoices={ledgerInvoices} {payers} {credits} {issuerOf} focusId={focusInvoiceId} />
          {/if}
        {:else if tab === 'income'}
          <!-- Otros ingresos (K4): no bolo's, counted in collected and in what is left. -->
          <div class="mny__section-head">
            <p class="mny__note">{t('books.income_lede', locale)} {t('books.all_seasons', locale)}{#if !incomeLoading && !$incomesQuery.isError && ledgerIncomes.length > 0}{' '}<span class="mny__income-total">{t('books.income_total', locale, { amount: fmtAmount(ledgerIncomes.reduce((sum, i) => sum + Number(i.amount), 0), INCOME_CURRENCY) })}</span>{/if}</p>
            <Button size="xs" variant="secondary" onclick={openIncome} disabled={incomeHomes.length === 0}>{t('books.income_add', locale)}</Button>
          </div>
          {#if $incomesQuery.isError}
            {@render failed('books.err_income', () => $incomesQuery.refetch())}
          {:else if incomeLoading || ledgerIncomes.length === 0}
            <EmptyLine text={t('books.income_none', locale)} busy={incomeLoading} />
          {:else}
            <ul class="mny__expenses mny__expenses--rm" role="list" data-testid="books-income">
              {#each [...ledgerIncomes].sort((a, b) => b.received_on.localeCompare(a.received_on)) as i (i.id)}
                <li>
                  <span class="mny__cell-date">{dayLabel(i.received_on)}</span>
                  <span class="mny__expense-description"><b>{i.counterparty ?? incomeKindLabel(i.category)}</b><span class="mny__expense-counter">{` · ${incomeHome(i)}`}</span>{#if i.notes}<span class="mny__expense-counter">{` · ${i.notes}`}</span>{/if}</span>
                  <span class="mny__expense-category">{incomeKindLabel(i.category)}</span>
                  <strong class="mny__income-amt">{fmtFee(Number(i.amount), INCOME_CURRENCY)}</strong>
                  <Button size="xs" variant="quiet" onclick={() => removals.remove(i.id, { message: t('books.income_removed', locale, { amount: fmtAmount(Number(i.amount), INCOME_CURRENCY) }), url: `/api/payments/${i.id}` })}>{t('books.remove', locale)}</Button>
                </li>
              {/each}
            </ul>
          {/if}
        {:else}
          <div class="mny__section-head">
            {#if !expensesLoading && !expensesError && expenseTotals.length > 0}
              <!-- Every season, unlike «Ha quedado» (review M6): it says so. -->
              <p class="mny__expense-totals" title={t('books.filter_all_seasons', locale)}>
                <span class="mny__expense-scope">{t('books.filter_all_seasons', locale)}</span>
                {#each expenseTotals as [currency, amount] (currency)}<span>− {fmtAmount(amount, currency)}</span>{/each}
              </p>
            {/if}
            <Button size="xs" variant="secondary" onclick={() => openExpense()} disabled={bolos.length === 0}>{t('books.add_expense', locale)}</Button>
          </div>
          {#if expensesError}
            {@render failed('books.err_expenses', () => $expensesQuery.refetch())}
          {:else if expensesLoading || ledgerExpenses.length === 0}
            <EmptyLine busy={expensesLoading} text={t('books.no_expenses_scope', locale)} />
          {:else}
            {#if owed.length > 0}
              <!-- Se debe al equipo (ADR-170): who advanced what, still to give back. -->
              <section class="mny__owed" aria-label={t('books.owed_team', locale)}>
                <BlockHead title={t('books.owed_team', locale)} count={owed.length} />
                {#each owed as o (o.personId)}
                  <div class="mny__owed-person">
                    <p class="mny__owed-who">
                      <b>{o.name ?? t('books.owed_someone', locale)}</b>
                      <span class="mny__owed-total">{o.totals.map(([c, n]) => fmtAmount(n, c)).join(' · ')}</span>
                    </p>
                    <ul class="mny__expenses mny__expenses--rm" role="list">
                      {#each o.items as e (e.id)}
                        <li>
                          <span class="mny__cell-date">{e.incurred_on ? dayLabel(e.incurred_on) : DASH}</span>
                          <!-- B6: the ticket where it is paid back. -->
                          <span class="mny__expense-description">{e.description}{#if e.receipt_url}<span class="mny__expense-counter">{' · '}<a class="hit" href={e.receipt_url} target="_blank" rel="noopener">{t('expense.ticket', locale)}</a></span>{/if}</span>
                          <span><Button size="xs" variant="secondary" disabled={$setReimbursed.isPending} onclick={() => $setReimbursed.mutate({ id: e.id, reimbursed: true })}>{t('books.debt_pay', locale)}</Button></span>
                          <strong>{fmtFee(e.amount, e.currency)}</strong>
                          <Button size="xs" variant="quiet" onclick={() => removals.remove(e.id, { message: t('books.expense_removed', locale, { what: e.description }), url: `/api/expenses/${e.id}` })}>{t('books.remove', locale)}</Button>
                        </li>
                      {/each}
                    </ul>
                  </div>
                {/each}
              </section>
            {/if}
            <ul class="mny__expenses mny__expenses--rm" role="list">
              {#each otherExpenses as expense (expense.id)}
                <li>
                  <span class="mny__cell-date">{expense.incurred_on ? dayLabel(expense.incurred_on) : DASH}</span>
                  <span class="mny__expense-description"><b>{expense.description}</b>{#if expense.counterparty}<span class="mny__expense-counter">{' · '}{expense.counterparty}</span>{/if}{#if expense.paid_by_person_id}<span class="mny__expense-counter">{' · '}{t('books.paid_by_named', locale, { name: expense.paid_by_name ?? t('books.owed_someone', locale) })}{#if expense.reimbursed}{' · '}{expense.reimbursed_on ? t('books.reimbursed_on', locale, { date: dayLabel(expense.reimbursed_on) }) : t('books.reimbursed', locale)}{/if}</span>{/if}{#if expense.receipt_url}<span class="mny__expense-counter">{' · '}<a class="hit" href={expense.receipt_url} target="_blank" rel="noopener">{t('expense.ticket', locale)}</a></span>{/if}</span>
                  <span class="mny__expense-category">{categoryLabel(expense.category, locale)}</span>
                  <strong>− {fmtFee(expense.amount, expense.currency)}</strong>
                  <Button size="xs" variant="quiet" onclick={() => removals.remove(expense.id, { message: t('books.expense_removed', locale, { what: expense.description }), url: `/api/expenses/${expense.id}` })}>{t('books.remove', locale)}</Button>
                </li>
              {/each}
            </ul>
          {/if}
        {/if}
      </section>
      {/if}
    {/if}
  {/if}
</section>

<Dialog bind:open={feeOpen} title={t('books.fee', locale)} size="s" onclose={() => { feeEditing = null; feeThenInvoice = false; }}>
  {#if feeEditing}
    <p class="mny__dialog-who">{[feeEditing.project?.name, [feeEditing.venue_name, feeEditing.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
  {/if}
  {#if feeThenInvoice}<p class="mny__dialog-who" data-testid="fee-before-invoice">{t('books.fee_before_invoice', locale)}</p>{/if}
  <form class="mny__fee-form" novalidate oninput={formErrors.onedit} onsubmit={(e) => { e.preventDefault(); saveFee(); }}>
    {#if fDeal.type !== 'box_office'}
      <Input id="fee-amount" label={t(fDeal.type === 'hybrid' ? 'deal.guarantee' : 'books.amount', locale)} type="text" inputmode="decimal" bind:value={fAmount} placeholder={t('books.ph_fee_clear', locale)} error={formErrors.of('fee-amount')} />
    {/if}
    <Input label={t('books.currency', locale)} bind:value={fCurrency} placeholder="EUR" />
    <DealTerms bind:draft={fDeal} fee={fDeal.type === 'box_office' ? '' : fAmount} currency={fCurrency} errorOf={(id) => formErrors.of(id)} {locale} />
    <button type="submit" hidden aria-hidden="true"></button>
  </form>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (feeOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={saveFee} loading={$feeMutation.isPending}>{t('ui.save', locale)}</Button>
  {/snippet}
</Dialog>

<IssueInvoiceDialog bind:open={issueOpen} invoiceId={issueId} />
<IssuerFiscalDialog bind:open={issuerSheetOpen} workspaceId={issuerSheetId} spaceName={companies.length > 1 ? issuerSheetName : null} oncomplete={nextIssuer} />

<Dialog bind:open={payOpen} title={t('books.paid_it', locale)} size="s" description={payBolo ? `${[payBolo.venue_name, payBolo.city].filter(Boolean).join(', ')}` : ''} onclose={() => (payBolo = null)}>
  <form class="mny__pay-form" novalidate oninput={formErrors.onedit} onsubmit={(e) => { e.preventDefault(); submitPay(); }}>
    <div class="mny__row2">
      <Input id="pay-amount" label={t('books.amount_cur', locale, { currency: payBolo?.fee_currency ?? 'EUR' })} type="text" inputmode="decimal" bind:value={payAmount} required error={formErrors.of('pay-amount')} />
      <Input label={t('books.received_on', locale)} type="date" bind:value={payReceivedOn} />
    </div>
    <div class="mny__row2">
      <Select label={t('books.method', locale)} bind:value={payMethod} options={PAYMENT_METHODS.map((m) => ({ value: m, label: paymentMethodLabel(m, locale) }))} />
      <Input label={t('books.counterparty_payer', locale)} bind:value={payCounterparty} placeholder={t('books.ph_venue', locale)} />
    </div>
    <Input label={t('books.reference', locale)} bind:value={payReference} placeholder={t('books.ph_reference', locale)} />
    <button type="submit" hidden aria-hidden="true"></button>
  </form>
  <p class="mny__dialog-note">{t(payInvoiceId ? 'books.pay_note_doc' : 'books.pay_note', locale)}</p>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (payOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={submitPay} loading={$payMutation.isPending}>{t('books.record', locale)}</Button>
  {/snippet}
</Dialog>

<Dialog bind:open={invOpen} title={t(invDocType === 'proforma' ? 'books.new_proforma' : 'books.new_invoice', locale)} size="m" onclose={() => (invBolo = null)}>
  {#if invBolo}
    <p class="mny__dialog-who">{[invBolo.project?.name, [invBolo.venue_name, invBolo.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
    <p class="mny__inv-fee-line">{t('books.fee_subtotal', locale)} <strong>{fmtFee(boloDealAmount(invBolo), invBolo.fee_currency)}</strong> {t('books.snapshot_note', locale)}</p>
    <form class="mny__inv-form" novalidate oninput={formErrors.onedit} onsubmit={(e) => { e.preventDefault(); submitInvoice(); }}>
      <Input id="inv-vat" label={t('books.vat_pct', locale)} type="text" inputmode="decimal" bind:value={iVat} placeholder={t('books.ph_vat', locale)} error={formErrors.of('inv-vat')} />
      <Input id="inv-irpf" label={t('books.irpf_pct', locale)} type="text" inputmode="decimal" bind:value={iIrpf} placeholder={t('books.ph_irpf', locale)} error={formErrors.of('inv-irpf')} />
      <Input label={t('books.due_on', locale)} type="date" bind:value={iDueOn} />
      <Input label={t('books.expected_collection', locale)} type="date" bind:value={iExpectedOn} />
      <Select
        label={t('books.payer', locale)}
        bind:value={iPayerId}
        helper={invDocType === 'factura' && invPayerNoFiscal ? t('books.payer_fiscal_later', locale) : undefined}
      >
        <option value="">{t('books.payer_linked', locale)}</option>
        {#if invBolo.promoter && !availablePayers.some((payer) => payer.id === invBolo?.promoter?.id)}
          <option value={invBolo.promoter.id}>{t('books.payer_promoter', locale, { name: invBolo.promoter.name })}</option>
        {/if}
        {#each availablePayers as payer (payer.id)}
          <option value={payer.id}>{payer.name}{payer.has_fiscal_identity ? '' : ` · ${t('books.payer_no_fiscal', locale)}`}</option>
        {/each}
      </Select>
      <Input label={t('books.payment_condition', locale)} bind:value={iPaymentCondition} placeholder={t('books.ph_condition', locale)} />
      <button type="submit" hidden aria-hidden="true"></button>
    </form>
    <p class="mny__inv-total-preview">{t('books.total_label', locale)} <strong>{fmtFee(invTotal, invBolo.fee_currency)}</strong></p>
  {/if}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (invOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={submitInvoice} loading={$createInvoice.isPending}>{t('books.create_draft', locale)}</Button>
  {/snippet}
</Dialog>

<Dialog bind:open={remindOpen} title={t('books.remind_title', locale)} size="m" description={t('books.remind_desc', locale)} onclose={() => (remindBolo = null)}>
  {#if remindBolo}
    {@const payerName = moneyOf(remindBolo).doc?.payer?.name}
    <p class="mny__dialog-who">{[payerName !== remindBolo.venue_name ? payerName : null, [remindBolo.venue_name, remindBolo.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
  {/if}
  <div class="mny__pay-form" data-testid="books-remind">
    <Textarea label={t('books.remind_text', locale)} bind:value={remindText} rows={8} />
  </div>
  {#snippet lead()}
    {#if remindBolo && conversationHref(remindBolo)}
      <Button variant="quiet" onclick={() => { const href = conversationHref(remindBolo!); remindOpen = false; if (href) chaseIn(href); }}>{t('books.remind_conversation', locale)}</Button>
    {/if}
  {/snippet}
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (remindOpen = false)}>{t('books.close', locale)}</Button>
    <Button variant="secondary" onclick={() => void copyRemind()}>{t('books.remind_copy', locale)}</Button>
    <a class="btn--primary btn--s" href={remindMailto} onclick={() => (remindOpen = false)}>{t('books.remind_mail', locale)}</a>
  {/snippet}
</Dialog>

<Dialog bind:open={incomeOpen} title={t('books.income_title', locale)} size="s" description={t('books.income_desc', locale)}>
  <form class="mny__pay-form" novalidate oninput={formErrors.onedit} onsubmit={(e) => { e.preventDefault(); submitIncome(); }}>
    <Select label={t('books.income_kind', locale)} bind:value={incKind} options={INCOME_KINDS.map((k) => ({ value: k, label: incomeKindLabel(k) }))} />
    <Input id="inc-amount" label={t('books.amount_cur', locale, { currency: INCOME_CURRENCY })} type="text" inputmode="decimal" bind:value={incAmount} required error={formErrors.of('inc-amount')} />
    <Select id="inc-home" label={t('books.income_home', locale)} bind:value={incHome} options={incomeHomes} error={formErrors.of('inc-home')} />
    <Input label={t('books.income_from', locale)} bind:value={incFrom} placeholder={t('books.income_from_ph', locale)} />
    <Input label={t('books.received_on', locale)} type="date" bind:value={incOn} />
    <Input label={t('books.income_note', locale)} bind:value={incNote} />
    <button type="submit" hidden aria-hidden="true"></button>
  </form>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (incomeOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={submitIncome} loading={$createIncome.isPending}>{t('books.record', locale)}</Button>
  {/snippet}
</Dialog>

<Dialog bind:open={quarterOpen} title={t('books.quarter_export', locale)} size="s" description={t('books.quarter_desc', locale)}>
  <!-- One CSV, one tax id (ADR-349, bloque 6): whose quarter this is, before it is downloaded. -->
  {#if activeCompany}
    <p class="mny__dialog-who" data-testid="books-quarter-company">{[t('books.company_quarter', locale, { name: spaceName(activeCompany.name) }), activeTaxWords].filter(Boolean).join(' · ')}</p>
  {/if}
  <form class="mny__pay-form" novalidate onsubmit={(e) => { e.preventDefault(); void downloadQuarter(); }}>
    <Select id="quarter-pick" label={t('books.quarter_pick', locale)} bind:value={quarterPick} options={quarterOptions} required />
    <button type="submit" hidden aria-hidden="true"></button>
  </form>
  {#snippet actions()}
    <Button variant="quiet" onclick={() => (quarterOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button onclick={() => void downloadQuarter()} loading={quarterBusy} disabled={!activeCompany}>{t('books.quarter_download', locale)}</Button>
  {/snippet}
</Dialog>


<style>
  @layer components {
    .mny {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
      container: books / inline-size;
    }
    /* While the notice offers the next step, the bar only identifies the company and tax status. */
    .mny:has(> .fiscal-notice) :global(.cbar__row > .verb),
    .mny:has(> .fiscal-notice) :global(.cbar__admin) {
      display: none;
    }
    /* The company bar remains pinned. The tax ID belongs below its own name. */
    .mny :global(.cbar__co) {
      display: grid;
      justify-items: start;
      min-block-size: var(--control-size-m);
      border-color: var(--border-color-light);
      border-radius: var(--radius-l);
      padding: var(--space-s) var(--space-m);
      outline-offset: calc(-1 * var(--focus-width));
    }
    .mny :global(.cbar__co[aria-pressed='true']) {
      border-color: var(--text-color);
      box-shadow: none;
    }
    .mny :global(.cbar__co[aria-pressed='true'] .cbar__name)::after {
      content: '✓';
      margin-inline-start: var(--space-s);
    }
    .mny :global(.cbar__tax) {
      font-size: var(--text-2xs);
      letter-spacing: var(--tracking-xs);
    }
    .mny :global(.pm__item) { padding-block: var(--space-m); }
    .mny :global(.pm__pick), .mny :global(.pm__row .pm__margin) { font-weight: 600; }
    .mny :global(.pm__bar) { block-size: var(--line-thick); }
    .mny__subrow { display: flex; align-items: center; justify-content: space-between; gap: var(--space-m); inline-size: 100%; }
    .mny__subleft { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-xs) var(--space-s); }
    /* The export keeps its one line beside a season list that wraps (the phone scale, ADR-145 § 4). */
    .mny__subrow > :global([class*="btn--"]) { flex: none; white-space: nowrap; }
    /* The season is a native select that reads as the sub line's words; the
       caret is the one sign it opens, laid over its end (ADR-145, fase 2). */
    .mny__seasons { position: relative; display: inline-flex; align-items: center; }
    /* As wide as the season it shows, not the widest it could (ADR-167 § 2): the caret sat a word away and read as a loose «·». */
    .mny__season { appearance: none; field-sizing: content; border: 0; background: none; padding: 0 1.2em 0 0; font: inherit; color: inherit; cursor: pointer; }
    @media (pointer: coarse) {
      .mny__season { min-block-size: var(--touch-target); }
    }
    .mny__seasons .status-caret { position: absolute; inset-inline-end: 0; pointer-events: none; color: var(--text-muted); }
    .mny__ghost { display: grid; gap: var(--space-xs); font-size: var(--text-s); }
    .mny__note { font-size: var(--text-xs); color: var(--text-muted); }
    /* The company bar's own line: it hangs from the bar, not a block's gap away. */
    .mny__only { margin: calc(var(--space-xs) - var(--space-m)) 0 0; font-size: var(--text-xs); color: var(--text-muted); }
    .mny__empty { display: flex; flex-direction: column; gap: var(--space-s); align-items: flex-start; }
    .mny__section-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-m); }
    /* The tab's verb keeps its one line beside a lede that wraps (review M6). */
    .mny__section-head > :global([class*="btn--"]) { flex: none; white-space: nowrap; }
    .mny__expense-scope { font-family: var(--font-sans); }
    .mny__income-total { color: var(--text-color); font-variant-numeric: tabular-nums; }

    /* ── 1 · the four questions (K1, ADR-259) ── */
    /* Each summary and its actions stay together in reading order. Subgrid
       aligns the four figures even when a tax note runs to another line. */
    .cards {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-s) var(--space-m);
    }
    @container books (min-width: 62rem) {
      .cards { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    .cards[aria-busy='true'] { min-block-size: 14rem; }
    .card {
      display: grid;
      grid-row: span 2;
      grid-template-rows: subgrid;
      grid-template-columns: minmax(0, 1fr);
      min-inline-size: 0;
    }
    .card__summary {
      position: relative;
      display: flex;
      flex-direction: column;
      padding: var(--space-m);
      gap: var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-subtle);
      border-radius: var(--radius-xl);
      background: var(--bg-light);
      transition:
        border-color var(--transition),
        box-shadow var(--duration-fast) var(--ease-snappy);
    }
    .card[data-card='owed'].card--active .card__summary {
      background: color-mix(in oklch, var(--brand) 9%, var(--bg-light));
    }
    .card__summary:has(.card__jump:focus-visible) {
      border-color: var(--text-muted);
    }
    @media (hover: hover) {
      .card__summary:has(.card__jump:hover) {
        border-color: var(--border-color-light);
        box-shadow: var(--box-shadow-1);
      }
    }
    /* The head's line is centred in its height with `align-content`; its
       words stay on one baseline (`align-items: center` lifted «26-27» off
       the title's line; design-system § 25). */
    .card__summary :global(.block-head) {
      min-block-size: var(--control-size-xs);
      gap: var(--space-xs);
      align-content: center;
    }
    .card__summary :global(.block-head__title) {
      font-size: var(--text-m);
      letter-spacing: var(--tracking-tight);
    }
    .card__summary:has(.card__jump) :global(.block-head) {
      padding-inline-end: var(--space-m);
    }
    .card__jump {
      position: absolute;
      inset: 0;
      display: flex;
      justify-content: flex-end;
      align-items: flex-start;
      padding: var(--space-m);
      border: 0;
      border-radius: inherit;
      background: none;
      color: var(--text-muted);
      font-size: var(--text-l);
      line-height: var(--control-size-xs);
      cursor: pointer;
    }
    .card__num {
      margin: 0;
      line-height: 1.25;
      font-weight: 600;
      overflow-wrap: anywhere;
      font-variant-numeric: tabular-nums lining-nums;
    }
    .card__detail {
      container: figure / inline-size;
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .card__detail > .block-head__act { align-self: flex-end; font-weight: 500; }
    .card__rest { font-family: var(--font-sans); font-size: var(--text-s); color: var(--text-muted); }
    .card__note, .card__sub { margin: 0; font-size: var(--text-xs); color: var(--text-muted); }
    /* The fiscal word of a figure (ADR-349, bloque 6): a tag in ink under it,
       in the body face at a label's size. Never the margin's faint voice:
       «No es caja» has to be read. */
    .card__tax { align-self: flex-start; margin: var(--space-xs) 0 0; font-family: var(--font-sans); font-size: var(--text-xs); font-weight: 500; line-height: 1.3; color: var(--text-muted); }
    .card__tax + .card__note { margin-block-start: var(--space-xs); }
    /* The one amber of the screen (S1), with its step of weight (rule 23): what is late and asks for a hand. */
    .card__urgent { color: var(--signal-urgent-strong); font-weight: var(--signal-urgent-weight); }
    /* The company's fiscal data missing (ADR-295): one line on top, its verb beside it. */
    .fiscal-notice { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-xs) var(--space-m); padding: var(--space-s) var(--space-m); border-inline-start: var(--line-bar) solid var(--text-color); border-radius: var(--radius-m); background: var(--bg-light); }
    .fiscal-notice--urgent { border-inline-start-color: var(--signal-urgent); }
    .fiscal-notice--urgent .fiscal-notice__text { color: var(--signal-urgent-strong); }
    .fiscal-notice__text { margin: 0; font-size: var(--text-s); font-weight: 500; }
    /* What a draft lacks (ADR-295): in ink, never a faint aside. */
    .card__why.card__need { color: var(--text-color); font-weight: 500; }
    .fiscal-notice__who { font-weight: 400; color: var(--text-muted); }
    .fiscal-notice__acts { display: inline-flex; align-items: center; gap: var(--space-xs); margin-inline-start: auto; }
    /* `line-height: 1`: the mono's taller line box grew the head's line and moved this card's title off its three siblings'. */
    .card__season { font-family: var(--font-mono); font-size: var(--text-xs); line-height: 1; color: var(--text-muted); margin-inline-start: var(--space-xs); }
    .card__empty { margin: var(--space-xs) 0 0; font-size: var(--text-s); color: var(--text-muted); }
    /* One grid for the rows of a card (rows are subgrids): amounts and verbs in columns. */
    .card__rows { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; column-gap: var(--space-s); margin: 0; padding: 0; list-style: none; }
    .card__row { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; padding-block: var(--space-s); border-block-start: var(--line-hairline) solid var(--border-color-light); }
    .card__row:last-child { border-block-end: var(--line-hairline) solid var(--border-color-light); }
    .card__what { appearance: none; border: 0; background: none; padding: 0; font: inherit; color: inherit; text-align: start; cursor: pointer; display: flex; flex-direction: column; min-inline-size: 0; }
    .card__who { font-size: var(--text-s); font-weight: 500; color: var(--text-color); overflow-wrap: anywhere; }
    .card__city { font-weight: 400; color: var(--text-muted); }
    .card__why { font-size: var(--text-xs); color: var(--text-muted); }
    .card__amt { font-size: var(--text-s); font-weight: 500; color: var(--text-color); font-variant-numeric: tabular-nums; white-space: nowrap; text-align: end; }
    .card__acts { display: inline-flex; gap: var(--space-s); justify-content: flex-end; }
    /* A row's verb is a word, not a box (Marco, 29-11: «Ha pagado» was huge
       in a hand). Drawn small, the same in every row of Cuentas; the 44 px
       reach stays, the invisible ::after of base.css (ADR-287); no side
       padding, so the word lines up with the amount above it. The row's
       main verb in ink and underlined, the second one a muted word. */
    :is(.card__acts, .book__acts, .att__row) :global([class*="btn--"]) {
      --btn-padding-block: var(--space-2xs);
      --btn-padding-inline: 0;
      --btn-background: transparent;
      --btn-background-hover: transparent;
      --btn-border-color: transparent;
      --btn-border-color-hover: transparent;
      box-shadow: none;
    }
    :is(.card__acts, .book__acts, .att__row) :global(.btn--secondary) {
      --btn-text-color: var(--text-color);
      --btn-text-color-hover: var(--heading-color);
      --btn-text-decoration: none;
      --btn-text-decoration-hover: none;
    }
    .card__more { appearance: none; border: 0; background: none; padding: 0; margin-block-start: var(--space-s); font: inherit; font-size: var(--text-xs); color: var(--text-muted); text-align: start; cursor: pointer; text-decoration: none;}
    .card__sum { min-inline-size: 0; }
    .card__sum :global(.rsum div) { padding-block: var(--space-s); }
    .card__sum :global(.rsum dd) { font-weight: 500; }
    @container figure (max-width: 27rem) {
      .card__rows { grid-template-columns: minmax(0, 1fr) auto; }
      .card__row { row-gap: var(--space-xs); }
      .card__why { overflow-wrap: anywhere; }
      .card__what { gap: var(--space-2xs); }
      .card__acts { grid-column: 1 / -1; flex-wrap: wrap; }
      .card__who, .card__amt { font-weight: 600; }
      .card__amt { align-self: start; white-space: normal; }
    }
    /* Calm (S8, ADR-283): one column at the reading measure, centred, as in every lens. */
    .mny--calm > :global(*) { inline-size: 100%; max-inline-size: var(--calm-measure); margin-inline: auto; }
    .mny--calm .cards { grid-template-columns: minmax(0, 1fr); }

    /* ── 2 · what the cards do not say ── */
    .att :global(.block-head) { margin-block-end: var(--space-xs); }
    .att__list { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; column-gap: var(--space-m); row-gap: var(--space-2xs); margin: 0; padding: 0; }
    .att__row { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; padding-block: var(--space-s); border-block-end: var(--divider-light); }
    .att__row:focus-within { background: var(--row-hover, var(--bg-hover)); }
    @media (hover: hover) {
      /* The hover reaches a step past the row on both sides (a shadow, so the
         row does not move): flush on the text, the words touched its edge
         (sweep of 18-12). */
      .att__row:hover, .book__row:hover, .card__row:hover, .mny__expenses li:hover {
        background: var(--row-hover, var(--bg-hover));
        box-shadow: var(--space-xs) 0 0 0 var(--row-hover, var(--bg-hover)), calc(-1 * var(--space-xs)) 0 0 0 var(--row-hover, var(--bg-hover));
      }
      .mny__season:hover, .card__more:hover { color: var(--text-color); }
      .card__what:hover .card__who, .att__who:hover,
      .book__toggle:hover, .book__fee:hover, .book__obra:not(:disabled):hover { opacity: 0.75; }
    }
    .att__what { min-inline-size: 0; display: flex; flex-wrap: wrap; column-gap: var(--space-2xs); align-items: baseline; }
    .att__who { appearance: none; border: 0; background: none; padding: 0; font: inherit; color: var(--text-color); font-weight: 500; cursor: pointer; }
    .att__ctx { font-size: var(--text-s); color: var(--text-muted); }
    .att__why { inline-size: 100%; font-size: var(--text-xs); color: var(--text-muted); }
    .att__amt { font-size: var(--text-s); font-weight: 500; font-variant-numeric: tabular-nums; color: var(--text-color); white-space: nowrap; text-align: end; }

    /* ── 4 · the ledger ── */
    /* The book lands under the shell's bar and the company's, both pinned. */
    .ledger { display: flex; flex-direction: column; gap: var(--space-s); scroll-margin-block-start: calc(var(--header-height) + 6rem); }
    .ledger__tabrow { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-xs); border-block-end: var(--border-width) solid var(--border-color-light); }
    .ledger__project { margin-inline-start: auto; }
    .ledger__tabs { display: flex; flex-wrap: wrap; gap: var(--space-s) var(--space-l); }
    .ledger__tabs button { min-block-size: max(var(--touch-target), var(--control-size-m)); min-inline-size: var(--touch-target); appearance: none; border: 0; background: none; font: inherit; font-size: var(--text-s); color: var(--text-muted); padding: var(--space-xs) 0; border-block-end: var(--line) solid transparent; margin-block-end: calc(-1 * var(--line-hairline)); cursor: pointer; }
    .ledger__tabs button[aria-selected='true'] { color: var(--heading-color); font-weight: 600; border-block-end-color: currentColor; }
    .ledger__filters { display: flex; gap: var(--space-xs); flex-wrap: wrap; }
    .ledger__filters :global(button) { white-space: nowrap; flex-shrink: 0; }
    .ledger__scope { align-self: center; font-size: var(--text-xs); color: var(--text-muted); }
    .ledger__count { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text-faint); margin-inline-start: var(--space-2xs); }
    /* The book: a head ruled in the darker hairline, rows ruled in the light
       one, air enough that two lines of a row never touch the next. Money
       in the body face, tabular and to the right (the same figures as the
       cards above); what is still owed in ink and a step of weight. */
    .book { inline-size: 100%; border-collapse: collapse; font-size: var(--text-s); }
    .book th {
      text-align: start;
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--text-muted);
      padding: var(--space-s);
      border-block-end: var(--divider-light);
    }
    .book td { padding: var(--space-m) var(--space-s); border-block-end: var(--divider-light); vertical-align: middle; }
    .book .book__collect { padding-inline-start: var(--space-m); white-space: nowrap; }
    .book__acts { display: inline-flex; gap: var(--space-s); margin-inline-start: var(--space-xs); vertical-align: middle; }
    .book .book__num { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .book td.book__num { color: var(--text-muted); }
    .book td.book__owed { color: var(--text-color); font-weight: 500; }
    .book__row { scroll-margin-block: var(--space-xl); cursor: pointer; transition: background-color var(--duration-fast) var(--transition-timing); }
    .book__row.is-open { background: var(--bg-box-hover); }
    .book__date { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text-muted); white-space: nowrap; }
    .book__fns, .book__city, .book__faint { color: var(--text-faint); }
    .book__toggle { appearance: none; border: 0; background: none; padding: 0; font: inherit; color: var(--text-color); font-weight: 500; cursor: pointer; text-align: start; }
    /* A long venue wraps inside its cell (tarea 131): the button's nowrap ran a
       «Teatre Municipal de…» over the fee and widened the page on a phone. */
    .book__toggle, .book__city { white-space: normal; overflow-wrap: anywhere; }
    .book__city { font-weight: 400; }
    /* The document is named, not boxed: the row already has two badges' worth of chrome. */
    .book__chip { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text-muted); white-space: nowrap; }
    .book__fee { appearance: none; border: 0; background: none; padding: 0; font: inherit; color: var(--text-color); cursor: pointer; }
    .book__group th { padding-block: var(--space-l) var(--space-xs); text-transform: none; letter-spacing: 0; border-block-end-color: var(--border-color-dark); }
    .book__obra { display: inline-flex; align-items: center; gap: var(--space-xs); border: 0; background: none; padding: 0; font: inherit; font-family: var(--font-sans); font-size: var(--text-s); font-weight: 500; color: var(--heading-color); cursor: pointer; }
    .book__obra:disabled { cursor: default; }

    .mny__expense-totals { display: flex; flex-wrap: wrap; gap: var(--space-m); font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text-muted); }
    .mny__expenses { display: flex; flex-direction: column; }
    .mny__expenses { border-block-start: var(--line-hairline) solid var(--border-color-dark); }
    .mny__expenses li { display: grid; grid-template-columns: minmax(8rem, 0.8fr) minmax(12rem, 2fr) minmax(6rem, 0.7fr) auto; gap: var(--space-m); align-items: baseline; padding: var(--space-s) var(--space-xs); border-block-end: var(--line-hairline) solid var(--border-color-light); font-size: var(--text-s); transition: background-color var(--duration-fast) var(--transition-timing); }
    /* An expense is money out in ink, not in red (S1: red is a clash). */
    .mny__expenses--rm li { grid-template-columns: minmax(8rem, 0.8fr) minmax(12rem, 2fr) minmax(6rem, 0.7fr) auto auto; }
    /* The amount as the book's: body face, tabular, to the right, in ink. */
    .mny__expenses strong { font-size: var(--text-s); font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; text-align: end; color: var(--text-color); }
    .mny__income-amt::before { content: "+ "; }
    .mny__expense-category { color: var(--text-faint); font-family: var(--font-mono); font-size: var(--text-xs); text-transform: lowercase; }
    .mny__expense-description { color: var(--text-color); }
    .mny__expense-counter { color: var(--text-muted); }
    .mny__owed { display: flex; flex-direction: column; gap: var(--space-s); margin-block-end: var(--space-l); }
    .mny__owed-person { display: flex; flex-direction: column; }
    .mny__owed-who { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-s); margin: 0; padding-inline: var(--space-xs); font-size: var(--text-s); }
    .mny__owed-total { font-size: var(--text-s); font-variant-numeric: tabular-nums; color: var(--text-muted); }
    .mny__cell-date { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--text-muted); white-space: nowrap; }

    .mny__dialog-who { font-size: var(--text-s); color: var(--text-muted); }
    .mny__dialog-note { font-size: var(--text-xs); color: var(--text-faint); margin-block-start: var(--space-s); }
    /* The dialogs' fields are rows, one under the other (ADR-139 p4). */
    .mny__fee-form, .mny__pay-form, .mny__inv-form { display: flex; flex-direction: column; gap: var(--field-gap); margin-block-start: var(--space-s); }
    .mny__row2 { display: contents; }
    .mny__inv-fee-line { font-size: var(--text-s); color: var(--text-muted); margin-block-start: var(--space-xs); }
    .mny__inv-total-preview { font-size: var(--text-s); margin-block-start: var(--space-s); }
    @media (max-width: 47.999rem) {
      .cards { grid-template-columns: minmax(0, 1fr); row-gap: var(--space-m); }
      .mny :global(.cbar__co) { padding: var(--space-xs) var(--space-s); align-content: center; }
      .ledger__tabs { gap: var(--space-xs) var(--space-m); }
      /* In a hand the verb goes under the amount, at the row's end (ADR-248). */
      .att__list { grid-template-columns: minmax(0, 1fr) auto; }
      .att__what { grid-row: span 2; }
      .att__row :global([class*="btn--"]) { grid-column: 2; justify-self: end; }
    }
    /* The ledger shares the page with a sidebar. Use the book's actual
       width to decide when the eight columns should fold into rows. */
    @container books (max-width: 79rem) {
      .book__acts { display: flex; flex-wrap: wrap; margin-inline-start: 0; }
      .book__chip { white-space: normal; overflow-wrap: anywhere; }
    }
    @container books (max-width: 62rem) {
      .book thead { display: none; }
      .book, .book tbody { display: block; }
      .book__row {
        display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: var(--space-2xs) var(--space-s);
        /* A row of two lines in a hand needs the air a table row gets from
           its cells on a desk (Marco, 24-10: «todo apretado»). */
        padding-block: var(--space-s); border-block-end: var(--line-hairline) solid var(--border-color-light);
      }
      .book__row td { padding: 0; border: 0; }
      .book__venue { grid-column: 1 / 3; grid-row: 1; min-inline-size: 0; }
      .book__row .book__num:nth-of-type(5) { grid-column: 3; grid-row: 1; }
      .book__date { grid-column: 1; grid-row: 2; }
      /* In a hand the deal's certainty stays (review M2), and the amount says what it is. */
      .book__row .book__status { display: block; grid-column: 2; grid-row: 2; justify-self: start; }
      .book__row .book__num[data-label]::before { content: attr(data-label) "\00a0"; font-size: var(--text-xs); font-weight: 400; color: var(--text-muted); }
      .book__collect { grid-column: 3; grid-row: 2; justify-self: end; }
      .book__acts { justify-content: flex-end; }
      .book .book__collect { padding-inline-start: 0; }
      .book__doc, .book__row .book__num:nth-of-type(6), .book__owed { display: none; }
      /* What is still owed (with taxes) stands where the fee was, when there is any (M6). */
      .book__row.has-owed .book__num:nth-of-type(5) { display: none; }
      .book__row.has-owed .book__owed { display: block; grid-column: 3; grid-row: 1; }
      .book__group { display: block; }
      .book__group th { display: block; }
      /* What is owed takes its own line, its two verbs at the end (K7). */
      .book__row.has-owed .book__collect {
        grid-column: 1 / -1;
        grid-row: 3;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: var(--space-s);
      }
      .mny__expenses li { grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-2xs) var(--space-s); }
      .mny__expense-description { grid-column: 1 / -1; min-inline-size: 0; overflow-wrap: anywhere; }
      .mny__expenses li > * { min-inline-size: 0; overflow-wrap: anywhere; }
      .mny__expenses strong { grid-column: 2; grid-row: 1; }
      .mny__expenses--rm li { grid-template-columns: minmax(0, 1fr) auto; }
      .mny__expenses--rm li > :global(.btn--quiet) { grid-column: 2; justify-self: end; }
    }
  }
</style>
