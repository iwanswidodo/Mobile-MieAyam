import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import {
  Alert,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {initialCatalog} from './data/catalog';
import type {CartItem, Product, Transaction} from './types/pos';
import {getTransactions, replaceTransactions, saveTransaction} from './storage/transactionStorage';
import {calculateChange, formatRupiah} from './utils/money';
import {getPairedPrinters, printReceipt, printReceiptWithLogo, type PairedPrinter} from './printer/rongtaPrinter';
import {RECEIPT_LOGO_BASE64} from './printer/receiptLogo';
import {formatReceipt, DEFAULT_RECEIPT_SETTINGS, type ReceiptSettings} from './printer/receiptFormatter';
import {API_BASE_URL} from './config/api';
import {getCashierSession, loginCashier, logoutCashier, syncTransactions} from './services/syncService';
import type {SyncResult} from './services/syncService';

type Tab = 'home' | 'cashier' | 'history' | 'settings';
const RECEIPT_SETTINGS_KEY = '@pak-de-surya/receipt-settings/v1';
type ApiProduct = {id:number;name:string;category:string;variant?:string;price:number;imageUrl?:string;active:boolean};

const colors = {
  background: '#F7F1E8',
  surface: '#FFFFFF',
  brown: '#493326',
  brownSoft: '#8A684E',
  text: '#3D332D',
  muted: '#887B70',
  line: '#EDE3D8',
  accent: '#C77B43',
  accentLight: '#F5E5D5',
  green: '#47765B',
  red: '#A94438',
};

function SectionTitle({title, action}: {title: string; action?: string}) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action ? <Text style={styles.sectionAction}>{action}</Text> : null}
    </View>
  );
}

function StatCard({label, value, hint}: {label: string; value: string; hint: string}) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statHint}>{hint}</Text>
    </View>
  );
}

function HomeScreen({navigate, transactions}: {navigate: (tab: Tab) => void; transactions: Transaction[]}) {
  const today = new Date().toDateString();
  const todays = transactions.filter(item => new Date(item.createdAt).toDateString() === today);
  const revenue = todays.reduce((sum, item) => sum + item.total, 0);
  const average = todays.length ? Math.round(revenue / todays.length) : 0;

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.greetingRow}>
        <View>
          <Text style={styles.eyebrow}>MIE AYAM PAK DE SURYA</Text>
          <Text style={styles.greeting}>Selamat datang!</Text>
          <Text style={styles.dateText}>Ringkasan usaha hari ini</Text>
        </View>
        <View style={styles.avatar}><Text style={styles.avatarText}>PD</Text></View>
      </View>
      <View style={styles.revenueCard}>
        <View style={styles.revenueTop}>
          <Text style={styles.revenueLabel}>PENJUALAN HARI INI</Text>
          <Text style={styles.livePill}>● HARI INI</Text>
        </View>
        <Text style={styles.revenueValue}>{formatRupiah(revenue)}</Text>
        <Text style={styles.revenueHint}>{todays.length ? 'Berdasarkan transaksi tersimpan di perangkat' : 'Belum ada transaksi tercatat'}</Text>
        <View style={styles.revenueDivider} />
        <View style={styles.revenueFooter}>
          <Text style={styles.revenueFooterText}>Total transaksi</Text>
          <Text style={styles.revenueFooterValue}>{todays.length} pesanan</Text>
        </View>
      </View>
      <SectionTitle title="Ringkasan" />
      <View style={styles.statsGrid}>
        <StatCard label="Pesanan selesai" value={String(todays.length)} hint="Hari ini" />
        <StatCard label="Rata-rata pesanan" value={formatRupiah(average)} hint="Hari ini" />
      </View>
      <SectionTitle title="Menu utama" />
      <View style={styles.actionGrid}>
        <TouchableOpacity style={styles.actionCard} activeOpacity={0.8} onPress={() => navigate('cashier')}>
          <View style={[styles.actionIcon, {backgroundColor: colors.accentLight}]}><Text style={styles.actionEmoji}>＋</Text></View>
          <Text style={styles.actionTitle}>Kasir</Text>
          <Text style={styles.actionDescription}>Buat pesanan baru</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionCard} activeOpacity={0.8} onPress={() => navigate('history')}>
          <View style={[styles.actionIcon, {backgroundColor: '#E5EEE7'}]}><Text style={styles.actionEmoji}>▤</Text></View>
          <Text style={styles.actionTitle}>Riwayat</Text>
          <Text style={styles.actionDescription}>Lihat transaksi</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.noticeCard}>
        <Text style={styles.noticeTitle}>Mode offline-first</Text>
        <Text style={styles.noticeText}>Transaksi disimpan di perangkat terlebih dahulu, lalu dikirim ke server saat koneksi tersedia.</Text>
      </View>
    </ScrollView>
  );
}

