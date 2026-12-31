import { describe, expect, it } from 'vitest';
import { sampleComing } from '@/config/sample-coming';
import { fresh, upcoming } from './coming';

const now = new Date('2026-12-31T06:00:00Z');
const at = (iso: string) => ({ releaseAt: new Date(iso) });

describe('new & coming', () => {
  it('lists the soonest release first and leaves the list it was given alone', () => {
    const list = sampleComing(now);
    const before = list.map(x => x.title.id);
    expect(upcoming(list, now).map(x => x.title.id)).toEqual(['the-wife', 'oic-gadafi', 'rosa-adare']);
    expect(list.map(x => x.title.id)).toEqual(before);
  });

  it('drops a title the moment it is released', () => {
    expect(upcoming([at('2026-12-31T05:59:59Z'), at('2026-12-31T06:00:00Z')], now)).toEqual([]);
    expect(upcoming([at('2026-12-31T06:00:01Z')], now)).toHaveLength(1);
  });

  it('never calls a title new while it is still to come', () => {
    const titles = [{ id: 'a', isNew: true }, { id: 'b', weekly: true }, { id: 'c' }, { id: 'd', isNew: true }];
    expect(fresh(titles, ['d']).map(x => x.id)).toEqual(['a', 'b']);
  });
});
