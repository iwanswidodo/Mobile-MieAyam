import {formatReceipt} from './receiptFormatter';
import type {Transaction} from '../types/pos';

const transaction: Transaction = {
  id: 'local-1234567890-abcd',
  createdAt: '2026-12-13T03:00:00.000Z',
  items: [
    {productId: '1', name: 'Mie Jebew Asin', unitPrice: 10000, quantity: 2},
  ],
  subtotal: 20000,
  total: 20000,
  paymentMethod: 'cash',
  amountReceived: 50000,
  change: 30000,
  syncStatus: 'pending',
};

describe('Rongta receipt formatter', () => {
  it('includes order, item, total, cash and change details', () => {
    const receipt = formatReceipt(transaction);
    expect(receipt).toContain('STRUK PEMBAYARAN');
    expect(receipt).toContain('Mie Jebew Asin');
    expect(receipt).toContain('SUBTOTAL');
    expect(receipt).toContain('TOTAL');
    expect(receipt).toContain('TUNAI');
    expect(receipt).toContain('KEMBALIAN');
    expect(receipt).toContain('Rp 20,000');
    expect(receipt).toContain('Rp 50,000');
    expect(receipt).toContain('Rp 30,000');
  });

  it('uses plain text without ESC/POS alignment control codes', () => {
    const receipt = formatReceipt(transaction);
    expect(receipt).not.toContain('\\x1b');
    expect(receipt).not.toContain('\\x01');
  });

  it('uses CRLF line breaks between receipt rows', () => {
    expect(formatReceipt(transaction)).toContain('MIE AYAM PAK DE SURYA\\r\\n');
  });

  it('keeps every printable line within the 32-character paper width', () => {
    const receipt = formatReceipt(transaction);
    receipt.split('\\r\\n').forEach(line => {
      expect(line.length).toBeLessThanOrEqual(32);
    });
  });
});