function CashierScreen({
  catalog,
  addedMessage,
  onRefreshCatalog,
  loadingCatalog,
  cart,
  onAdd,
  onIncrease,
  onDecrease,
  onRemove,
  onCheckout,
}: {
  catalog: Product[];
  addedMessage: string;
  onRefreshCatalog: () => void;
  loadingCatalog: boolean;
  cart: CartItem[];
  onAdd: (product: Product) => void;
  onIncrease: (productId: string) => void;
  onDecrease: (productId: string) => void;
  onRemove: (productId: string) => void;
  onCheckout: () => void;
}) {
  const total = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.greeting}>Kasir</Text>
      <Text style={styles.dateText}>Pilih produk untuk membuat pesanan</Text>
      <View style={styles.catalogCard}>
        <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}><SectionTitle title="Katalog produk" /><TouchableOpacity onPress={onRefreshCatalog}><Text style={styles.sectionAction}>{loadingCatalog?"Memuat...":"↻ Refresh"}</Text></TouchableOpacity></View>
        {catalog.length === 0 ? (
          <View style={styles.emptyCatalog}>
            <Text style={styles.emptyIcon}>▦</Text>
            <Text style={styles.emptyTitle}>Belum ada produk</Text>
            <Text style={styles.emptyText}>{loadingCatalog?"Mengambil produk dari server...":"Belum ada produk dari server. Periksa koneksi backend atau data produk di dashboard."}</Text>
          </View>
         ) : (
          Object.entries(catalog.filter(product => product.available).reduce<Record<string,Product[]>>((groups, product) => {
            const category=(product.category || 'Lainnya').trim();
            (groups[category] ||= []).push(product);
            return groups;
          },{})).sort(([a],[b])=>a.localeCompare(b,'id')).map(([category,products])=>(
            <View key={category} style={{marginTop:12}}>
              <Text style={{fontSize:14,fontWeight:'900',color:colors.brown,marginBottom:5}}>{category}</Text>
              {products.map(product=>(
                <TouchableOpacity key={product.id} style={styles.productRow} onPress={()=>onAdd(product)}>
                  {product.imageUrl ? <Image source={{uri:product.imageUrl}} style={{width:50,height:50,borderRadius:9,marginRight:10}} /> : null}
                  <View style={styles.productInfo}><Text style={styles.productName}>{product.name}</Text><Text style={styles.productPrice}>{formatRupiah(product.price)}</Text></View>
                  <Text style={styles.addButton}>＋</Text>
                </TouchableOpacity>
              ))}
            </View>
          ))
        )}
      </View>
      {addedMessage ? <View style={{backgroundColor:'#E5EEE7',padding:11,borderRadius:11,marginTop:12}}><Text style={{fontSize:12,fontWeight:'700',color:colors.green}}>✓ {addedMessage}</Text></View> : null}
      <View style={styles.cartCard}>
        <View style={styles.cartHeading}>
          <Text style={styles.sectionTitle}>Keranjang</Text>
          <Text style={styles.cartCount}>{count} item</Text>
        </View>
        {cart.length === 0 ? (
          <Text style={styles.emptyCart}>Belum ada produk dipilih.</Text>
        ) : cart.map(item => (
          <View key={item.productId} style={styles.cartRow}>
            <View style={styles.cartItemInfo}>
              <Text style={styles.cartItemName}>{item.name}</Text>
              <Text style={styles.cartItemPrice}>{formatRupiah(item.unitPrice)} / item</Text>
              <TouchableOpacity onPress={() => onRemove(item.productId)}><Text style={styles.removeText}>Hapus</Text></TouchableOpacity>
            </View>
            <View style={styles.quantityControl}>
              <TouchableOpacity style={styles.quantityButton} onPress={() => onDecrease(item.productId)}><Text style={styles.quantityButtonText}>−</Text></TouchableOpacity>
              <Text style={styles.quantityText}>{item.quantity}</Text>
              <TouchableOpacity style={styles.quantityButton} onPress={() => onIncrease(item.productId)}><Text style={styles.quantityButtonText}>＋</Text></TouchableOpacity>
            </View>
          </View>
        ))}
        <View style={styles.totalLine}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>{formatRupiah(total)}</Text>
        </View>
        <TouchableOpacity style={[styles.primaryButton, cart.length === 0 && styles.disabledButton]} disabled={cart.length === 0} onPress={onCheckout}>
          <Text style={styles.primaryButtonText}>Lanjut ke pembayaran</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

function PaymentScreen({total, onBack, onComplete, saving}: {total: number; onBack: () => void; onComplete: (amount: number) => Promise<void>; saving: boolean}) {
  const [amountText, setAmountText] = useState('');
  const amount = Number(amountText.replace(/[^0-9]/g, '')) || 0;
  const change = calculateChange(amount, total);
  const valid = amount >= total && total > 0;

  return (
    <View style={styles.paymentScreen}>
      <TouchableOpacity onPress={onBack}><Text style={styles.backText}>‹ Kembali ke keranjang</Text></TouchableOpacity>
      <Text style={styles.greeting}>Pembayaran</Text>
      <Text style={styles.dateText}>Metode pembayaran: Tunai</Text>
      <View style={styles.paymentCard}>
        <Text style={styles.statLabel}>TOTAL TAGIHAN</Text>
        <Text style={styles.paymentTotal}>{formatRupiah(total)}</Text>
        <Text style={styles.inputLabel}>Uang diterima</Text>
        <TextInput
          value={amountText}
          onChangeText={value => setAmountText(value.replace(/[^0-9]/g, ''))}
          keyboardType="number-pad"
          placeholder="Masukkan nominal"
          placeholderTextColor="#A99B90"
          style={styles.moneyInput}
        />
        <View style={styles.changeRow}>
          <Text style={styles.totalLabel}>Kembalian</Text>
          <Text style={styles.changeValue}>{formatRupiah(change)}</Text>
        </View>
        <TouchableOpacity style={[styles.primaryButton, (!valid || saving) && styles.disabledButton]} disabled={!valid || saving} onPress={() => onComplete(amount)}>
          <Text style={styles.primaryButtonText}>{saving ? 'Menyimpan transaksi...' : 'Selesaikan & simpan transaksi'}</Text>
        </TouchableOpacity>
        {!valid && amountText.length > 0 ? <Text style={styles.validationText}>Nominal pembayaran kurang dari total tagihan.</Text> : null}
      </View>
      <Text style={styles.offlineNote}>Transaksi akan disimpan di perangkat ini. Pastikan data pembayaran sudah benar sebelum menyelesaikan.</Text>
    </View>
  );
}

