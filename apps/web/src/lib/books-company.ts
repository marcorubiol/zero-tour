/**
 * Cuentas stands on ONE company at a time (ADR-349, bloque 6).
 *
 * A space is a company with its own tax id: «Me deben», «Tengo que facturar»,
 * «Debo», «Ha quedado», the book and the quarter for the gestoría are fiscal
 * figures, and a figure that adds two tax ids is nobody's. So whatever the
 * scope holds (several spaces, or «Todo»), Cuentas picks one company and
 * cuts every feed to it before anything is summed.
 *
 * Pure, as `$lib/books-front`: the page reads the feeds of the scope (their
 * cache keys do not change) and these functions say which company is on
 * screen and what belongs to it.
 */

import type { WorkspaceFiscalResponse } from './fiscal';

/** The least a company needs to be chosen and named. */
export interface BookCompany {
	id: string;
	slug: string;
	name: string;
}

interface CompanyScope {
	isEmpty: boolean;
	workspaceIds: readonly string[];
	projects: readonly { workspaceId: string }[];
	lines: readonly { workspaceId: string }[];
}

/**
 * The companies Cuentas can stand on: with nothing pinned, every space the
 * reader has; otherwise the pinned spaces and the spaces of the pinned shows
 * and tours. In the order the spaces come, which is the selector's.
 */
export function bookCompanies<W extends { id: string }>(workspaces: readonly W[], scope: CompanyScope): W[] {
	if (scope.isEmpty) return [...workspaces];
	const ids = new Set<string>([
		...scope.workspaceIds,
		...scope.projects.map((p) => p.workspaceId),
		...scope.lines.map((l) => l.workspaceId),
	]);
	return workspaces.filter((w) => ids.has(w.id));
}

/**
 * The ONE company on screen. The one asked for (`?company=<slug>`, or what
 * was picked last) when the scope still holds it; else the first that has
 * something in `prefer` (the sets are tried in order: the companies with
 * bolos, then the ones with any other money); else the first. Null only with
 * no company at all: never two, never a guess outside the list.
 */
export function resolveCompany<W extends { id: string; slug: string }>(
	companies: readonly W[],
	requested: string | null | undefined,
	prefer: readonly ReadonlySet<string>[] = [],
): W | null {
	if (companies.length === 0) return null;
	if (requested) {
		const asked = companies.find((c) => c.slug === requested || c.id === requested);
		if (asked) return asked;
	}
	for (const set of prefer) {
		const found = companies.find((c) => set.has(c.id));
		if (found) return found;
	}
	return companies[0]!;
}

export interface CompanyFeeds<B, I, E, O, P> {
	bolos: readonly B[];
	invoices: readonly I[];
	expenses: readonly E[];
	incomes: readonly O[];
	payers: readonly P[];
}

type InSpace = { workspace_id: string };
type BoloInSpace = { project_id?: string | null; project?: { workspace_id: string } | null };

/**
 * The rows of one company, and only its. A bolo belongs to its show's space;
 * the rest say theirs. A row whose space cannot be told is left out: it is
 * never lent to the company on screen. With no company, nothing.
 *
 * `projectSpace` (project id → space id) answers for a bolo that comes
 * without its show embedded.
 */
export function companyFeeds<B extends BoloInSpace, I extends InSpace, E extends InSpace, O extends InSpace, P extends InSpace>(
	companyId: string | null | undefined,
	feeds: CompanyFeeds<B, I, E, O, P>,
	projectSpace: ReadonlyMap<string, string> = new Map(),
): { bolos: B[]; invoices: I[]; expenses: E[]; incomes: O[]; payers: P[] } {
	if (!companyId) return { bolos: [], invoices: [], expenses: [], incomes: [], payers: [] };
	const own = (row: InSpace) => row.workspace_id === companyId;
	return {
		bolos: feeds.bolos.filter((b) => boloSpace(b, projectSpace) === companyId),
		invoices: feeds.invoices.filter(own),
		expenses: feeds.expenses.filter(own),
		incomes: feeds.incomes.filter(own),
		payers: feeds.payers.filter(own),
	};
}

/** The space a bolo belongs to: its show's. Null when it cannot be told. */
export function boloSpace(bolo: BoloInSpace, projectSpace: ReadonlyMap<string, string> = new Map()): string | null {
	return bolo.project?.workspace_id ?? (bolo.project_id ? projectSpace.get(bolo.project_id) ?? null : null);
}

/**
 * The spaces that have money on screen, for the default: the ones with bolos
 * first, then the ones with anything else (a creation with a grant and
 * expenses and no bolo yet is still a company with accounts).
 */
export function companyActivity<B extends BoloInSpace, I extends InSpace, E extends InSpace, O extends InSpace>(
	feeds: Pick<CompanyFeeds<B, I, E, O, never>, 'bolos' | 'invoices' | 'expenses' | 'incomes'>,
	projectSpace: ReadonlyMap<string, string> = new Map(),
): [withBolos: Set<string>, withMoney: Set<string>] {
	const withBolos = new Set<string>();
	for (const b of feeds.bolos) {
		const id = boloSpace(b, projectSpace);
		if (id) withBolos.add(id);
	}
	const withMoney = new Set<string>();
	for (const rows of [feeds.invoices, feeds.expenses, feeds.incomes]) for (const r of rows) withMoney.add(r.workspace_id);
	return [withBolos, withMoney];
}

/**
 * The scope of a request that must not leave the company (the quarter for the
 * gestoría): the company whole when the scope holds it whole (pinned, or
 * nothing pinned), else only the scope's shows that are its. Null when the
 * scope has nothing of that company: the caller asks for nothing, never for
 * everything (an empty filter reads every space).
 */
export function companyFeedIds(
	filter: { projectIds: readonly string[]; workspaceIds: readonly string[] },
	companyId: string | null | undefined,
	projectSpace: ReadonlyMap<string, string>,
): { projectIds: string[]; workspaceIds: string[] } | null {
	if (!companyId) return null;
	const unpinned = filter.projectIds.length === 0 && filter.workspaceIds.length === 0;
	if (unpinned || filter.workspaceIds.includes(companyId)) return { projectIds: [], workspaceIds: [companyId] };
	const projectIds = filter.projectIds.filter((id) => projectSpace.get(id) === companyId);
	return projectIds.length > 0 ? { projectIds, workspaceIds: [] } : null;
}

/** What the bar says of a company's tax id. */
export type CompanyTax =
	/** Not read yet, or the read failed: nothing is said. */
	| { kind: 'unknown' }
	/** On file, and this reader cannot see it. */
	| { kind: 'hidden' }
	/** None on file. `canEdit`: this reader may write it. */
	| { kind: 'missing'; canEdit: boolean }
	| { kind: 'set'; taxId: string; legalName: string | null };

/**
 * The tax id a company bills and exports under (its issuer's, ADR-168). The
 * French SIREN stands in when there is no tax id written.
 */
export function companyTax(res: Pick<WorkspaceFiscalResponse, 'fiscal' | 'can_edit' | 'hidden'> | null | undefined): CompanyTax {
	if (!res) return { kind: 'unknown' };
	if (res.hidden) return { kind: 'hidden' };
	const taxId = res.fiscal?.tax_id?.trim() || res.fiscal?.siren?.trim() || '';
	if (!taxId) return { kind: 'missing', canEdit: res.can_edit };
	return { kind: 'set', taxId, legalName: res.fiscal?.legal_name?.trim() || null };
}
