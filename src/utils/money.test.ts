import {calculateChange, formatRupiah} from './money';

describe('money utilities', () => {
  it('calculates exact change', () => {
    expect(calculateChange(20000, 15000)).toBe(5000);
  });

  it('returns zero when payment equals total', () => {
    expect(calculateChange(15000, 15000)).toBe(0);
  });

  it('never returns negative change for insufficient payment', () => {
    expect(calculateChange(10000, 15000)).toBe(0);
  });

  it('formats Indonesian rupiah without decimal places', () => {
    expect(formatRupiah(10000)).toContain('10.000');
  });
});