function HistoryScreen({transactions,onPrint,printingId}: {transactions: Transaction[];onPrint:(transaction:Transaction)=>void;printingId:string}) {
  const pendingCount=transactions.filter(item=>item.syncStatus==='pending').length;
  const syncedCount=transactions.filter(item=>item.syncStatus==='synced').length;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.greeting}>Riwayat Transaksi</Text>
      <Text style={styles.dateText}>Data transaksi yang tersimpan di perangkat</Text>
      <View style={styles.paymentCard}>
        <Text style={styles.sectionTitle}>Ringkasan sinkronisasi</Text>
        <View style={styles.syncSummaryRow}><Text style={styles.dateText}>Menunggu sinkronisasi</Text><Text style={styles.syncSummaryValue}>{pendingCount} transaksi</Text></View>
        <View style={styles.syncSummaryRow}><Text style={styles.dateText}>Tersinkron</Text><Text style={styles.syncSummaryValue}>{syncedCount} transaksi</Text></View>
      </View>
      {transactions.length === 0 ? (
        <View style={styles.emptyHistory}>
          <Text style={styles.emptyIcon}>▤</Text>
          <Text style={styles.emptyTitle}>Belum ada transaksi</Text>
          <Text style={styles.emptyText}>Transaksi yang selesai dibayar akan tampil di halaman ini.</Text>
        </View>
      ) : transactions.map(transaction => (
        <View key={transaction.id} style={styles.historyCard}>
          <View style={styles.historyTop}>
            <Text style={styles.historyId}>#{transaction.id.slice(-8).toUpperCase()}</Text>
            <Text style={styles.pendingPill}>{transaction.syncStatus === 'synced' ? 'Tersinkron' : 'Menunggu sinkronisasi'}</Text>
          </View>
          <Text style={styles.historyDate}>{new Date(transaction.createdAt).toLocaleString('id-ID')}</Text>
          {transaction.items.map(item => (
            <Text key={item.productId} style={styles.historyItem}>{item.quantity} × {item.name} · {formatRupiah(item.unitPrice * item.quantity)}</Text>
          ))}
          <View style={styles.totalLine}>
            <Text style={styles.totalLabel}>Total dibayar</Text>
            <Text style={styles.totalValue}>{formatRupiah(transaction.total)}</Text>
          </View>
          <Text style={styles.historyMeta}>Tunai {formatRupiah(transaction.amountReceived)} · Kembalian {formatRupiah(transaction.change)}</Text>
          <TouchableOpacity style={styles.secondaryButton} disabled={!!printingId} onPress={()=>onPrint(transaction)}>
            <Text style={styles.secondaryButtonText}>{printingId===transaction.id?'Memproses...':'Preview & cetak ulang'}</Text>
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );
}

function ReceiptPreviewScreen({transaction,onBack,onPrint,printing,receiptSettings}:{transaction:Transaction;onBack:()=>void;onPrint:()=>void;printing:boolean;receiptSettings:ReceiptSettings}) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={onBack}><Text style={styles.backText}>‹ Kembali</Text></TouchableOpacity>
      <Text style={styles.greeting}>Preview Struk</Text>
      <Text style={styles.dateText}>Periksa detail pesanan sebelum dicetak.</Text>
      <View style={styles.receiptPreview}>
        <Image source={require('../assets/pak-de-surya-logo.png')} style={styles.receiptLogo} resizeMode="contain" />
        <Text style={styles.receiptBrand}>{receiptSettings.storeName}</Text>
        {receiptSettings.tagline ? <Text style={styles.receiptMeta}>{receiptSettings.tagline}</Text> : null}
        {receiptSettings.address ? <Text style={styles.receiptMeta}>{receiptSettings.address}</Text> : null}
        {receiptSettings.phone ? <Text style={styles.receiptMeta}>WA: {receiptSettings.phone}</Text> : null}
        {receiptSettings.headerNote ? <Text style={styles.receiptMeta}>{receiptSettings.headerNote}</Text> : null}
        <View style={styles.receiptDivider}/>
        {receiptSettings.showReceiptNumber ? <Text style={styles.receiptMeta}>No. {transaction.id.slice(-8).toUpperCase()}</Text> : null}
        {receiptSettings.showDate ? <Text style={styles.receiptMeta}>{new Date(transaction.createdAt).toLocaleString('id-ID')}</Text> : null}
        <View style={styles.receiptDivider}/>
        {transaction.items.map(item=>(
          <View key={item.productId} style={styles.receiptItem}>
            <View style={{flex:1}}>
              <Text style={styles.receiptItemName}>{item.name}</Text>
              <Text style={styles.receiptMeta}>{item.quantity} x {formatRupiah(item.unitPrice)}</Text>
            </View>
            <Text style={styles.receiptItemPrice}>{formatRupiah(item.unitPrice*item.quantity)}</Text>
          </View>
        ))}
        <View style={styles.receiptDivider}/>
        <View style={styles.receiptTotal}><Text style={styles.receiptTotalLabel}>TOTAL</Text><Text style={styles.receiptTotalValue}>{formatRupiah(transaction.total)}</Text></View>
        {receiptSettings.showSubtotal ? <View style={styles.receiptSummary}><Text style={styles.receiptMeta}>Subtotal</Text><Text style={styles.receiptMeta}>{formatRupiah(transaction.subtotal)}</Text></View> : null}
        {receiptSettings.showPaymentDetails ? <View style={styles.receiptSummary}><Text style={styles.receiptMeta}>Tunai</Text><Text style={styles.receiptMeta}>{formatRupiah(transaction.amountReceived)}</Text></View> : null}
        {receiptSettings.showPaymentDetails ? <View style={styles.receiptSummary}><Text style={styles.receiptMeta}>Kembalian</Text><Text style={styles.receiptMeta}>{formatRupiah(transaction.change)}</Text></View> : null}
        <View style={styles.receiptDivider}/>
        {receiptSettings.footerMessage ? <Text style={styles.receiptThanks}>{receiptSettings.footerMessage}</Text> : null}
      </View>
      <TouchableOpacity style={[styles.primaryButton,printing&&styles.disabledButton]} disabled={printing} onPress={onPrint}>
        <Text style={styles.primaryButtonText}>{printing?'Mengirim ke printer...':'Cetak Struk'}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.secondaryButton} onPress={onBack}><Text style={styles.secondaryButtonText}>Kembali tanpa mencetak</Text></TouchableOpacity>
    </ScrollView>
  );
}


function ReceiptSettingsEditor({settings,onChange,onSave}:{settings:ReceiptSettings;onChange:(value:ReceiptSettings)=>void;onSave:()=>void}) {
  const update = (key:keyof ReceiptSettings,value:string|boolean) => onChange({...settings,[key]:value});
  const field = (label:string,key:'storeName'|'tagline'|'address'|'phone'|'headerNote'|'footerMessage',placeholder:string) => (
    <View style={{marginTop:12}}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput value={settings[key]} onChangeText={value=>update(key,value)} placeholder={placeholder} placeholderTextColor="#A99B90" style={styles.moneyInput}/>
    </View>
  );
  const toggle = (label:string,key:'showReceiptNumber'|'showDate'|'showSubtotal'|'showPaymentDetails') => (
    <TouchableOpacity onPress={()=>update(key,!settings[key])} style={styles.receiptToggle}>
      <Text style={styles.productName}>{label}</Text>
      <Text style={{fontWeight:'900',color:settings[key]?colors.green:colors.muted}}>{settings[key]?'AKTIF':'NONAKTIF'}</Text>
    </TouchableOpacity>
  );
  return <View style={styles.paymentCard}>
    <Text style={styles.sectionTitle}>Custom struk</Text>
    <Text style={styles.offlineNote}>Ubah informasi yang tampil pada struk thermal 58 mm.</Text>
    {field('Nama toko','storeName','MIE AYAM PAK DE SURYA')}
    {field('Slogan','tagline','Lezat - Halal - Berkah')}
    {field('Alamat','address','Alamat toko (opsional)')}
    {field('Nomor WhatsApp','phone','08xxxxxxxxxx')}
    {field('Catatan header','headerNote','Pesan di bagian atas (opsional)')}
    {field('Pesan footer','footerMessage','Terima kasih atas pesanan Anda!')}
    <Text style={[styles.inputLabel,{marginTop:18}]}>Informasi yang ditampilkan</Text>
    {toggle('Nomor struk','showReceiptNumber')}
    {toggle('Tanggal dan waktu','showDate')}
    {toggle('Subtotal','showSubtotal')}
    {toggle('Uang diterima dan kembalian','showPaymentDetails')}
    <TouchableOpacity style={styles.primaryButton} onPress={onSave}><Text style={styles.primaryButtonText}>Simpan pengaturan struk</Text></TouchableOpacity>
  </View>;
}

