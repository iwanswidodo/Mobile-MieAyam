import AsyncStorage from '@react-native-async-storage/async-storage';
import {API_BASE_URL} from '../config/api';
import type {Transaction} from '../types/pos';

const TOKEN_KEY = '@pak-de-surya/cashier-token/v1';
const USERNAME_KEY = '@pak-de-surya/cashier-username/v1';

type LoginResponse = {token: string; username: string; expiresAt: number};
export type SyncResult = {id: string; status: 'synced' | 'already_synced' | 'rejected'; serverId?: number; error?: {code: string; message: string}};

function apiUrl(path: string): string {
  if (!API_BASE_URL) throw new Error('API_BASE_URL belum dikonfigurasi.');
  return API_BASE_URL.replace(/\/$/, '') + path;
}

export async function loginCashier(username: string, password: string): Promise<LoginResponse> {
  const response = await fetch(apiUrl('/api/cashier/login'), {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({username, password}),
  });
  if (!response.ok) throw new Error(response.status === 401 ? 'Username atau password kasir salah.' : 'Login gagal. HTTP ' + response.status);
  const result: LoginResponse = await response.json();
  if (!result.token) throw new Error('Token kasir tidak diterima dari server.');
  await AsyncStorage.multiSet([[TOKEN_KEY, result.token], [USERNAME_KEY, result.username]]);
  return result;
}

export async function getCashierSession(): Promise<{token: string; username: string} | null> {
  const values = await AsyncStorage.multiGet([TOKEN_KEY, USERNAME_KEY]);
  const token = values[0][1];
  if (!token) return null;
  return {token, username: values[1][1] || ''};
}

export async function logoutCashier(): Promise<void> {
  await AsyncStorage.multiRemove([TOKEN_KEY, USERNAME_KEY]);
}

export async function syncTransactions(token: string, transactions: Transaction[]): Promise<SyncResult[]> {
  if (transactions.length === 0) return [];
  const allResults: SyncResult[] = [];
  for (let offset = 0; offset < transactions.length; offset += 100) {
    const batch = transactions.slice(offset, offset + 100);
    const response = await fetch(apiUrl('/api/transactions/sync'), {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token},
      body: JSON.stringify({transactions: batch.map(tx => ({
        id: tx.id,
        createdAt: tx.createdAt,
        items: tx.items,
        subtotal: tx.subtotal,
        total: tx.total,
        paymentMethod: tx.paymentMethod,
        amountReceived: tx.amountReceived,
        change: tx.change,
      }))}),
    });
    if (response.status === 401) throw new Error('Sesi kasir berakhir. Silakan login kembali.');
    if (!response.ok) throw new Error('Sinkronisasi gagal. HTTP ' + response.status);
    const body: {results: SyncResult[]} = await response.json();
    allResults.push(...(body.results || []));
  }
  return allResults;
}
