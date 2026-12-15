import { QueryClient } from '@tanstack/svelte-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import TripTickets from './TripTickets.svelte';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('retirar de nuevo un billete después de deshacer da otros seis segundos completos', async () => {
  vi.useFakeTimers();
  const request = vi.fn(async () => Response.json({}));
  vi.stubGlobal('fetch', request);
  render(TripTickets, {
    props: {
      me: 'p', names: new Map(), day: '2026-12-01', removable: true, locale: 'es',
      tickets: [{ id: 't', person_id: 'p', file_url: '/ticket.pdf', created_by: null }],
    },
    context: new Map([['$$_queryClient', new QueryClient()]]),
  });
  await fireEvent.click(screen.getByTestId('ticket-remove'));
  await vi.advanceTimersByTimeAsync(5000);
  await fireEvent.click(screen.getByTestId('ticket-undo'));
  await fireEvent.click(screen.getByTestId('ticket-remove'));
  await vi.advanceTimersByTimeAsync(5999);
  expect(request).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(request).toHaveBeenCalledExactlyOnceWith('/api/travel-tickets/t', expect.objectContaining({ method: 'DELETE' }));
  expect(screen.queryByTestId('ticket-undo')).toBeNull();
});