function SettingsScreen({receiptSettings,onReceiptSettingsChange,onSaveReceiptSettings,connectionMessage,printers,selectedPrinter,onRefreshCatalog,onRefreshPrinters,onSelectPrinter,onTestPrint,printerMessage,onSync,syncMessage,syncing,onLogout,isLocalSession,isOnline,pendingCount,syncedCount}:{receiptSettings:ReceiptSettings;onReceiptSettingsChange:(value:ReceiptSettings)=>void;onSaveReceiptSettings:()=>void;connectionMessage:string;printers:PairedPrinter[];selectedPrinter:string;onRefreshCatalog:()=>void;onRefreshPrinters:()=>Promise<void>;onSelectPrinter:(address:string)=>void;onTestPrint:()=>Promise<void>;printerMessage:string;onSync:()=>void;syncMessage:string;syncing:boolean;onLogout:()=>void;isLocalSession:boolean;isOnline:boolean|null;pendingCount:number;syncedCount:number}) {
 return <ScrollView contentContainerStyle={styles.content}>
  <Text style={styles.greeting}>Pengaturan</Text>
  <Text style={styles.dateText}>Atur tampilan struk dan koneksi perangkat.</Text>
  <ReceiptSettingsEditor settings={receiptSettings} onChange={onReceiptSettingsChange} onSave={onSaveReceiptSettings}/>
  <View style={styles.paymentCard}>
   <Text style={styles.inputLabel}>Status koneksi internet</Text>
   <Text style={styles.offlineNote}>{isOnline===true?'Internet tersedia.':isOnline===false?'Tidak ada koneksi internet.':'Memeriksa koneksi internet...'}</Text>
   <Text style={styles.inputLabel}>Status koneksi server</Text>
   <Text style={styles.offlineNote}>{connectionMessage}</Text>
   <TouchableOpacity style={styles.secondaryButton} onPress={onRefreshCatalog}><Text style={styles.secondaryButtonText}>Periksa koneksi produk</Text></TouchableOpacity>
   <View style={{marginTop:16,padding:13,borderRadius:12,backgroundColor:'#F7F1E8'}}>
    <Text style={styles.sectionTitle}>Status sinkronisasi transaksi</Text>
    <View style={styles.syncSummaryRow}><Text style={styles.dateText}>Menunggu sinkronisasi</Text><Text style={styles.syncSummaryValue}>{pendingCount}</Text></View>
    <View style={styles.syncSummaryRow}><Text style={styles.dateText}>Tersinkron</Text><Text style={styles.syncSummaryValue}>{syncedCount}</Text></View>
   </View>
   {isLocalSession ? <Text style={styles.offlineNote}>Mode lokal sementara aktif. Login ini hanya untuk transaksi lokal dan tidak dapat mengirim data ke server. Keluar lalu login dengan akun kasir backend untuk mengaktifkan sinkronisasi.</Text> : null}
   <TouchableOpacity style={[styles.primaryButton,(syncing||isLocalSession)&&styles.disabledButton]} disabled={syncing||isLocalSession} onPress={onSync}><Text style={styles.primaryButtonText}>{syncing?'Sedang menyinkronkan...':'Sinkronkan transaksi tertunda'}</Text></TouchableOpacity>
   <Text style={styles.offlineNote}>{syncMessage}</Text>
   <TouchableOpacity style={styles.secondaryButton} onPress={onLogout}><Text style={styles.secondaryButtonText}>Keluar dari akun kasir</Text></TouchableOpacity>
  </View>
  <Text style={styles.greeting}>Printer Bluetooth</Text>
  <Text style={styles.dateText}>Pilih printer Rongta yang sudah dipasangkan di pengaturan Bluetooth HP.</Text>
  <View style={styles.paymentCard}>
   <TouchableOpacity style={styles.primaryButton} onPress={()=>void onRefreshPrinters()}><Text style={styles.primaryButtonText}>Cari perangkat paired</Text></TouchableOpacity>
   {printers.length===0 ? <Text style={styles.offlineNote}>Belum ada perangkat paired. Pair printer RPP02N melalui Settings Bluetooth Android terlebih dahulu.</Text> : printers.map(printer=><TouchableOpacity key={printer.address} style={styles.productRow} onPress={()=>onSelectPrinter(printer.address)}><View style={styles.productInfo}><Text style={styles.productName}>{printer.name}</Text><Text style={styles.productPrice}>{printer.address}</Text></View><Text style={styles.addButton}>{selectedPrinter===printer.address?'✓':'○'}</Text></TouchableOpacity>)}
   <TouchableOpacity style={styles.primaryButton} disabled={!selectedPrinter} onPress={()=>void onTestPrint()}><Text style={styles.primaryButtonText}>Test print 58 mm</Text></TouchableOpacity>
   <Text style={styles.offlineNote}>{printerMessage}</Text>
  </View>
 </ScrollView>;
}

function LoginScreen({onLogin,loading,error}:{onLogin:(username:string,password:string)=>void;loading:boolean;error:string}) {
  const [username,setUsername] = useState('');
  const [password,setPassword] = useState('');
  return <SafeAreaView style={[styles.safe,{justifyContent:'center',padding:24}]}>
    <View style={styles.paymentCard}>
      <Text style={styles.greeting}>Login Kasir</Text>
      <Text style={styles.dateText}>Masuk untuk membuka POS Mie Ayam Pak De Surya.</Text>
      <Text style={[styles.inputLabel,{marginTop:20}]}>Username</Text>
      <TextInput autoCapitalize="none" value={username} onChangeText={setUsername} placeholder="Username kasir" style={styles.moneyInput}/>
      <Text style={[styles.inputLabel,{marginTop:14}]}>Password</Text>
      <TextInput secureTextEntry value={password} onChangeText={setPassword} placeholder="Password" style={styles.moneyInput}/>
      {error ? <Text style={styles.validationText}>{error}</Text> : null}
      <TouchableOpacity style={[styles.primaryButton,(!username.trim()||!password||loading)&&styles.disabledButton]} disabled={!username.trim()||!password||loading} onPress={()=>onLogin(username.trim(),password)}>
        <Text style={styles.primaryButtonText}>{loading?'Memeriksa...':'Masuk ke POS'}</Text>
      </TouchableOpacity>
    </View>
  </SafeAreaView>;
}

function PlaceholderScreen() {
  return (
    <View style={styles.placeholder}>
      <View style={styles.placeholderIcon}><Text style={styles.placeholderSymbol}>⚙</Text></View>
      <Text style={styles.placeholderTitle}>Pengaturan</Text>
      <Text style={styles.placeholderDescription}>Pengaturan printer Rongta, koneksi, dan akun akan ditambahkan setelah alur kasir stabil.</Text>
      <View style={styles.comingSoon}><Text style={styles.comingSoonText}>TAHAP BERIKUTNYA</Text></View>
    </View>
  );
}

