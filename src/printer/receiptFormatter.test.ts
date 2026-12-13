import {formatReceipt, DEFAULT_RECEIPT_SETTINGS} from './receiptFormatter';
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
  it('includes order, item, total, cash and change details by default', () => {
    const receipt = formatReceipt(transaction);
    expect(receipt).toContain('STRUK PEMBAYARAN');
    expect(receipt).toContain('MIE AYAM PAK DE SURYA');
    expect(receipt).toContain('Mie Jebew Asin');
    expect(receipt).toContain('SUBTOTAL');
    expect(receipt).toContain('TOTAL');
    expect(receipt).toContain('TUNAI');
    expect(receipt).toContain('KEMBALIAN');
    expect(receipt).toContain('Rp 20,000');
    expect(receipt).toContain('Rp 50,000');
    expect(receipt).toContain('Rp 30,000');
  });

  it('uses custom store details and footer', () => {
    const receipt = formatReceipt(transaction, {
      ...DEFAULT_RECEIPT_SETTINGS,
      storeName: 'TOKO IWAN',
      tagline: 'MIE ENAK',
      address: 'Jalan Melati 10',
      phone: '08123456789',
      headerNote: 'Pesan antar tersedia',
      footerMessage: 'Terima kasih!',
    });
    expect(receipt).toContain('TOKO IWAN');
    expect(receipt).toContain('Jalan Melati 10');
    expect(receipt).toContain('WA: 08123456789');
    expect(receipt).toContain('Pesan antar tersedia');
    expect(receipt).toContain('Terima kasih!');
  });

  it('hides optional transaction fields when disabled', () => {
    const receipt = formatReceipt(transaction, {
      ...DEFAULT_RECEIPT_SETTINGS,
      showReceiptNumber: false,
      showDate: false,
      showSubtotal: false,
      showPaymentDetails: false,
    });
    expect(receipt).not.toContain('No:');
    expect(receipt).not.toContain('SUBTOTAL');
    expect(receipt).not.toContain('TUNAI');
    expect(receipt).not.toContain('KEMBALIAN');
    expect(receipt).toContain('TOTAL');
  });

  it('uses plain text without ESC/POS alignment control codes', () => {
    const receipt = formatReceipt(transaction);
    expect(receipt).not.toContain('\x1b');
    expect(receipt).not.toContain('\x01');
  });

  it('uses CRLF line breaks between receipt rows', () => {
    expect(formatReceipt(transaction)).toContain('MIE AYAM PAK DE SURYA\r\n');
  });

  it('keeps every printable line within the 32-character paper width', () => {
    const receipt = formatReceipt(transaction);
    receipt.split('\r\n').forEach(line => {
      expect(line.length).toBeLessThanOrEqual(32);
    });
  });
});
