import {
  Cairo_400Regular,
  Cairo_500Medium,
  Cairo_600SemiBold,
  Cairo_700Bold,
  Cairo_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/cairo';
import { useNetInfo } from '@react-native-community/netinfo';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, BackHandler, Platform, SafeAreaView, StatusBar as NativeStatusBar, Text, View } from 'react-native';
import { hasSession, logout, onSessionExpired } from './src/api/client';
import { BottomNav, NavKey } from './src/components/BottomNav';
import { registerBackgroundSync, unregisterBackgroundSync } from './src/sync/backgroundSync';
import { applyPublishedUpdate, takeJustUpdated } from './src/core/appUpdates';
import { onPushTapped, registerForPush, unregisterPush } from './src/core/push';
import { pushTarget } from './src/core/pushTarget';
import { backTarget } from './src/core/backNav';
import { startAutoSync } from './src/sync/syncRunner';
import { databaseIsHealthy } from './src/db/database';
import { Lang, getLang, setLang, t } from './src/i18n';
import { hasPin } from './src/core/pin';
import { CollectionScreen } from './src/screens/CollectionScreen';
import { ContractScreen } from './src/screens/ContractScreen';
import { ContractsScreen } from './src/screens/ContractsScreen';
import { NewContractScreen } from './src/screens/NewContractScreen';
import { CartridgesScreen } from './src/screens/CartridgesScreen';
import { CloseDayScreen } from './src/screens/CloseDayScreen';
import { CustomerDetailScreen } from './src/screens/CustomerDetailScreen';
import { CustomersScreen } from './src/screens/CustomersScreen';
import { ExpenseScreen } from './src/screens/ExpenseScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { CustodyScreen } from './src/screens/CustodyScreen';
import { DaySummaryScreen } from './src/screens/DaySummaryScreen';
import { PrinterSettingsScreen } from './src/screens/PrinterSettingsScreen';
import { ReceiptPreviewScreen } from './src/screens/ReceiptPreviewScreen';
import { Receipt } from './src/core/receipts';
import { PhotoCaptureScreen } from './src/screens/PhotoCaptureScreen';
import { PinLockScreen } from './src/screens/PinLockScreen';
import { PinSetupScreen } from './src/screens/PinSetupScreen';
import { NewCustomerScreen } from './src/screens/NewCustomerScreen';
import { NotificationCenterScreen, NotificationTarget } from './src/screens/NotificationCenterScreen';
import { RepReportScreen } from './src/screens/RepReportScreen';
import { ReturnScreen } from './src/screens/ReturnScreen';
import { RouteScreen } from './src/screens/RouteScreen';
import { SaleScreen } from './src/screens/SaleScreen';
import { SyncScreen } from './src/screens/SyncScreen';
import { TargetSetupScreen } from './src/screens/TargetSetupScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { StocktakeScreen } from './src/screens/StocktakeScreen';
import { VanStockScreen } from './src/screens/VanStockScreen';
import { VisitScreen } from './src/screens/VisitScreen';
import { MoreScreen, MoreTab } from './src/screens/MoreScreen';
import { useTheme } from './src/screens/theme';

type Tab = 'today' | 'customers' | 'sale' | 'return' | 'collection' | 'van' | 'summary' | 'close' | 'sync' | 'more' | 'visit' | 'expense' | 'newCustomer' | 'customerDetail' | 'repReport' | 'pinSetup' | 'targetSetup' | 'photoCapture' | 'notifications' | 'route' | 'custody' | 'printer' | 'receiptPreview' | 'stocktake' | 'contracts' | 'contract' | 'cartridges' | 'newContract';

const MORE_TABS: MoreTab[] = ['return', 'van', 'summary', 'close', 'sync', 'route', 'custody', 'printer', 'stocktake', 'contracts', 'cartridges'];

/** Which bottom-bar item is highlighted for each screen. */
function navFor(tab: Tab): NavKey {
  if (tab === 'today' || tab === 'customers' || tab === 'sale' || tab === 'collection') return tab;
  return 'more';
}

