import { QueryClient } from '@tanstack/svelte-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { appLocale, t } from '$lib/i18n';
import ExpenseDialog from './ExpenseDialog.svelte';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('bloquea el envío durante la subida, ofrece reintentar o guardar sin foto y conserva el foco', async () => {
  let finish!: (response: Response) => void;
  const uploads = vi.fn(() => new Promise<Response>((resolve) => (finish = resolve)));
  const expenses = vi.fn((_body: unknown) => Response.json({ hint: 'Revisa el gasto' }, { status: 400 }));
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/receipt')) return uploads();
    if (url === '/api/expenses') return expenses(JSON.parse(String(init?.body)));
    return Response.json({ items: [] });
  });
  const locale = appLocale();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(ExpenseDialog, {
    props: { open: true, anchors: [{ value: 'line:l', label: 'Gira', workspaceId: 'w' }] },
    context: new Map([['$$_queryClient', client]]),
  });
  const form = container.querySelector('form')!;
  const hidden = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const file = new File(['ticket'], 'ticket.pdf', { type: 'application/pdf' });
  await fireEvent.change(form.querySelector('input[type=file]')!, { target: { files: [file] } });
  await fireEvent.input(form.querySelector('[inputmode=decimal]')!, { target: { value: '1.234,56' } });
  await fireEvent.submit(form);
  expect(hidden.disabled).toBe(true);
  expect(expenses).not.toHaveBeenCalled();
  await fireEvent.click(form.querySelector('.lid')!);
  const description = screen.getByLabelText(new RegExp(t('books.description', locale)));
  description.focus();
  finish(Response.json({}, { status: 500 }));
  await fireEvent.click(await screen.findByText(t('ui.retry', locale)));
  await waitFor(() => expect(uploads).toHaveBeenCalledTimes(2));
  description.focus();
  finish(Response.json({}, { status: 500 }));
  const skip = await screen.findByText(t('expense.save_without_photo', locale));
  expect(document.activeElement).toBe(description);
  await fireEvent.submit(form);
  expect(expenses).not.toHaveBeenCalled();
  await fireEvent.click(skip);
  expect((await screen.findByText(/Revisa el gasto/)).getAttribute('role')).toBe('alert');
  expect(expenses).toHaveBeenCalledWith(expect.objectContaining({ amount: 1234.56, receipt_url: null }));
});
