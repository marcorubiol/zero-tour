import { describe, expect, it } from 'vitest';
import { boloMoney, invoicesByBolo, type MoneyBolo, type MoneyContext, type MoneyInvoiceItem, type MoneyPayer } from './money';
import { moneyResult, owedRows, projectMargins, teamDebts, toInvoiceRows, type OtherIncome } from './books-front';
import { bookCompanies, boloSpace, companyActivity, companyFeedIds, companyFeeds, companyTax, resolveCompany } from './books-company';
import type { ExpenseItem } from './expense';

const TODAY = new Date('2026-11-28T10:00:00Z');

// Two companies, two tax ids: MüK (theatre) and a band. One show each.
const MUK = { id: 'w-muk', slug: 'muk', name: 'MüK Cia' };
const BAND = { id: 'w-band', slug: 'band', name: 'La Banda' };
const SOLO = { id: 'w-solo', slug: 'solo', name: 'Solo' };
const SPACES = [MUK, BAND, SOLO];
const PROJECT_SPACE = new Map([['p-muk', MUK.id], ['p-band', BAND.id]]);

function bolo(id: string, space: string, over: Partial<MoneyBolo> = {}): MoneyBolo {
	const projectId = space === MUK.id ? 'p-muk' : 'p-band';
	return {
		id, project_id: projectId, line_id: null, conversation_id: null, venue_name: `Sala ${id}`, city: null, country: 'ES',
		fee_amount: 1000, fee_currency: 'EUR', status: 'done', collected: 0, function_count: 1,
		first_performed_at: '2026-10-24T19:00:00Z', last_performed_at: '2026-10-24T19:00:00Z',
		project: { id: projectId, slug: projectId, name: projectId, accent: null, workspace_id: space },
		...over,
	};
}
function invoice(id: string, space: string, boloId: string, over: Partial<MoneyInvoiceItem> = {}): MoneyInvoiceItem {
	return {
		id, workspace_id: space, project_id: null, payer_organization_id: null, payer_fiscal_identity_id: 'fi',
		doc_type: 'factura', number: `F-${id}`, status: 'issued', issued_on: '2026-10-25', due_on: null, expected_on: null,
		payment_condition: null, subtotal: 1000, total: 1210, currency: 'EUR', country: 'ES', tax_lines: [], notes: null,
		paid_amount: 0, project: null, payer: null, lines: [{ bolo_id: boloId }], payments: [],
		...over,
	};
}
function expense(id: string, space: string, over: Partial<ExpenseItem> = {}): ExpenseItem {
	return {
		id, workspace_id: space, bolo_id: null, line_id: null, category: 'other', description: id, amount: 100,
		currency: 'EUR', incurred_on: '2026-11-20', reimbursed: false, notes: null, counterparty: null,
		created_at: '2026-11-20T10:00:00Z', paid_by_person_id: null, reimbursed_on: null, ...over,
	};
}
function income(id: string, space: string, projectId: string, amount: number): OtherIncome {
	return { id, workspace_id: space, project_id: projectId, line_id: null, amount, received_on: '2026-11-10', category: 'grant', counterparty: null, notes: null };
}
const payer = (id: string, space: string): MoneyPayer => ({ id, workspace_id: space, slug: id, name: id, has_fiscal_identity: true });

// What the scope's feeds bring with «Todo»: both companies, mixed.
const FEEDS = {
	bolos: [
		bolo('muk-1', MUK.id, { fee_amount: 2000 }),
		bolo('muk-2', MUK.id, { fee_amount: 3000, status: 'confirmed', first_performed_at: '2026-11-28T19:00:00Z', last_performed_at: '2026-11-28T19:00:00Z' }),
		bolo('band-1', BAND.id, { fee_amount: 700 }),
	],
	invoices: [invoice('i-muk', MUK.id, 'muk-1', { subtotal: 2000, total: 2420 }), invoice('i-band', BAND.id, 'band-1', { subtotal: 700, total: 847 })],
	expenses: [
		expense('e-muk', MUK.id, { bolo_id: 'muk-1', amount: 400, paid_by_person_id: 'ana', paid_by_name: 'Ana' }),
		expense('e-band', BAND.id, { bolo_id: 'band-1', amount: 90, paid_by_person_id: 'ana', paid_by_name: 'Ana' }),
	],
	incomes: [income('g-muk', MUK.id, 'p-muk', 5000), income('g-band', BAND.id, 'p-band', 300)],
	payers: [payer('pay-muk', MUK.id), payer('pay-band', BAND.id)],
};

