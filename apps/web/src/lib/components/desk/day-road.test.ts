import { describe, expect, it } from 'vitest';
import { dayAgenda } from '$lib/day-agenda';
import { DEV_MORNING, DEV_TODAY, DEV_TZ, packedTourGig, tripWithHour, tripWithoutHour } from '$lib/dev/cards-fixtures';
import { roadCall, roadTrip } from './day-road';

describe('Hoy en carretera', () => {
  it('counts down only inside three hours and never rounds a future call down to zero', () => {
    const trip = tripWithHour();
    const callAt = (time: string) => {
      const now = new Date(`${DEV_TODAY}T${time}Z`);
      return roadCall(dayAgenda({ performances: [], dates: [trip], viewerTz: DEV_TZ }, DEV_TODAY, now), now);
    };
    expect(callAt('05:00:00')).toBeNull();
    expect(callAt('05:01:00')?.minutes).toBe(179);
    expect(callAt('07:59:59')?.minutes).toBe(1);
    expect(callAt('08:00:00')?.minutes).toBe(0);
    expect(callAt('11:40:00')).toBeNull();
  });

  it('picks the next call during a long stop, ignoring a trip with no departure time', () => {
    const now = new Date(`${DEV_TODAY}T17:00:00Z`);
    const args = { dates: [tripWithoutHour()], viewerTz: DEV_TZ };
    expect(roadCall(dayAgenda({ ...args, performances: [] }, DEV_TODAY, now), now)).toBeNull();
    const agenda = dayAgenda({ ...args, performances: [packedTourGig()] }, DEV_TODAY, now);
    expect(roadCall(agenda, now)).toMatchObject({ minutes: 45, point: { what: { label: 'Pasada técnica' } } });
  });

  it('only calls a ticket mine for the named traveller and ignores completed legs', () => {
    const trip = tripWithHour();
    trip.stages![0].tickets = [{ id: 'ticket', person_id: 'p1', created_by: null, file_url: '/test.pdf' }];
    const args = { performances: [], dates: [trip], viewerTz: DEV_TZ };
    const agenda = dayAgenda(args, DEV_TODAY, DEV_MORNING);
    expect(roadTrip(agenda, 'p1')?.ticket).toBe(true);
    expect(roadTrip(agenda, 'p2')?.ticket).toBe(false);
    expect(roadTrip(agenda, null)?.ticket).toBe(false);
    expect(roadTrip(dayAgenda(args, DEV_TODAY, new Date(`${DEV_TODAY}T12:00:00Z`)), 'p1')).toBeNull();
  });
});
