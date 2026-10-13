import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useIsFocused } from '@react-navigation/native';
import colors from '../constants/colors';
import useTheme from '../contexts/ThemeContext';
import typography from '../constants/typography';
import { PriorityBadge } from '../components/TicketCard';
import { getEquipmentById, normalizeAssetId } from '../firebase/equipment';
import useAuth from '../hooks/useAuth';
import useTickets from '../hooks/useTickets';

const BARCODE_SETTINGS = {
  barcodeTypes: ['qr', 'code128', 'code39', 'code93', 'ean13', 'ean8', 'upc_a', 'upc_e'],
};

export default function ScanEquipmentScreen({ navigation }) {
  const { colors: themeColors } = useTheme();
  const { role, isAdmin } = useAuth();
  const isTechnician = role === 'technician';
  const { tickets } = useTickets();

  const [permission, requestPermission] = useCameraPermissions();
  const [assetInput, setAssetInput] = useState('');
  const [equipment, setEquipment] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [scanError, setScanError] = useState('');
  const isFocused = useIsFocused();

  const lookupAsset = useCallback(async (value) => {
    const assetId = normalizeAssetId(value);
    if (!assetId) {
      setScanError('Enter or scan an equipment ID.');
      setScanning(false);
      return;
    }
    setAssetInput(assetId);
    setScanning(true);
    setLookingUp(true);
    setScanError('');
    try {
      const found = await getEquipmentById(assetId);
      setEquipment(found);
      if (!found) {
        setScanError(`No equipment matched "${assetId}". Check the ID or add it from Equipment.`);
        // Allow automatic rescanning after 2.5 seconds
        setTimeout(() => setScanning(false), 2500);
      }
    } catch {
      setEquipment(null);
      setScanError('Could not load equipment. Check your connection and Firebase access.');
      setScanning(false);
    } finally {
      setLookingUp(false);
    }
  }, []);

  const handleBarcode = useCallback(({ data }) => {
    if (scanning) return;
    lookupAsset(data);
  }, [lookupAsset, scanning]);

  // Active tickets matching scanned equipment
  const activeTickets = useMemo(() => {
    if (!equipment) return [];
    const eqId = (equipment.assetId || equipment.id || '').toUpperCase();
    const eqName = String(equipment.name || '').toLowerCase();
    return tickets.filter((t) => {
      const matchId = String(t.equipmentId || '').toUpperCase() === eqId;
      const matchName = eqName && String(t.equipmentName || '').toLowerCase() === eqName;
      return (matchId || matchName) && !['completed', 'resolved'].includes(t.status);
    });
  }, [equipment, tickets]);

  const resetScanner = () => {
    setEquipment(null);
    setScanError('');
    setScanning(false);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        {navigation.canGoBack() && (
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.headerBackBtn}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={22} color={themeColors.textPrimary} />
          </TouchableOpacity>
        )}
        <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Scan Equipment</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Camera View */}
        <View style={styles.cameraCard}>
          {!permission ? (
            <View style={styles.cameraPlaceholder}><ActivityIndicator color={colors.white} /></View>
          ) : !permission.granted ? (
            <View style={styles.permissionPrompt}>
              <Ionicons name="camera-outline" size={34} color={colors.white} />
              <Text style={styles.permissionText}>Camera access is needed to scan an equipment label.</Text>
              <TouchableOpacity style={styles.permissionButton} onPress={requestPermission}>
                <Text style={styles.permissionButtonText}>Allow Camera</Text>
              </TouchableOpacity>
            </View>
          ) : isFocused ? (
            <View style={styles.cameraContainer}>
              <CameraView
                style={styles.camera}
                facing="back"
                barcodeScannerSettings={BARCODE_SETTINGS}
                onBarcodeScanned={scanning ? undefined : handleBarcode}
              />
              <View style={[StyleSheet.absoluteFill, styles.scanOverlay]} pointerEvents="box-none">
                <View style={styles.scanFrame}><View style={styles.laserLine} /></View>
                <Text style={styles.cameraHint}>
                  {scanning ? 'Processing barcode...' : 'Point camera at the equipment QR or barcode label.'}
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.cameraPlaceholder}><Text style={styles.cameraHint}>Camera paused</Text></View>
          )}
        </View>

        {/* Manual Asset ID Search */}
        <View style={styles.manualRow}>
          <TextInput
            value={assetInput}
            onChangeText={setAssetInput}
            style={[styles.input, { backgroundColor: themeColors.surface, borderColor: themeColors.border, color: themeColors.textPrimary }]}
            placeholder="Equipment ID, e.g. RTU-04"
            placeholderTextColor={themeColors.placeholder}
            autoCapitalize="characters"
            returnKeyType="search"
            onSubmitEditing={() => lookupAsset(assetInput)}
          />
          <TouchableOpacity
            style={styles.searchButton}
            onPress={() => lookupAsset(assetInput)}
            accessibilityRole="button"
            accessibilityLabel="Find equipment"
          >
            <Ionicons name="search" size={19} color={colors.white} />
          </TouchableOpacity>
        </View>

        {scanning && (
          <TouchableOpacity style={styles.scanAgain} onPress={resetScanner}>
            <Ionicons name="refresh-outline" size={16} color={colors.primary} />
            <Text style={styles.scanAgainText}>Scan another item</Text>
          </TouchableOpacity>
        )}

        {lookingUp && <ActivityIndicator style={styles.loader} color={colors.primary} />}
        {scanError ? <Text style={styles.error}>{scanError}</Text> : null}

        {/* Equipment Result Card */}
        {equipment && (
          <View style={[styles.card, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
            <View style={styles.cardHeader}>
              <View style={styles.iconCircle}>
                <Ionicons name="construct-outline" size={22} color={colors.primary} />
              </View>
              <View style={styles.cardTitleWrap}>
                <Text style={[styles.cardTitle, { color: themeColors.textPrimary }]}>{equipment.name}</Text>
                <Text style={styles.assetId}>{equipment.assetId || equipment.id}</Text>
              </View>
            </View>

            <DetailRow label="Location" value={equipment.location || 'Not set'} />
            <DetailRow label="Installed" value={equipment.installed || 'Not set'} />
            <DetailRow label="Status" value={equipment.status || 'Operational'} badge />

            <View style={[styles.divider, { backgroundColor: themeColors.border }]} />

            {/* Active Tickets for this Equipment */}
            {activeTickets.length > 0 && (
              <View style={styles.activeTicketsSection}>
                <View style={styles.sectionHeaderRow}>
                  <Text style={[styles.historyTitle, { color: themeColors.textSecondary }]}>
                    Active Tickets ({activeTickets.length})
                  </Text>
                  <View style={styles.activeBadge}>
                    <Text style={styles.activeBadgeText}>Open Issues</Text>
                  </View>
                </View>
                {activeTickets.map((t) => (
                  <TouchableOpacity
                    key={t.id}
                    style={[styles.ticketRow, { backgroundColor: themeColors.background, borderColor: themeColors.border }]}
                    onPress={() => {
                      if (isTechnician) {
                        navigation.navigate('TechStatus', {
                          ticketId: t.id,
                          ticketCode: t.code,
                          ticketTitle: t.title,
                        });
                      } else {
                        navigation.navigate('TicketDetail', { ticket: t, id: t.id });
                      }
                    }}
                  >
                    <View style={styles.ticketRowLeft}>
                      <Text style={[styles.ticketRowCode, { color: themeColors.primary }]}>{t.code}</Text>
                      <Text style={[styles.ticketRowTitle, { color: themeColors.textPrimary }]} numberOfLines={1}>
                        {t.title}
                      </Text>
                    </View>
                    <PriorityBadge level={t.priority || 'medium'} />
                  </TouchableOpacity>
                ))}
                <View style={[styles.divider, { backgroundColor: themeColors.border }]} />
              </View>
            )}

            {/* Maintenance History */}
            <Text style={[styles.historyTitle, { color: themeColors.textSecondary }]}>Maintenance History</Text>
            {(equipment.history || []).length ? (
              equipment.history.map((entry, index) => (
                <Text key={index} style={[styles.historyItem, { color: themeColors.textSecondary }]}>
                  • {typeof entry === 'string' ? entry : entry.description || entry.title || 'Maintenance record'}
                </Text>
              ))
            ) : (
              <Text style={[styles.historyItem, { color: themeColors.textSecondary }]}>
                No past maintenance issues recorded for this asset.
              </Text>
            )}

            {/* Role-Specific Actions */}
            <View style={styles.actionButtonGroup}>
              <TouchableOpacity
                style={styles.reportButton}
                onPress={() => navigation.navigate('NewTicket', { equipment })}
                accessibilityRole="button"
                accessibilityLabel={'Report a problem for ' + equipment.name}
              >
                <Ionicons name="alert-circle-outline" size={18} color={colors.white} style={{ marginRight: 6 }} />
                <Text style={styles.reportButtonText}>
                  {isAdmin ? 'Create Ticket for Asset' : isTechnician ? 'Report Equipment Issue' : 'Report a Problem'}
                </Text>
              </TouchableOpacity>

              {isAdmin && (
                <TouchableOpacity
                  style={[styles.secondaryButton, { borderColor: themeColors.border }]}
                  onPress={() => navigation.navigate('Main', { screen: 'Equip' })}
                >
                  <Text style={[styles.secondaryButtonText, { color: themeColors.textPrimary }]}>View in Equipment List</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailRow({ label, value, badge }) {
  const { colors: themeColors } = useTheme();
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: themeColors.textSecondary }]}>{label}</Text>
      {badge ? <PriorityBadge level={value} /> : <Text style={[styles.detailValue, { color: themeColors.textPrimary }]}>{value}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerBackBtn: { marginRight: 12 },
  headerTitle: { fontSize: typography.size.xl, fontWeight: typography.weight.bold, color: colors.textPrimary },
  content: { paddingBottom: 40 },
  cameraCard: { height: 260, backgroundColor: '#181E27', overflow: 'hidden' },
  cameraContainer: { flex: 1, position: 'relative' },
  camera: { flex: 1 },
  cameraPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scanOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.18)' },
  scanFrame: { width: 200, height: 160, borderRadius: 14, borderWidth: 2, borderColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  laserLine: { width: '88%', height: 2, backgroundColor: colors.green, shadowColor: colors.green, shadowOpacity: 0.8, shadowRadius: 5, elevation: 3 },
  cameraHint: { fontSize: typography.size.xs, color: 'rgba(255,255,255,0.85)', marginTop: 14, textAlign: 'center', paddingHorizontal: 20 },
  permissionPrompt: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  permissionText: { color: colors.white, textAlign: 'center', marginTop: 10, fontSize: typography.size.sm },
  permissionButton: { marginTop: 14, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: colors.primary },
  permissionButtonText: { color: colors.white, fontSize: typography.size.xs, fontWeight: typography.weight.bold },
  manualRow: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 14 },
  input: { flex: 1, height: 46, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, color: colors.textPrimary, fontSize: typography.size.sm },
  searchButton: { width: 48, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  scanAgain: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, alignSelf: 'center', paddingVertical: 10, marginTop: 4 },
  scanAgainText: { color: colors.primary, fontSize: typography.size.xs, fontWeight: typography.weight.semibold },
  loader: { marginTop: 16 },
  error: { marginHorizontal: 16, marginTop: 12, color: colors.danger, fontSize: typography.size.xs, textAlign: 'center' },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 18, marginHorizontal: 16, marginTop: 14 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 14, gap: 10 },
  iconCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(24,119,242,0.1)', alignItems: 'center', justifyContent: 'center' },
  cardTitleWrap: { flex: 1 },
  cardTitle: { fontSize: typography.size.md, fontWeight: typography.weight.bold, color: colors.textPrimary },
  assetId: { fontSize: typography.size.xs, color: colors.primary, fontWeight: typography.weight.bold, marginTop: 2 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 9 },
  detailLabel: { fontSize: typography.size.sm, color: colors.textSecondary },
  detailValue: { fontSize: typography.size.sm, fontWeight: typography.weight.semibold, color: colors.textPrimary },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 14 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  activeTicketsSection: { marginBottom: 6 },
  activeBadge: { backgroundColor: '#FEE2E2', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  activeBadgeText: { fontSize: 10, color: '#DC2626', fontWeight: 'bold' },
  ticketRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10, borderRadius: 8, borderWidth: 1, marginBottom: 6 },
  ticketRowLeft: { flex: 1, marginRight: 8 },
  ticketRowCode: { fontSize: 11, fontWeight: 'bold' },
  ticketRowTitle: { fontSize: typography.size.xs, marginTop: 2 },
  historyTitle: { fontSize: typography.size.xs, fontWeight: typography.weight.bold, color: colors.textSecondary, marginBottom: 6 },
  historyItem: { fontSize: typography.size.xs, color: colors.textSecondary, lineHeight: 18, marginBottom: 2 },
  actionButtonGroup: { marginTop: 18, gap: 10 },
  reportButton: { minHeight: 46, borderRadius: 8, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  reportButtonText: { color: colors.white, fontSize: typography.size.sm, fontWeight: typography.weight.bold },
  secondaryButton: { minHeight: 42, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  secondaryButtonText: { fontSize: typography.size.xs, fontWeight: typography.weight.semibold },
});