/** Every figure of the portada over one company's rows, as the page sums them. */
function portada(companyId: string | null) {
	const own = companyFeeds(companyId, FEEDS, PROJECT_SPACE);
	const ctx: MoneyContext = { invoicesByBolo: invoicesByBolo(own.invoices), termsByPayer: new Map(), modeOf: () => 'legal', today: TODAY };
	const moneyOf = (b: MoneyBolo) => boloMoney(b, ctx);
	const sum = (rows: { amount: number }[]) => rows.reduce((n, r) => n + r.amount, 0);
	const result = moneyResult({
		bolos: own.bolos, moneyOf, expenses: own.expenses, incomes: own.incomes, lines: new Map(), projects: new Map(), season: 2026, today: TODAY,
	});
	return {
		own,
		owed: sum(owedRows(own.bolos, moneyOf)),
		toInvoice: sum(toInvoiceRows(own.bolos, moneyOf)),
		debts: teamDebts(own.expenses).flatMap((d) => d.totals),
		left: result.total[0]?.left ?? 0,
		projects: result.projects.map((p) => p.id),
	};
}

describe('the companies Cuentas can stand on', () => {
	const scope = (over: Partial<Parameters<typeof bookCompanies>[1]>) => ({ isEmpty: false, workspaceIds: [], projects: [], lines: [], ...over });

	it('with nothing pinned, every space, in their order', () => {
		expect(bookCompanies(SPACES, scope({ isEmpty: true })).map((c) => c.slug)).toEqual(['muk', 'band', 'solo']);
	});
	it('a pinned space, show or tour brings its own space, once', () => {
		expect(bookCompanies(SPACES, scope({ workspaceIds: [BAND.id] })).map((c) => c.slug)).toEqual(['band']);
		expect(bookCompanies(SPACES, scope({ projects: [{ workspaceId: MUK.id }], lines: [{ workspaceId: MUK.id }] })).map((c) => c.slug)).toEqual(['muk']);
		expect(bookCompanies(SPACES, scope({ workspaceIds: [SOLO.id], lines: [{ workspaceId: MUK.id }] })).map((c) => c.slug)).toEqual(['muk', 'solo']);
	});
});

describe('one company on screen, always one', () => {
	it('the one asked for, by slug or id, while the scope holds it', () => {
		expect(resolveCompany(SPACES, 'band')?.id).toBe(BAND.id);
		expect(resolveCompany(SPACES, BAND.id)?.id).toBe(BAND.id);
		// Asked for one the scope no longer holds: the default, never one outside the list.
		expect(resolveCompany([MUK, SOLO], 'band')?.id).toBe(MUK.id);
	});
	it('by default the first with bolos, then the first with any money, then the first', () => {
		const [withBolos, withMoney] = companyActivity(FEEDS, PROJECT_SPACE);
		expect([...withBolos].sort()).toEqual([BAND.id, MUK.id]);
		expect(resolveCompany([SOLO, BAND, MUK], null, [withBolos, withMoney])?.id).toBe(BAND.id);
		expect(resolveCompany([SOLO, BAND], null, [new Set(), new Set([BAND.id])])?.id).toBe(BAND.id);
		expect(resolveCompany([SOLO, BAND], null, [new Set(), new Set()])?.id).toBe(SOLO.id);
		expect(resolveCompany([SOLO, BAND], undefined)?.id).toBe(SOLO.id);
	});
	it('a single company is itself; none is null', () => {
		expect(resolveCompany([SOLO], null)?.id).toBe(SOLO.id);
		expect(resolveCompany([SOLO], 'muk')?.id).toBe(SOLO.id);
		expect(resolveCompany([], 'muk')).toBeNull();
	});
	it('whatever is asked and preferred, the answer is exactly one of the list', () => {
		const asks = [null, undefined, '', 'muk', 'band', 'solo', 'nope', MUK.id, BAND.id];
		const prefers = [[], [new Set([BAND.id])], [new Set(['other'])], [new Set([SOLO.id]), new Set([MUK.id])]];
		for (const list of [[MUK], [MUK, BAND], [BAND, SOLO, MUK]]) {
			for (const ask of asks) {
				for (const prefer of prefers) {
					const got = resolveCompany(list, ask, prefer);
					expect(list.filter((c) => c.id === got?.id)).toHaveLength(1);
				}
			}
		}
	});
});

