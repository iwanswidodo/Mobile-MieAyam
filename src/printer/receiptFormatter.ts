import type {Transaction} from '../types/pos';
import {formatRupiah} from '../utils/money';

const WIDTH = 32;

function rule(char = '-'): string {
  return char.repeat(WIDTH);
}

function fit(value: string, width = WIDTH): string {
  const clean = value.replace(/[\\r\\n\\t]/g, ' ').trim();
  return clean.length > width ? clean.slice(0, width) : clean;
}

function twoColumns(left: string, right: string): string {
  const a = fit(left, WIDTH - Math.min(right.length, WIDTH - 1));
  const b = fit(right);
  return a.padEnd(Math.max(0, WIDTH - b.length)) + b;
}

export function formatReceipt(transaction: Transaction): string {
  const date = new Date(transaction.createdAt).toLocaleString('id-ID', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const lines: string[] = [
    '\\x1b\\x61\\x01',
    'MIE AYAM PAK DE SURYA',
    'LEZAT • HALAL • BERKAH',
    '\\x1b\\x61\\x00',
    rule('='),
    'STRUK PEMBAYARAN',
    fit('No: ' + transaction.id.slice(-12).toUpperCase()),
    fit(date),
    rule(),
  ];

  transaction.items.forEach(item => {
    lines.push(fit(item.name));
    lines.push(twoColumns(
      item.quantity + ' x ' + formatRupiah(item.unitPrice),
      formatRupiah(item.quantity * item.unitPrice),
    ));
  });

  lines.push(rule());
  lines.push(twoColumns('SUBTOTAL', formatRupiah(transaction.subtotal)));
  lines.push(twoColumns('TOTAL', formatRupiah(transaction.total)));
  lines.push(twoColumns('TUNAI', formatRupiah(transaction.amountReceived)));
  lines.push(twoColumns('KEMBALIAN', formatRupiah(transaction.change)));
  lines.push(rule('='));
  lines.push('Terima kasih atas pesanan Anda!');
  lines.push('Semoga hari Anda menyenangkan.');
  lines.push('', '', '');
  return lines.join('\\n');
}