const tabs: {key: Tab; label: string; symbol: string}[] = [
  {key: 'home', label: 'Beranda', symbol: '⌂'},
  {key: 'cashier', label: 'Kasir', symbol: '＋'},
  {key: 'history', label: 'Riwayat', symbol: '▤'},
  {key: 'settings', label: 'Setting', symbol: '⚙'},
];

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [cashierToken,setCashierToken] = useState('');
  const [cashierUsername,setCashierUsername] = useState('');
  const [sessionLoading,setSessionLoading] = useState(true);
  const [loginLoading,setLoginLoading] = useState(false);
  const [loginError,setLoginError] = useState('');
  const [syncMessage,setSyncMessage] = useState('Belum ada sinkronisasi.');
  const [isOnline,setIsOnline]=useState<boolean|null>(null);
  const [syncing,setSyncing]=useState(false);
  const syncInProgress=useRef(false);
  const [catalog,setCatalog] = useState<Product[]>(initialCatalog);
  const [addedMessage,setAddedMessage] = useState('');
  const [loadingCatalog,setLoadingCatalog] = useState(false);
  const [connectionMessage,setConnectionMessage] = useState('');
  const [printers,setPrinters] = useState<PairedPrinter[]>([]);
  const [selectedPrinter,setSelectedPrinter] = useState('');
  const [printerMessage,setPrinterMessage] = useState('');
  const [receiptSettings,setReceiptSettings] = useState<ReceiptSettings>(DEFAULT_RECEIPT_SETTINGS);
  const [printingId,setPrintingId] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [previewTransaction, setPreviewTransaction] = useState<Transaction | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);
  const paymentInProgress = useRef(false);

  useEffect(() => {
    const unsubscribe=NetInfo.addEventListener(state=>setIsOnline(state.isConnected===true && state.isInternetReachable!==false));
    return unsubscribe;
  }, []);

  useEffect(() => {
    AsyncStorage.getItem('@pak-de-surya/printer-address/v1').then(value => {if(value)setSelectedPrinter(value);}).catch(() => {});
    AsyncStorage.getItem(RECEIPT_SETTINGS_KEY).then(value => {
      if (value) {
        try { setReceiptSettings({...DEFAULT_RECEIPT_SETTINGS,...JSON.parse(value)}); } catch {}
      }
    }).catch(() => {});
    getCashierSession().then(session=>{if(session){setCashierToken(session.token);setCashierUsername(session.username);}}).catch(()=>{}).finally(()=>setSessionLoading(false));
    getTransactions().then(setTransactions).catch(() => {
      Alert.alert('Penyimpanan', 'Riwayat transaksi lokal belum dapat dibaca.');
    });
  }, []);


  const handleLogin = async (username:string,password:string) => {
    setLoginLoading(true);setLoginError('');
    try {
      // Temporary offline-only access for this test build. Never used for server sync.
      if(username==='kasir' && password==='pakdesurya123') {
        setCashierToken('LOCAL_OFFLINE_SESSION');
        setCashierUsername('kasir');
        setSyncMessage('Mode lokal sementara: transaksi hanya tersimpan di perangkat.');
        return;
      }
      const session=await loginCashier(username,password);
      setCashierToken(session.token);setCashierUsername(session.username);
    } catch(e) {setLoginError(e instanceof Error?e.message:'Login gagal.');}
    finally {setLoginLoading(false);}
  };
  const handleLogout = async () => {await logoutCashier();setCashierToken('');setCashierUsername('');setSyncMessage('Anda telah keluar. Transaksi lokal tetap aman.');};
  const syncPending = useCallback(async () => {
    if(syncInProgress.current)return;
    if(!cashierToken){setSyncMessage('Login kasir diperlukan untuk sinkronisasi.');return;}
    if(cashierToken==='LOCAL_OFFLINE_SESSION'){const message='Mode lokal sementara aktif. Login ini tidak terhubung ke akun kasir server, sehingga transaksi belum dapat dikirim.';setSyncMessage(message);Alert.alert('Sinkronisasi belum tersedia',message+' Keluar dan login menggunakan akun kasir backend.');return;}
    if(isOnline!==true){const message='Tidak ada koneksi internet. Transaksi tetap aman di perangkat.';setSyncMessage(message);Alert.alert('Tidak ada internet',message+' Aktifkan Wi-Fi atau data seluler, lalu coba lagi.');return;}
    const local=await getTransactions();
    const pending=local.filter(tx=>tx.syncStatus==='pending');
    if(!pending.length){const message='Tidak ada transaksi yang menunggu sinkronisasi.';setSyncMessage(message);Alert.alert('Semua sudah tersinkron',message);return;}
    syncInProgress.current=true;setSyncing(true);setSyncMessage('Menyinkronkan '+pending.length+' transaksi...');
    try {
      const results:SyncResult[]=await syncTransactions(cashierToken,pending);
      const syncedIds=new Set(results.filter(item=>item.status==='synced'||item.status==='already_synced').map(item=>item.id));
      const updated=local.map(tx=>syncedIds.has(tx.id)?{...tx,syncStatus:'synced' as const}:tx);
      await replaceTransactions(updated);setTransactions(updated);
      const rejected=results.filter(item=>item.status==='rejected').length;
      const notConfirmed=pending.length-syncedIds.size;
      const message=syncedIds.size+' transaksi berhasil disinkronkan.'+(notConfirmed?' '+notConfirmed+' transaksi belum berhasil dikonfirmasi server dan tetap menunggu.':'');
      setSyncMessage(message);
      Alert.alert(notConfirmed?'Sinkronisasi selesai dengan catatan':'Sinkronisasi berhasil',message);
    } catch(e) {
      const message=e instanceof Error?e.message:'Sinkronisasi gagal. Transaksi tetap tersimpan di perangkat.';
      setSyncMessage(message);
      Alert.alert('Sinkronisasi gagal',message+' Data transaksi tetap tersimpan di perangkat.');
    } finally {syncInProgress.current=false;setSyncing(false);}
  },[cashierToken,isOnline]);

  useEffect(()=>{if(cashierToken && isOnline===true){void syncPending();}},[cashierToken,isOnline,syncPending]);

  const pendingTransactionCount=transactions.filter(tx=>tx.syncStatus==='pending').length;
  const syncedTransactionCount=transactions.filter(tx=>tx.syncStatus==='synced').length;

  const refreshCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const response=await fetch(API_BASE_URL.replace(/\/$/,'')+'/api/products');
      if(!response.ok) throw new Error('HTTP '+response.status);
      const rows:ApiProduct[]=await response.json();
      setCatalog(rows.filter(p=>p.active).map(p=>({
        id:String(p.id),name:p.variant?p.name+' · '+p.variant:p.name,
        price:p.price,category:p.category,available:p.active,
        imageUrl:p.imageUrl?(p.imageUrl.startsWith('http')?p.imageUrl:API_BASE_URL.replace(/\/$/,'')+p.imageUrl):undefined,
      })));
      setConnectionMessage('Terhubung. '+rows.length+' produk diterima.');
    } catch(e) {setConnectionMessage(e instanceof Error?e.message:'Gagal menghubungi server.');}
    finally {setLoadingCatalog(false);}
  },[]);
  useEffect(()=>{void refreshCatalog();},[refreshCatalog]);
  const refreshPrinters=async()=>{try{const paired=await getPairedPrinters();setPrinters(paired);setPrinterMessage(paired.length?paired.length+' perangkat paired ditemukan.':'Belum ada perangkat paired.');}catch(e){setPrinterMessage(e instanceof Error?e.message:'Gagal membaca perangkat Bluetooth.');}};
  const choosePrinter=async(address:string)=>{setSelectedPrinter(address);await AsyncStorage.setItem('@pak-de-surya/printer-address/v1',address);setPrinterMessage('Printer tersimpan.');};
  const testPrinter=async()=>{try{await printReceipt(selectedPrinter,'\n\u001b\u0061\u0001PAK DE SURYA\nTEST PRINT RPP02N\nBLUETOOTH SPP OK\n\n');setPrinterMessage('Test print berhasil dikirim.');}catch(e){setPrinterMessage(e instanceof Error?e.message:'Test print gagal.');}};
  const saveReceiptSettings=async()=>{try{await AsyncStorage.setItem(RECEIPT_SETTINGS_KEY,JSON.stringify(receiptSettings));Alert.alert('Pengaturan tersimpan','Custom struk akan digunakan untuk transaksi berikutnya dan cetak ulang.');}catch{Alert.alert('Gagal menyimpan','Pengaturan struk belum berhasil disimpan.');}};
  const printTransaction=async(transaction:Transaction,settingsToPrint:ReceiptSettings=receiptSettings)=>{if(!selectedPrinter){Alert.alert('Printer belum dipilih','Pilih printer Rongta terlebih dahulu di menu Setting.');return;}setPrintingId(transaction.id);try{const receiptText=formatReceipt(transaction,{...settingsToPrint});await printReceiptWithLogo(selectedPrinter,RECEIPT_LOGO_BASE64,receiptText);Alert.alert('Struk terkirim','Struk dicetak menggunakan pengaturan yang tampil pada preview.');}catch(e){Alert.alert('Cetak gagal',e instanceof Error?e.message:'Tidak dapat mencetak struk.');}finally{setPrintingId('');}};
  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cart],
  );

  const addProduct = (product: Product) => {
    setCart(current => {
      const found = current.find(item => item.productId === product.id);
      if (found) {
        return current.map(item => item.productId === product.id ? {...item, quantity: item.quantity + 1} : item);
      }
      return [...current, {productId: product.id, name: product.name, unitPrice: product.price, quantity: 1}];
    });
    setAddedMessage(`${product.name} berhasil ditambahkan ke keranjang.`);
  };

  const changeQuantity = (productId: string, delta: number) => {
    setCart(current => current
      .map(item => item.productId === productId ? {...item, quantity: item.quantity + delta} : item)
      .filter(item => item.quantity > 0));
  };

  const completePayment = async (amountReceived: number) => {
    // Guard synchronously so rapid taps cannot start two local writes.
    if (paymentInProgress.current) return;
    paymentInProgress.current = true;
    setSavingPayment(true);
    const transaction: Transaction = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      items: cart,
      subtotal: cartTotal,
      total: cartTotal,
      paymentMethod: 'cash',
      amountReceived,
      change: calculateChange(amountReceived, cartTotal),
      syncStatus: 'pending',
    };
    try {
      await saveTransaction(transaction);
      setTransactions(current => [transaction, ...current]);
      setCart([]);
      setPaymentOpen(false);
      setActiveTab('history');
      setPreviewTransaction(transaction);
      Alert.alert('Transaksi tersimpan', 'Pembayaran berhasil. Periksa preview struk sebelum mencetak.');
      if(cashierToken){void syncPending();}
    } catch {
      Alert.alert('Gagal menyimpan', 'Transaksi belum tersimpan. Jangan tutup aplikasi dan coba lagi.');
    } finally {
      paymentInProgress.current = false;
      setSavingPayment(false);
    }
  };

  if(sessionLoading) return <SafeAreaView style={styles.safe}><Text style={styles.dateText}>Memeriksa sesi kasir...</Text></SafeAreaView>;
  if(!cashierToken) return <LoginScreen onLogin={handleLogin} loading={loginLoading} error={loginError}/>;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
        <View style={styles.appHeader}>
          <View style={styles.brandLockup}>
            <Image source={require('../assets/pak-de-surya-logo.png')} style={styles.brandLogo} resizeMode="contain" />
            <View style={styles.brandTextWrap}>
              <Text style={styles.brandTitle}>MIE AYAM</Text>
              <Text style={styles.brandName}>PAK DE SURYA</Text>
              <Text style={styles.brandTagline}>LEZAT • HALAL • BERKAH</Text>
            </View>
          </View>
          <View style={{alignItems:'flex-end',gap:4}}><View style={[styles.connectionPill,{backgroundColor:isOnline===true?'#E5EEE7':isOnline===false?'#F8E5E2':'#EFE8DF'}]}><View style={[styles.connectionDot,{backgroundColor:isOnline===true?colors.green:isOnline===false?colors.red:colors.muted}]}/><Text style={[styles.connectionText,{color:isOnline===true?colors.green:isOnline===false?colors.red:colors.muted}]}>{isOnline===true?'ONLINE':isOnline===false?'OFFLINE':'MEMERIKSA'}</Text></View><View style={styles.headerBadge}><Text style={styles.headerBadgeText}>POS</Text></View></View>
        </View>
        <View style={styles.screen}>
          {previewTransaction ? (
            <ReceiptPreviewScreen transaction={previewTransaction} receiptSettings={receiptSettings} onBack={() => setPreviewTransaction(null)} onPrint={() => { const transaction=previewTransaction; const settingsSnapshot={...receiptSettings}; setPreviewTransaction(null); void printTransaction(transaction,settingsSnapshot); }} printing={printingId===previewTransaction.id} />
          ) : paymentOpen ? (
            <PaymentScreen total={cartTotal} onBack={() => setPaymentOpen(false)} onComplete={completePayment} saving={savingPayment} />
          ) : activeTab === 'home' ? (
            <HomeScreen navigate={setActiveTab} transactions={transactions} />
          ) : activeTab === 'cashier' ? (
            <CashierScreen catalog={catalog} addedMessage={addedMessage} onRefreshCatalog={refreshCatalog} loadingCatalog={loadingCatalog} cart={cart} onAdd={addProduct} onIncrease={id => changeQuantity(id, 1)} onDecrease={id => changeQuantity(id, -1)} onRemove={id => setCart(current => current.filter(item => item.productId !== id))} onCheckout={() => setPaymentOpen(true)} />
          ) : activeTab === 'history' ? (
            <HistoryScreen transactions={transactions} onPrint={transaction=>setPreviewTransaction(transaction)} printingId={printingId} />
          ) : <SettingsScreen receiptSettings={receiptSettings} onReceiptSettingsChange={setReceiptSettings} onSaveReceiptSettings={saveReceiptSettings} connectionMessage={connectionMessage} onRefreshCatalog={refreshCatalog} printers={printers} selectedPrinter={selectedPrinter} onRefreshPrinters={refreshPrinters} onSelectPrinter={choosePrinter} onTestPrint={testPrinter} printerMessage={printerMessage} onSync={()=>void syncPending()} syncMessage={syncMessage} syncing={syncing} onLogout={()=>void handleLogout()} isLocalSession={cashierToken==='LOCAL_OFFLINE_SESSION'} isOnline={isOnline} pendingCount={pendingTransactionCount} syncedCount={syncedTransactionCount} />}
        </View>
        {!paymentOpen && !previewTransaction ? (
          <View style={styles.bottomNav}>
            {tabs.map(tab => {
              const selected = activeTab === tab.key;
              return (
                <TouchableOpacity key={tab.key} style={styles.navItem} activeOpacity={0.75} onPress={() => setActiveTab(tab.key)}>
                  <View style={[styles.navIconWrap, selected && styles.navIconWrapActive]}>
                    <Text style={[styles.navSymbol, selected && styles.navSymbolActive]}>{tab.symbol}</Text>
                  </View>
                  <Text style={[styles.navLabel, selected && styles.navLabelActive]}>{tab.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: {flex: 1, backgroundColor: colors.background},
  appHeader: {height: 66, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.line},
  brandLockup: {flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0},
  brandLogo: {width: 58, height: 58},
  brandTextWrap: {marginLeft: 9, flexShrink: 1},
  brandTitle: {fontSize: 9, fontWeight: '800', letterSpacing: 1.8, color: colors.brownSoft},
  brandName: {fontSize: 16, fontWeight: '900', letterSpacing: 0.1, color: '#6A2417'},
  brandTagline: {fontSize: 8, fontWeight: '700', letterSpacing: 0.45, color: colors.brownSoft, marginTop: 2},
  connectionPill: {flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:8,paddingVertical:4,borderRadius:12},
  connectionDot: {width:7,height:7,borderRadius:4},
  connectionText: {fontSize:9,fontWeight:'900',letterSpacing:0.4},
  headerBadge: {width: 38, height: 38, borderRadius: 13, backgroundColor: colors.brown, alignItems: 'center', justifyContent: 'center'},
  headerBadgeText: {fontSize: 12, fontWeight: '800', color: '#FFFFFF'},
  screen: {flex: 1},
  content: {padding: 20, paddingBottom: 30},
  greetingRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20},
  eyebrow: {fontSize: 10, letterSpacing: 1.3, fontWeight: '800', color: colors.brownSoft},
  greeting: {fontSize: 25, fontWeight: '800', color: colors.brown, marginTop: 7},
  dateText: {fontSize: 13, color: colors.muted, marginTop: 4},
  avatar: {width: 46, height: 46, borderRadius: 16, backgroundColor: colors.accentLight, alignItems: 'center', justifyContent: 'center'},
  avatarText: {fontSize: 14, fontWeight: '800', color: colors.brown},
  revenueCard: {backgroundColor: colors.brown, borderRadius: 20, padding: 20, marginBottom: 24},
  revenueTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  revenueLabel: {fontSize: 10, fontWeight: '800', letterSpacing: 1, color: '#E8D8C8'},
  livePill: {fontSize: 9, fontWeight: '700', color: '#F6D5B8'},
  revenueValue: {fontSize: 32, fontWeight: '800', color: '#FFFFFF', marginTop: 14},
  revenueHint: {fontSize: 12, color: '#D7C4B2', marginTop: 3},
  revenueDivider: {height: 1, backgroundColor: '#725D4E', marginVertical: 17},
  revenueFooter: {flexDirection: 'row', justifyContent: 'space-between'},
  revenueFooterText: {fontSize: 12, color: '#D7C4B2'},
  revenueFooterValue: {fontSize: 12, fontWeight: '700', color: '#FFFFFF'},
  sectionHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12},
  sectionTitle: {fontSize: 16, fontWeight: '800', color: colors.brown},
  sectionAction: {fontSize: 12, fontWeight: '700', color: colors.accent},
  statsGrid: {flexDirection: 'row', gap: 12, marginBottom: 24},
  statCard: {flex: 1, backgroundColor: colors.surface, borderRadius: 16, padding: 15, borderWidth: 1, borderColor: colors.line},
  statLabel: {fontSize: 11, color: colors.muted},
  statValue: {fontSize: 20, fontWeight: '800', color: colors.brown, marginTop: 9},
  statHint: {fontSize: 10, color: colors.muted, marginTop: 4},
  actionGrid: {flexDirection: 'row', gap: 12, marginBottom: 20},
  actionCard: {flex: 1, backgroundColor: colors.surface, borderRadius: 17, padding: 15, borderWidth: 1, borderColor: colors.line},
  actionIcon: {width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 12},
  actionEmoji: {fontSize: 25, fontWeight: '600', color: colors.brown},
  actionTitle: {fontSize: 14, fontWeight: '800', color: colors.brown},
  actionDescription: {fontSize: 11, color: colors.muted, marginTop: 4},
  noticeCard: {padding: 15, borderRadius: 15, backgroundColor: '#F1E7DB'},
  noticeTitle: {fontSize: 12, fontWeight: '800', color: colors.brown},
  noticeText: {fontSize: 11, lineHeight: 17, color: colors.brownSoft, marginTop: 5},
  catalogCard: {backgroundColor: colors.surface, borderRadius: 17, padding: 16, marginTop: 20, borderWidth: 1, borderColor: colors.line},
  emptyCatalog: {alignItems: 'center', paddingVertical: 24, paddingHorizontal: 8},
  emptyIcon: {fontSize: 32, color: colors.accent},
  emptyTitle: {fontSize: 15, fontWeight: '800', color: colors.brown, marginTop: 10},
  emptyText: {fontSize: 12, lineHeight: 18, color: colors.muted, textAlign: 'center', marginTop: 6},
  productRow: {flexDirection: 'row', alignItems: 'center', paddingVertical: 13, borderTopWidth: 1, borderTopColor: colors.line},
  productInfo: {flex: 1},
  productName: {fontSize: 14, fontWeight: '700', color: colors.text},
  productPrice: {fontSize: 12, color: colors.muted, marginTop: 4},
  addButton: {fontSize: 24, color: colors.accent, paddingHorizontal: 8},
  cartCard: {backgroundColor: colors.surface, borderRadius: 17, padding: 16, marginTop: 15, borderWidth: 1, borderColor: colors.line},
  cartHeading: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  cartCount: {fontSize: 11, color: colors.muted},
  emptyCart: {fontSize: 12, color: colors.muted, paddingVertical: 18, textAlign: 'center'},
  cartRow: {flexDirection: 'row', alignItems: 'center', paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.line},
  cartItemInfo: {flex: 1},
  cartItemName: {fontSize: 13, fontWeight: '700', color: colors.text},
  cartItemPrice: {fontSize: 11, color: colors.muted, marginTop: 3},
  removeText: {fontSize: 11, color: colors.red, marginTop: 5},
  quantityControl: {flexDirection: 'row', alignItems: 'center', gap: 12},
  quantityButton: {width: 30, height: 30, borderRadius: 10, backgroundColor: colors.accentLight, alignItems: 'center', justifyContent: 'center'},
  quantityButtonText: {fontSize: 18, color: colors.brown, fontWeight: '700'},
  quantityText: {fontSize: 14, fontWeight: '800', color: colors.brown},
  totalLine: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 15, marginTop: 4},
  totalLabel: {fontSize: 13, color: colors.muted},
  totalValue: {fontSize: 17, fontWeight: '900', color: colors.brown},
  primaryButton: {backgroundColor: colors.brown, borderRadius: 13, paddingVertical: 15, alignItems: 'center', marginTop: 17},
  primaryButtonText: {fontSize: 13, fontWeight: '800', color: '#FFFFFF'},
  secondaryButton: {borderWidth: 1, borderColor: colors.accent, borderRadius: 11, paddingVertical: 11, alignItems: 'center', marginTop: 13},
  secondaryButtonText: {fontSize: 12, fontWeight: '800', color: colors.accent},
  disabledButton: {opacity: 0.38},
  receiptPreview: {backgroundColor:'#FFFFFF',borderRadius:12,padding:22,marginTop:20,borderWidth:1,borderColor:colors.line},
  receiptLogo: {width:110,height:110,alignSelf:'center',marginBottom:8},
  receiptBrand: {fontSize:16,fontWeight:'900',color:'#222222',textAlign:'center',letterSpacing:1},
  receiptMeta: {fontSize:11,color:'#555555',textAlign:'center',marginTop:4},
  receiptDivider: {borderTopWidth:1,borderColor:'#999999',borderStyle:'dashed',marginVertical:13},
  receiptItem: {flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start',marginVertical:6},
  receiptItemName: {fontSize:12,fontWeight:'700',color:'#222222'},
  receiptItemPrice: {fontSize:12,fontWeight:'700',color:'#222222',marginLeft:8},
  receiptTotal: {flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  receiptTotalLabel: {fontSize:14,fontWeight:'900',color:'#222222'},
  receiptTotalValue: {fontSize:16,fontWeight:'900',color:'#222222'},
  receiptSummary: {flexDirection:'row',justifyContent:'space-between',marginTop:7},
  receiptThanks: {fontSize:11,fontWeight:'700',color:'#333333',textAlign:'center'},
  receiptToggle: {flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingVertical:12,borderBottomWidth:1,borderBottomColor:colors.line},
  paymentScreen: {flex: 1, padding: 20},
  backText: {fontSize: 13, fontWeight: '700', color: colors.accent, marginBottom: 18},
  paymentCard: {backgroundColor: colors.surface, borderRadius: 18, padding: 19, marginTop: 22, borderWidth: 1, borderColor: colors.line},
  paymentTotal: {fontSize: 30, fontWeight: '900', color: colors.brown, marginTop: 7, marginBottom: 25},
  inputLabel: {fontSize: 12, fontWeight: '700', color: colors.text, marginBottom: 8},
  moneyInput: {height: 52, borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 14, fontSize: 17, color: colors.brown, backgroundColor: '#FFFCF8'},
  changeRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20},
  changeValue: {fontSize: 17, fontWeight: '900', color: colors.green},
  validationText: {fontSize: 11, color: colors.red, marginTop: 10},
  offlineNote: {fontSize: 11, lineHeight: 17, color: colors.muted, marginTop: 18},
  emptyHistory: {alignItems: 'center', backgroundColor: colors.surface, borderRadius: 17, padding: 28, marginTop: 22},
  historyCard: {backgroundColor: colors.surface, borderRadius: 16, padding: 15, marginTop: 13, borderWidth: 1, borderColor: colors.line},
  syncSummaryRow: {flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:9},
  syncSummaryValue: {fontSize:12,fontWeight:'900',color:colors.brown},
  historyTop: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  historyId: {fontSize: 12, fontWeight: '900', color: colors.brown},
  pendingPill: {fontSize: 9, color: colors.brownSoft, backgroundColor: colors.accentLight, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 9},
  historyDate: {fontSize: 10, color: colors.muted, marginTop: 5, marginBottom: 10},
  historyItem: {fontSize: 11, color: colors.text, marginTop: 5},
  historyMeta: {fontSize: 10, color: colors.muted, marginTop: 8},
  placeholder: {flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 34},
  placeholderIcon: {width: 76, height: 76, borderRadius: 25, backgroundColor: colors.accentLight, alignItems: 'center', justifyContent: 'center'},
  placeholderSymbol: {fontSize: 38, color: colors.brown},
  placeholderTitle: {fontSize: 23, fontWeight: '800', color: colors.brown, marginTop: 20},
  placeholderDescription: {fontSize: 13, lineHeight: 21, color: colors.muted, textAlign: 'center', marginTop: 9},
  comingSoon: {marginTop: 20, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 20, backgroundColor: '#EDE3D8'},
  comingSoonText: {fontSize: 9, fontWeight: '800', letterSpacing: 0.8, color: colors.brownSoft},
  bottomNav: {height: 72, flexDirection: 'row', backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 8, paddingTop: 7, paddingBottom: 5},
  navItem: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  navIconWrap: {width: 34, height: 30, borderRadius: 11, alignItems: 'center', justifyContent: 'center'},
  navIconWrapActive: {backgroundColor: colors.accentLight},
  navSymbol: {fontSize: 21, color: colors.muted},
  navSymbolActive: {color: colors.brown, fontWeight: '800'},
  navLabel: {fontSize: 10, color: colors.muted, marginTop: 2},
  navLabelActive: {fontSize: 10, color: colors.brown, fontWeight: '800'},
});