describe('the rows of one company, never two', () => {
	it('cuts every feed to the company', () => {
		const muk = companyFeeds(MUK.id, FEEDS, PROJECT_SPACE);
		expect(muk.bolos.map((b) => b.id)).toEqual(['muk-1', 'muk-2']);
		expect(muk.invoices.map((i) => i.id)).toEqual(['i-muk']);
		expect(muk.expenses.map((e) => e.id)).toEqual(['e-muk']);
		expect(muk.incomes.map((i) => i.id)).toEqual(['g-muk']);
		expect(muk.payers.map((p) => p.id)).toEqual(['pay-muk']);
	});
	it('no row of the other company is in any feed, whichever is chosen', () => {
		for (const company of [MUK, BAND, SOLO]) {
			const own = companyFeeds(company.id, FEEDS, PROJECT_SPACE);
			const spaces = new Set([
				...own.bolos.map((b) => boloSpace(b, PROJECT_SPACE)),
				...[...own.invoices, ...own.expenses, ...own.incomes, ...own.payers].map((r) => r.workspace_id),
			]);
			expect([...spaces].filter((id) => id !== company.id)).toEqual([]);
		}
	});
	it('the two companies split the feeds: nothing is counted twice, nothing is lost', () => {
		const muk = companyFeeds(MUK.id, FEEDS, PROJECT_SPACE);
		const band = companyFeeds(BAND.id, FEEDS, PROJECT_SPACE);
		for (const key of ['bolos', 'invoices', 'expenses', 'incomes', 'payers'] as const) {
			const ids = [...muk[key], ...band[key]].map((r) => r.id).sort();
			expect(ids).toEqual(FEEDS[key].map((r) => r.id).sort());
		}
	});
	it('with no company, nothing: an unresolved company never shows the scope whole', () => {
		for (const none of [null, undefined, '']) {
			const own = companyFeeds(none, FEEDS, PROJECT_SPACE);
			expect([own.bolos, own.invoices, own.expenses, own.incomes, own.payers].map((r) => r.length)).toEqual([0, 0, 0, 0, 0]);
		}
	});
	it('a bolo without its show embedded is placed by its project, or left out', () => {
		const bare = { ...bolo('bare', BAND.id), project: null };
		const lost = { ...bolo('lost', BAND.id), project: null, project_id: 'p-unknown' };
		const feeds = { ...FEEDS, bolos: [bare, lost] };
		expect(companyFeeds(BAND.id, feeds, PROJECT_SPACE).bolos.map((b) => b.id)).toEqual(['bare']);
		expect(companyFeeds(MUK.id, feeds, PROJECT_SPACE).bolos).toEqual([]);
		expect(companyFeeds(BAND.id, feeds).bolos).toEqual([]);
	});
});

describe('the four figures are one company\'s', () => {
	const muk = portada(MUK.id);
	const band = portada(BAND.id);

	it('Me deben · Tengo que facturar · Debo · Ha quedado, per company', () => {
		// MüK: 2.420 owed (with taxes); Zaragoza-like confirmed today, 3.000 to invoice;
		// Ana advanced 400; left = 2.000 + 3.000 + 5.000 grant − 400.
		expect(muk.owed).toBe(2420);
		expect(muk.toInvoice).toBe(3000);
		expect(muk.debts).toEqual([['EUR', 400]]);
		expect(muk.left).toBe(9600);
		// The band: its own invoice, its own advance, its own grant.
		expect(band.owed).toBe(847);
		expect(band.toInvoice).toBe(0);
		expect(band.debts).toEqual([['EUR', 90]]);
		expect(band.left).toBe(910);
	});
	it('no figure of one holds an euro of the other', () => {
		// The sum over the mixed scope is what must never be on screen.
		expect(muk.owed + band.owed).toBe(3267);
		for (const figures of [muk, band]) {
			expect(figures.owed).not.toBe(3267);
			expect(figures.left).not.toBe(muk.left + band.left);
		}
		// Ana is owed by both companies: two debts, never one of 490.
		expect(muk.debts[0]![1] + band.debts[0]![1]).toBe(490);
		expect([muk.debts[0]![1], band.debts[0]![1]]).not.toContain(490);
	});
	it('«Por proyecto» lists only the company\'s shows', () => {
		expect(muk.projects).toEqual(['p-muk']);
		expect(band.projects).toEqual(['p-band']);
		const result = moneyResult({
			bolos: muk.own.bolos, moneyOf: (b) => boloMoney(b, { invoicesByBolo: invoicesByBolo(muk.own.invoices), termsByPayer: new Map(), modeOf: () => 'legal', today: TODAY }),
			expenses: muk.own.expenses, incomes: muk.own.incomes, lines: new Map(), projects: new Map(), season: 2026, today: TODAY,
		});
		expect(projectMargins(result.projects).map((p) => p.projectId)).toEqual(['p-muk']);
	});
	it('a company with nothing has zeros, not the others\' money', () => {
		const solo = portada(SOLO.id);
		expect([solo.owed, solo.toInvoice, solo.left, solo.debts.length, solo.projects.length]).toEqual([0, 0, 0, 0, 0]);
	});
});

