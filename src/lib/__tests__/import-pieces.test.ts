jest.mock('@/lib/supabase', () => ({ supabase: {}, PHOTO_BUCKET: 'recipe-photos' }));
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('@/data/query', () => ({ keys: {} }));

import { pieceRects } from '@/data/imports';

describe('pieceRects', () => {
  it('never upscales a normal photo', () => {
    expect(pieceRects(1080, 1440)).toEqual({ w: 1080, h: 1440, pieces: [{ y: 0, height: 1440 }] });
  });

  it('shrinks wide photos to 1500 px', () => {
    const r = pieceRects(4000, 3000);
    expect(r.w).toBe(1500);
    expect(r.pieces).toHaveLength(1);
  });

  it('cuts a long screenshot into overlapping pieces that cover it all', () => {
    const r = pieceRects(1080, 9000);
    expect(r.pieces.length).toBeGreaterThan(3);
    for (const p of r.pieces) expect(p.height).toBeLessThanOrEqual(2400);
    const last = r.pieces[r.pieces.length - 1];
    expect(last.y + last.height).toBe(9000);
    for (let i = 1; i < r.pieces.length; i++) expect(r.pieces[i].y).toBeLessThan(r.pieces[i - 1].y + r.pieces[i - 1].height);
  });
});
