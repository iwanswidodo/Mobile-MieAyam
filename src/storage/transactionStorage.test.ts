import AsyncStorage from '@react-native-async-storage/async-storage';
import {getTransactions, replaceTransactions, saveTransaction} from './transactionStorage';
import type {Transaction} from '../types/pos';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const transaction: Transaction = {
  id: 'local-test-1',
  createdAt: '2026-12-13T10:00:00.000Z',
  items: [{productId: '1', name: 'Mie Ayam', unitPrice: 10000, quantity: 2}],
  subtotal: 20000,
  total: 20000,
  paymentMethod: 'cash',
  amountReceived: 25000,
  change: 5000,
  syncStatus: 'pending',
};

describe('transaction storage', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('returns an empty list when there are no saved transactions', async () => {
    await expect(getTransactions()).resolves.toEqual([]);
  });

  it('saves a transaction and reads it back', async () => {
    await saveTransaction(transaction);
    await expect(getTransactions()).resolves.toEqual([transaction]);
  });

  it('keeps newest transactions first', async () => {
    const older = {...transaction, id: 'older'};
    const newer = {...transaction, id: 'newer'};
    await replaceTransactions([older]);
    await saveTransaction(newer);
    await expect(getTransactions()).resolves.toEqual([newer, older]);
  });

  it('returns an empty list for malformed stored JSON', async () => {
    await AsyncStorage.setItem('@pak-de-surya/transactions/v1', '{invalid');
    await expect(getTransactions()).resolves.toEqual([]);
  });
});
