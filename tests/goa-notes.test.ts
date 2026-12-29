import { describe, expect, it } from 'vitest';
import { pickLandmark } from '../lib/city-photo';
import { placeCode } from '../lib/home';
import { mapsQuery, mapsUrl } from '../lib/maps';

const thumb = (file: string, w = 1200, h = 800) => ({ source: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${file}/1200px-${file}`, width: w, height: h });

describe('place codes on the ticket', () => {
  it('uses Goa’s airport code for North and South Goa', () => {
    expect(placeCode('North Goa')).toBe('GOI');
    expect(placeCode('South Goa')).toBe('GOI');
    expect(placeCode('Bengaluru')).toBe('BLR');
    expect(placeCode('Gmunden')).toBe('GMU');
  });
});

describe('Google Maps links', () => {
  it('finds a hotel by name and city when there is no address', () => {
    expect(mapsQuery({ type: 'hotel', title: 'Vrihi Luxury A-Frames', address: null, route: null }, 'North Goa')).toBe('Vrihi Luxury A-Frames, North Goa');
  });
  it('sends a flight to where it leaves from', () => {
    expect(mapsQuery({ type: 'flight', title: 'Bengaluru → Goa (South)', address: 'Kempegowda International Airport Bengaluru Terminal 1', route: 'BLR → GOI' })).toBe('Kempegowda International Airport Bengaluru Terminal 1');
    expect(mapsQuery({ type: 'flight', title: 'Goa (South) → Bengaluru', address: null, route: 'GOI → BLR' })).toBe('GOI airport');
  });
  it('builds a Google Maps search link', () => {
    expect(mapsUrl({ type: 'hotel', title: 'Spiegel Canal Rooms', address: 'Spiegelgracht 14, Amsterdam', route: null }))
      .toBe('https://www.google.com/maps/search/?api=1&query=Spiegel%20Canal%20Rooms%2C%20Spiegelgracht%2014%2C%20Amsterdam');
  });
});

describe('landmark photo for a stop', () => {
  it('picks the most-read landmark with a real photo', () => {
    const best = pickLandmark([
      { pageid: 1, title: 'Big Ben', thumbnail: thumb('Big_Ben.jpg'), pageviews: { a: 9000, b: 8000 } },
      { pageid: 2, title: 'Trafalgar Square', thumbnail: thumb('Trafalgar.jpg'), pageviews: { a: 4000 } },
      { pageid: 3, title: 'City of Westminster', description: 'London borough', thumbnail: thumb('Westminster_location_map.svg.png'), pageviews: { a: 99999 } },
    ]);
    expect(best?.title).toBe('Big Ben');
  });
  it('skips districts, maps and tall or small images', () => {
    const best = pickLandmark([
      { pageid: 1, title: 'North Goa district', thumbnail: thumb('Goa_beach.jpg'), pageviews: { a: 50000 } },
      { pageid: 2, title: 'Fort Aguada', thumbnail: thumb('Fort_Aguada.jpg'), pageviews: { a: 3000 } },
      { pageid: 3, title: 'Some temple', thumbnail: thumb('Temple.jpg', 600, 1200), pageviews: { a: 9000 } },
      { pageid: 4, title: 'Calangute', thumbnail: thumb('Calangute_map.png'), pageviews: { a: 9000 } },
      { pageid: 5, title: 'Mapusa market', thumbnail: thumb('Mapusa_market.jpg'), pageviews: { a: 2000 } },
    ]);
    expect(best?.title).toBe('Fort Aguada');
  });
  it('returns nothing when no page has a usable photo', () => {
    expect(pickLandmark([{ pageid: 1, title: 'Somewhere' }])).toBeNull();
  });
});
