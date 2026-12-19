import { describe, expect, it, vi } from 'vitest';
import { dedupe, findCities, fromMeteo, fromPhoton } from '@/lib/places-server';

const photon: { features: { geometry: { coordinates: [number, number] }; properties: Record<string, string> }[] } = { features: [
  { geometry: { coordinates: [77.59, 12.97] }, properties: { name: 'Bengaluru', state: 'Karnataka', country: 'India', countrycode: 'in' } },
  { geometry: { coordinates: [77.59, 12.97] }, properties: { name: 'Bengaluru', state: 'Karnataka', country: 'India', countrycode: 'in' } },
  { geometry: { coordinates: [0, 0] }, properties: { name: 'No country' } },
] };
const meteo = { results: [{ name: 'Bengaluru', admin1: 'Karnataka', country: 'India', country_code: 'IN', latitude: 12.97, longitude: 77.59 }] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('place search on the server', () => {
  it('reads Photon results, drops incomplete ones and repeats', () => {
    const hits = dedupe(fromPhoton(photon));
    expect(hits).toEqual([{ name: 'Bengaluru', detail: 'Karnataka, India', country: 'IN', lat: 12.97, lng: 77.59 }]);
  });

  it('reads Open-Meteo results in the same shape', () => {
    expect(fromMeteo(meteo)).toEqual([{ name: 'Bengaluru', detail: 'Karnataka, India', country: 'IN', lat: 12.97, lng: 77.59 }]);
  });

  it('uses Photon when it answers', async () => {
    const f = vi.fn().mockResolvedValueOnce(json(photon));
    const r = await findCities('Bengaluru', f as unknown as typeof fetch);
    expect(r.source).toBe('photon');
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('falls back to Open-Meteo when Photon is down', async () => {
    const f = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json(meteo));
    const r = await findCities('Bengaluru', f as unknown as typeof fetch);
    expect(r.source).toBe('open-meteo');
    expect(r.hits[0].name).toBe('Bengaluru');
  });

  it('falls back to Open-Meteo when Photon finds nothing', async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ features: [] })).mockResolvedValueOnce(json(meteo));
    expect((await findCities('Bengaluru', f as unknown as typeof fetch)).hits).toHaveLength(1);
  });

  it('fails only when both services are unreachable', async () => {
    const f = vi.fn().mockRejectedValue(new Error('network'));
    await expect(findCities('Bengaluru', f as unknown as typeof fetch)).rejects.toThrow();
  });
});
