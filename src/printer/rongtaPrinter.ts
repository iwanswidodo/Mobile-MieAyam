import {NativeModules, PermissionsAndroid, Platform} from 'react-native';

export type PairedPrinter = {name: string; address: string};

type RongtaNativeModule = {
  getPairedDevices(): Promise<PairedPrinter[]>;
  printText(address: string, text: string): Promise<boolean>;
  printTextWithLogo(address: string, logoBase64: string, text: string): Promise<boolean>;
};

const nativePrinter = NativeModules.RongtaPrinter as RongtaNativeModule | undefined;

async function ensureBluetoothPermission(): Promise<void> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 31) return;
  const permission = PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT;
  const granted = await PermissionsAndroid.request(permission, {
    title: 'Izin Bluetooth',
    message: 'Aplikasi membutuhkan izin Bluetooth untuk terhubung ke printer Rongta.',
    buttonPositive: 'Izinkan',
    buttonNegative: 'Tolak',
  });
  if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('Izin Bluetooth tidak diberikan.');
  }
}

export async function getPairedPrinters(): Promise<PairedPrinter[]> {
  if (!nativePrinter) throw new Error('Modul printer belum tersedia. Build ulang aplikasi Android.');
  await ensureBluetoothPermission();
  return nativePrinter.getPairedDevices();
}

export async function printReceipt(address: string, receipt: string): Promise<void> {
  if (!nativePrinter) throw new Error('Modul printer belum tersedia. Build ulang aplikasi Android.');
  await ensureBluetoothPermission();
  await nativePrinter.printText(address, receipt);
}

export async function printReceiptWithLogo(address: string, logoBase64: string, receipt: string): Promise<void> {
  if (!nativePrinter) throw new Error('Modul printer belum tersedia. Build ulang aplikasi Android.');
  await ensureBluetoothPermission();
  await nativePrinter.printTextWithLogo(address, logoBase64, receipt);
}