describe('the quarter for the gestoría stays in the company', () => {
	it('nothing pinned: the company whole, by its space', () => {
		expect(companyFeedIds({ projectIds: [], workspaceIds: [] }, MUK.id, PROJECT_SPACE)).toEqual({ projectIds: [], workspaceIds: [MUK.id] });
	});
	it('two spaces pinned: only the chosen one', () => {
		expect(companyFeedIds({ projectIds: [], workspaceIds: [MUK.id, BAND.id] }, BAND.id, PROJECT_SPACE)).toEqual({ projectIds: [], workspaceIds: [BAND.id] });
	});
	it('shows of two companies pinned: only the chosen company\'s shows', () => {
		const filter = { projectIds: ['p-muk', 'p-band'], workspaceIds: [] };
		expect(companyFeedIds(filter, MUK.id, PROJECT_SPACE)).toEqual({ projectIds: ['p-muk'], workspaceIds: [] });
		expect(companyFeedIds(filter, BAND.id, PROJECT_SPACE)).toEqual({ projectIds: ['p-band'], workspaceIds: [] });
	});
	it('a space and another company\'s show pinned: each company keeps its own cut', () => {
		const filter = { projectIds: ['p-band'], workspaceIds: [MUK.id] };
		expect(companyFeedIds(filter, MUK.id, PROJECT_SPACE)).toEqual({ projectIds: [], workspaceIds: [MUK.id] });
		expect(companyFeedIds(filter, BAND.id, PROJECT_SPACE)).toEqual({ projectIds: ['p-band'], workspaceIds: [] });
	});
	it('never an empty filter (it would read every space): null instead', () => {
		expect(companyFeedIds({ projectIds: ['p-band'], workspaceIds: [] }, MUK.id, PROJECT_SPACE)).toBeNull();
		expect(companyFeedIds({ projectIds: [], workspaceIds: [] }, null, PROJECT_SPACE)).toBeNull();
		for (const company of [MUK.id, BAND.id, SOLO.id]) {
			for (const filter of [{ projectIds: [], workspaceIds: [] }, { projectIds: ['p-muk', 'p-band'], workspaceIds: [] }, { projectIds: ['p-band'], workspaceIds: [MUK.id, SOLO.id] }]) {
				const ids = companyFeedIds(filter, company, PROJECT_SPACE);
				if (!ids) continue;
				expect(ids.projectIds.length + ids.workspaceIds.length).toBeGreaterThan(0);
				expect(ids.workspaceIds.filter((id) => id !== company)).toEqual([]);
				expect(ids.projectIds.filter((id) => PROJECT_SPACE.get(id) !== company)).toEqual([]);
			}
		}
	});
});

describe('the tax id the bar says', () => {
	const fiscal = (over: Record<string, string | null>) => ({ id: 'f', legal_name: 'MüK Cia SL', tax_id: 'B12345678', siren: null, ...over }) as never;

	it('says the tax id on file, trimmed, with its legal name', () => {
		expect(companyTax({ fiscal: fiscal({ tax_id: ' B12345678 ' }), can_edit: true })).toEqual({ kind: 'set', taxId: 'B12345678', legalName: 'MüK Cia SL' });
	});
	it('a French company without a tax id written says its SIREN', () => {
		expect(companyTax({ fiscal: fiscal({ tax_id: '', siren: '552100554' }), can_edit: false })).toMatchObject({ kind: 'set', taxId: '552100554' });
	});
	it('none on file is missing, and says whether this reader may write it', () => {
		expect(companyTax({ fiscal: null, can_edit: true })).toEqual({ kind: 'missing', canEdit: true });
		expect(companyTax({ fiscal: fiscal({ tax_id: '   ' }), can_edit: false })).toEqual({ kind: 'missing', canEdit: false });
	});
	it('one this reader cannot see is hidden, never «missing»', () => {
		expect(companyTax({ fiscal: null, can_edit: false, hidden: true })).toEqual({ kind: 'hidden' });
	});
	it('says nothing of what has not been read', () => {
		expect(companyTax(null)).toEqual({ kind: 'unknown' });
		expect(companyTax(undefined)).toEqual({ kind: 'unknown' });
	});
});
