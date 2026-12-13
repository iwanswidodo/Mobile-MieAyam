import type {Transaction} from '../types/pos';

// Rongta RPP02N 58mm: conservative 32-character line width.
const WIDTH = 32;

function rule(char = '-'): string {
  return char.repeat(WIDTH);
}

function printerSafe(value: string): string {
  // Keep output in the printer's basic single-byte character set.
  // Avoid NBSP, bullets, typographic punctuation and embedded control codes.
  return value
    .replace(/\\u00a0/g, ' ')
    .replace(/[–—−]/g, '-')
    .replace(/[•·]/g, '*')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\\x20-\\x7E]/g, '?')
    .replace(/[\\r\\n\\t]/g, ' ')
    .trim();
}

function fit(value: string, width = WIDTH): string {
  const clean = printerSafe(value);
  return clean.length > width ? clean.slice(0, width) : clean;
}

function rupiah(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? Math.round(amount) : 0;
  return 'Rp ' + safeAmount.toLocaleString('en-US');
}

function twoColumns(left: string, right: string): string {
  const b = fit(right);
  const a = fit(left, Math.max(1, WIDTH - b.length - 1));
  return a.padEnd(Math.max(1, WIDTH - b.length)) + b;
}

export function formatReceipt(transaction: Transaction): string {
  const date = new Date(transaction.createdAt).toLocaleString('id-ID', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  const lines: string[] = [
    'MIE AYAM PAK DE SURYA',
    'LEZAT - HALAL - BERKAH',
    rule('='),
    'STRUK PEMBAYARAN',
    fit('No: ' + transaction.id.slice(-12).toUpperCase()),
    fit(date),
    rule(),
  ];

  transaction.items.forEach(item => {
    lines.push(fit(item.name));
    lines.push(twoColumns(
      String(item.quantity) + ' x ' + rupiah(item.unitPrice),
      rupiah(item.quantity * item.unitPrice),
    ));
  });

  lines.push(rule());
  lines.push(twoColumns('SUBTOTAL', rupiah(transaction.subtotal)));
  lines.push(twoColumns('TOTAL', rupiah(transaction.total)));
  lines.push(twoColumns('TUNAI', rupiah(transaction.amountReceived)));
  lines.push(twoColumns('KEMBALIAN', rupiah(transaction.change)));
  lines.push(rule('='));
  lines.push('Terima kasih atas pesanan Anda!');
  lines.push('Semoga hari Anda menyenangkan.');
  lines.push('', '', '');

  // CRLF is more consistently handled by ESC/POS-compatible thermal printers.
  return lines.map(printerSafe).join('\\r\\n');
}