export default function App() {
  const { c } = useTheme();
  const net = useNetInfo();
  const [fontsLoaded, fontError] = useFonts({
    Cairo_400Regular,
    Cairo_500Medium,
    Cairo_600SemiBold,
    Cairo_700Bold,
    Cairo_800ExtraBold,
  });
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [locked, setLocked] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [saleCustomer, setSaleCustomer] = useState<string | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<string | null>(null);
  const [visitCustomer, setVisitCustomer] = useState<string | null>(null);
  const [collectionCustomer, setCollectionCustomer] = useState<string | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<Receipt | null>(null);
  const [contractId, setContractId] = useState<string | null>(null);
  const [contractBack, setContractBack] = useState<Tab>('contracts');
  const [version, setVersion] = useState(0); // bumped after each sync/save so screens reload local data
  const [, force] = useState(0);

  useEffect(() => {
    void hasSession().then((ok) => {
      setSignedIn(ok);
      setReady(true);
    });
    void hasPin().then(setLocked);
  }, []);

  useEffect(() => {
    // Warn, never repair or delete: unsent operations may still be readable and must not be lost.
    void databaseIsHealthy().then((ok) => { if (!ok) Alert.alert(t('dbDamaged')); }).catch(() => Alert.alert(t('dbDamaged')));
  }, []);

  useEffect(() => onSessionExpired(() => {
    setSignedIn(false);
    Alert.alert(t('sessionExpired'));
  }), []);

  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const openNotification = useCallback((target: NotificationTarget) => {
    if (target === 'sync') setTab('sync');
    else if (target === 'van') setTab('van');
    else if (target === 'close') setTab('close');
    else setTab('today');
  }, []);

  // Once per launch: pick up screens published since this APK was built.
  // Shown at the top while an update downloads (the app then restarts) and once after it was applied.
  const [updateNote, setUpdateNote] = useState<'downloading' | 'updated' | null>(null);
  useEffect(() => {
    void takeJustUpdated().then((yes) => {
      if (!yes) return;
      setUpdateNote('updated');
      setTimeout(() => setUpdateNote((n) => (n === 'updated' ? null : n)), 6000);
    });
    void applyPublishedUpdate(() => setUpdateNote('downloading'));
  }, []);

  useEffect(() => (signedIn ? startAutoSync(bump) : undefined), [signedIn, bump]);

  // Push notifications: register this phone once signed in; a tapped notification opens its screen.
  useEffect(() => { if (signedIn) void registerForPush(); }, [signedIn]);

  // Android back button: return to the previous screen instead of closing the app mid-sale.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!signedIn || locked) return false;
      const next = backTarget(tab, { contract: contractBack });
      if (!next) return false;
      setTab(next as Tab);
      return true;
    });
    return () => sub.remove();
  }, [signedIn, locked, tab, contractBack]);
  useEffect(() => onPushTapped((data) => {
    const target = pushTarget(data);
    if (target) setTab(target);
  }), []);

  useEffect(() => {
    if (!ready) return; // `signedIn` is false until the stored session has been read: do not unregister on every cold start
    void (signedIn ? registerBackgroundSync() : unregisterBackgroundSync());
  }, [ready, signedIn]);

  function toggleLanguage() {
    const next: Lang = getLang() === 'ar' ? 'en' : 'ar';
    const needsReload = setLang(next);
    force((n) => n + 1);
    if (needsReload) Alert.alert(t('language'), t('restartToApply'));  }

  const afterSave = useCallback(() => {
    bump();
    setTab('today');
  }, [bump]);

  // Android draws the app under the clock and battery icons on many phones (whatever the bar is set to), and
  // React Native's SafeAreaView pads only on iOS. So the bar stays transparent and every screen is pushed down
  // by the bar's own height: the same result on every Android version and phone.
  const statusBar = <StatusBar style="auto" translucent backgroundColor="transparent" />;
  const topInset = Platform.OS === 'android' ? NativeStatusBar.currentHeight ?? 24 : 0;
  const updateBanner = updateNote && (
    <View
      accessibilityLiveRegion="polite"
      style={{ backgroundColor: updateNote === 'updated' ? '#1b6b34' : c.primaryFill, paddingVertical: 8, paddingHorizontal: 12 }}
    >
      <Text style={{ color: '#fff', textAlign: 'center', fontSize: 13, fontFamily: 'Cairo_600SemiBold' }}>
        {t(updateNote === 'updated' ? 'updateApplied' : 'updateDownloading')}
      </Text>
    </View>
  );
  const below = (child: React.ReactNode) => (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: topInset }}>{statusBar}{updateBanner}{child}</View>
  );

  if (!ready || (!fontsLoaded && !fontError)) return null;
  if (!signedIn) return below(<LoginScreen onDone={() => setSignedIn(true)} />);
  if (locked) return below(<PinLockScreen onUnlock={() => setLocked(false)} />);

  const selectNav = (key: NavKey) => {
    if (key === 'sale') setSaleCustomer(null);
    if (key === 'collection') setCollectionCustomer(null);
    setTab(key);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg, paddingTop: topInset }}>
      {statusBar}
      {updateBanner}
      {net.isConnected === false && (
        <View style={{ backgroundColor: c.danger, paddingVertical: 6, paddingHorizontal: 8 }}>
          <Text style={{ color: '#fff', textAlign: 'center', fontSize: 12.5, fontFamily: 'Cairo_600SemiBold' }}>{t('offline')} — {t('offlineHint')}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        {tab === 'today' && (
          <TodayScreen
            version={version}
            onNewSale={(id) => { setSaleCustomer(id ?? null); setTab('sale'); }}
            onCollection={() => { setCollectionCustomer(null); setTab('collection'); }}
            onReturn={() => setTab('return')}
            onCustomer={(id) => { setDetailCustomer(id); setTab('customerDetail'); }}
            onVisit={(id) => { setVisitCustomer(id ?? null); setTab('visit'); }}
            onExpense={() => setTab('expense')}
            onNewCustomer={() => setTab('newCustomer')}
            onCloseDay={() => setTab('close')}
            onSetTarget={() => setTab('targetSetup')}
            onCustomers={() => setTab('customers')}
            onSync={() => setTab('sync')}
            onContracts={() => setTab('contracts')}
          />
        )}
        {tab === 'customers' && <CustomersScreen version={version} onSell={(id) => { setSaleCustomer(id); setTab('sale'); }} onOpen={(id) => { setDetailCustomer(id); setTab('customerDetail'); }} />}
        {tab === 'sale' && <SaleScreen key={saleCustomer ?? 'none'} customerId={saleCustomer} onSaved={afterSave} />}
        {tab === 'return' && <ReturnScreen onSaved={afterSave} />}
        {tab === 'van' && <VanStockScreen version={version} />}
        {tab === 'stocktake' && <StocktakeScreen version={version} onSaved={() => { bump(); setTab('more'); }} />}
        {tab === 'route' && (
          <RouteScreen
            version={version}
            onVisit={(id) => { setVisitCustomer(id ?? null); setTab('visit'); }}
            onCustomer={(id) => { setDetailCustomer(id); setTab('customerDetail'); }}
          />
        )}
        {tab === 'summary' && <DaySummaryScreen version={version} onPreview={(r) => { setPreviewReceipt(r); setTab('receiptPreview'); }} />}
        {tab === 'receiptPreview' && previewReceipt && <ReceiptPreviewScreen receipt={previewReceipt} onBack={() => setTab('summary')} />}
        {tab === 'custody' && <CustodyScreen version={version} />}
        {tab === 'cartridges' && <CartridgesScreen version={version} onCustomer={(id) => { setDetailCustomer(id); setTab('customerDetail'); }} />}
        {tab === 'contracts' && <ContractsScreen version={version} onOpen={(id) => { setContractId(id); setContractBack('contracts'); setTab('contract'); }} />}
        {tab === 'contract' && contractId && <ContractScreen key={contractId} contractId={contractId} onBack={() => setTab(contractBack)} onSaved={bump} />}
        {tab === 'printer' && <PrinterSettingsScreen onDone={() => setTab('more')} />}
        {tab === 'collection' && <CollectionScreen key={collectionCustomer ?? 'none'} customerId={collectionCustomer} onSaved={afterSave} />}
        {tab === 'close' && <CloseDayScreen version={version} onClosed={bump} />}
        {tab === 'sync' && <SyncScreen onSynced={bump} />}
        {tab === 'visit' && <VisitScreen customerId={visitCustomer} onSaved={afterSave} />}
        {tab === 'expense' && <ExpenseScreen onSaved={afterSave} />}
        {tab === 'newCustomer' && <NewCustomerScreen onSaved={afterSave} />}
        {tab === 'customerDetail' && detailCustomer && (
          <CustomerDetailScreen
            customerId={detailCustomer}
            onSell={(id) => { setSaleCustomer(id); setTab('sale'); }}
            onVisit={(id) => { setVisitCustomer(id); setTab('visit'); }}
            onCapturePhoto={(id) => { setDetailCustomer(id); setTab('photoCapture'); }}
            onCollection={(id) => { setCollectionCustomer(id); setTab('collection'); }}
            onContract={(id) => { setContractId(id); setContractBack('customerDetail'); setTab('contract'); }}
            onNewContract={(id) => { setDetailCustomer(id); setTab('newContract'); }}
            onBack={() => setTab('customers')}
          />
        )}
        {tab === 'newContract' && detailCustomer && (
          <NewContractScreen key={detailCustomer} customerId={detailCustomer} onBack={() => setTab('customerDetail')} onSaved={bump} />
        )}
        {tab === 'repReport' && <RepReportScreen />}
        {tab === 'pinSetup' && <PinSetupScreen onDone={() => setTab('more')} />}
        {tab === 'targetSetup' && <TargetSetupScreen onDone={() => { bump(); setTab('today'); }} onBack={() => setTab('today')} />}
        {tab === 'photoCapture' && detailCustomer && (
          <PhotoCaptureScreen customerId={detailCustomer} onDone={() => setTab('customerDetail')} />
        )}
        {tab === 'notifications' && <NotificationCenterScreen onOpen={openNotification} />}
        {tab === 'more' && (
          <MoreScreen
            version={version}
            onOpen={(next) => { if (MORE_TABS.includes(next)) setTab(next); }}
            onOpenReport={() => setTab('repReport')}
            onSetPin={() => setTab('pinSetup')}
            onSetTarget={() => setTab('targetSetup')}
            onOpenNotifications={() => setTab('notifications')}
            onToggleLanguage={toggleLanguage}
            onLogout={async () => { await unregisterPush(); await logout(); setSignedIn(false); }}
          />
        )}
      </View>
      <BottomNav active={navFor(tab)} onSelect={selectNav} />
    </SafeAreaView>
  );
}
