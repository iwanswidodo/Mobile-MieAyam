import type {Transaction} from '../types/pos';

export type ReceiptSettings = {
  storeName: string;
  tagline: string;
  address: string;
  phone: string;
  headerNote: string;
  footerMessage: string;
  showReceiptNumber: boolean;
  showDate: boolean;
  showSubtotal: boolean;
  showPaymentDetails: boolean;
};

export const DEFAULT_RECEIPT_SETTINGS: ReceiptSettings = {
  storeName: 'MIE AYAM PAK DE SURYA',
  tagline: 'LEZAT - HALAL - BERKAH',
  address: '',
  phone: '',
  headerNote: '',
  footerMessage: 'Terima kasih atas pesanan Anda!',
  showReceiptNumber: true,
  showDate: true,
  showSubtotal: true,
  showPaymentDetails: true,
};

const WIDTH = 32;

function rule(char = '-'): string {
  return char.repeat(WIDTH);
}

function printerSafe(value: string): string {
  return value
    .replace(/\u00a0/g, ' ')
    .replace(/[–—−]/g, '-')
    .replace(/[•·]/g, '*')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/[\r\n\t]/g, ' ')
    .trim();
}

function wrap(value: string, width = WIDTH): string[] {
  const clean = printerSafe(value);
  if (!clean) return [];

  const words = clean.split(/\s+/);
  const result: string[] = [];
  let line = '';

  for (const word of words) {
    if (word.length > width) {
      if (line) {
        result.push(line);
        line = '';
      }
      for (let offset = 0; offset < word.length; offset += width) {
        result.push(word.slice(offset, offset + width));
      }
      continue;
    }

    if (!line) {
      line = word;
    } else if (line.length + 1 + word.length <= width) {
      line += ' ' + word;
    } else {
      result.push(line);
      line = word;
    }
  }

  if (line) result.push(line);
  return result;
}

function fit(value: string, width = WIDTH): string {
  const clean = printerSafe(value);
  return clean.length > width ? clean.slice(0, width) : clean;
}

function center(value: string, width = WIDTH): string {
  const clean = fit(value, width);
  const left = Math.floor((width - clean.length) / 2);
  return ' '.repeat(left) + clean;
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

export function formatReceipt(
  transaction: Transaction,
  settings: ReceiptSettings = DEFAULT_RECEIPT_SETTINGS,
): string {
  const date = new Date(transaction.createdAt).toLocaleString('id-ID', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

  const lines: string[] = [
    center(settings.storeName.toUpperCase()),
    ...(settings.tagline.trim() ? wrap(settings.tagline).map(line => center(line)) : []),
    ...(settings.address.trim() ? wrap(settings.address) : []),
    ...(settings.phone.trim() ? wrap('WA: ' + settings.phone) : []),
    ...(settings.headerNote.trim() ? wrap(settings.headerNote) : []),
    rule('='),
    'STRUK PEMBAYARAN',
    ...(settings.showReceiptNumber ? [fit('No: ' + transaction.id.slice(-12).toUpperCase())] : []),
    ...(settings.showDate ? [fit(date)] : []),
    rule(),
  ];

  transaction.items.forEach(item => {
    lines.push(...wrap(item.name));
    lines.push(twoColumns(
      String(item.quantity) + ' x ' + rupiah(item.unitPrice),
      rupiah(item.quantity * item.unitPrice),
    ));
  });

  lines.push(rule());
  if (settings.showSubtotal) {
    lines.push(twoColumns('SUBTOTAL', rupiah(transaction.subtotal)));
  }
  lines.push(twoColumns('TOTAL', rupiah(transaction.total)));
  if (settings.showPaymentDetails) {
    lines.push(twoColumns('TUNAI', rupiah(transaction.amountReceived)));
    lines.push(twoColumns('KEMBALIAN', rupiah(transaction.change)));
  }
  lines.push(rule('='));
  if (settings.footerMessage.trim()) {
    lines.push(...wrap(settings.footerMessage));
  }
  lines.push('', '', '');

  return lines.map(printerSafe).join('\r\n');
}
