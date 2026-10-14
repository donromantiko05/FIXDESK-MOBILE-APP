import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import colors from '../constants/colors';
import useTheme from '../contexts/ThemeContext';
import typography from '../constants/typography';
import { PriorityBadge } from '../components/TicketCard';
import useTickets from '../hooks/useTickets';
import { subscribeTechnicians, seedSampleTechnicians } from '../firebase/technicians';
import { autoAssignTicket, findBestTechnician, updateTicket, getTicketById } from '../firebase/tickets';
import { createNotification } from '../firebase/messaging';

const ACTIVE_WORKLOAD_STATUSES = ['assigned', 'accepted', 'in_progress', 'parts_ordered', 'on_hold'];

export default function AssignTechnicianScreen({ navigation, route }) {
  const { colors: themeColors } = useTheme();
  const paramTicket = route?.params?.ticket;
  const paramTicketId = route?.params?.ticketId;
  const { tickets } = useTickets();

  const ticket = useMemo(() => {
    if (paramTicket) return paramTicket;
    if (paramTicketId) return tickets.find((t) => t.id === paramTicketId || t.code === paramTicketId) || getTicketById(paramTicketId);
    return null;
  }, [paramTicket, paramTicketId, tickets]);

  const [technicians, setTechnicians] = useState([]);
  const [loadingTechs, setLoadingTechs] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsub = subscribeTechnicians(
      (list) => {
        setTechnicians(list);
        setLoadingTechs(false);
      },
      () => {
        setTechnicians([]);
        setLoadingTechs(false);
      }
    );
    return unsub;
  }, []);

  const recommendedTech = useMemo(() => {
    if (!ticket || !technicians.length) return null;
    return findBestTechnician(ticket, technicians, tickets);
  }, [ticket, technicians, tickets]);

  const handleAssign = async (technician) => {
    if (!ticket || !technician || saving) return;
    if (['completed', 'resolved'].includes(String(ticket.status || '').toLowerCase())) {
      Alert.alert('Cannot Reassign', 'This ticket is already marked as Completed and cannot be reassigned.');
      return;
    }
    setSaving(true);
    const techName = technician.fullName || technician.email || 'Technician';

    try {
      const updated = await updateTicket(ticket.id, {
        status: 'assigned',
        assignedTo: technician.id,
        assignedTechnician: techName,
        assignedAt: new Date(),
        timelineEntry: {
          title: 'Technician Assigned',
          subtitle: `${techName} assigned by Administrator`,
          time: new Date().toLocaleString(),
          done: true,
        },
      });

      createNotification({
        userId: technician.id,
        title: 'New ticket assigned',
        description: `${ticket.code}: ${ticket.title} assigned to you.`,
        ticketCode: ticket.code,
        ticketId: updated.id,
        icon: 'construct-outline',
      }).catch(() => {});

      if (updated.reporterId) {
        createNotification({
          userId: updated.reporterId,
          title: 'Technician assigned',
          description: `${techName} was assigned to ${ticket.code}.`,
          ticketCode: ticket.code,
          ticketId: updated.id,
          icon: 'person-outline',
        }).catch(() => {});
      }

      Alert.alert(
        'Assignment Successful',
        `Ticket ${ticket.code} has been assigned to ${techName}.`,
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      );
    } catch (err) {
      Alert.alert('Assignment Failed', err?.message || 'Check Firebase permissions and try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!ticket) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]}>
        <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={24} color={themeColors.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Assign Technician</Text>
        </View>
        <View style={styles.emptyWrap}>
          <Text style={[styles.emptyText, { color: themeColors.textSecondary }]}>No ticket selected.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={themeColors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Assign Technician</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Ticket summary card */}
        <View style={[styles.ticketCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
          <View style={styles.cardTopRow}>
            <Text style={[styles.ticketCode, { color: themeColors.primary }]}>{ticket.code}</Text>
            <PriorityBadge level={ticket.priority || 'medium'} />
          </View>
          <Text style={[styles.ticketTitle, { color: themeColors.textPrimary }]}>{ticket.title}</Text>
          <Text style={[styles.ticketCategory, { color: themeColors.textSecondary }]}>
            Category: {ticket.category || 'General'} • {ticket.location || 'Location'}
          </Text>
        </View>

        {/* Intelligent Recommendation */}
        {recommendedTech && (
          <View style={styles.recommendationCard}>
            <View style={styles.recHeader}>
              <Ionicons name="sparkles" size={18} color={colors.primary} />
              <Text style={styles.recTitle}>Intelligent Recommendation</Text>
            </View>
            <Text style={styles.recBody}>
              <Text style={{ fontWeight: 'bold' }}>{recommendedTech.fullName}</Text> specializes in {ticket.category} and has the lowest current active workload.
            </Text>
            <TouchableOpacity
              style={styles.recButton}
              onPress={() => handleAssign(recommendedTech)}
              disabled={saving}
            >
              <Text style={styles.recButtonText}>
                {saving ? 'Assigning...' : `Assign ${recommendedTech.fullName}`}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <Text style={[styles.sectionHeading, { color: themeColors.textPrimary }]}>All Eligible Technicians</Text>

        {loadingTechs ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
        ) : technicians.length === 0 ? (
          <View style={styles.emptyTechs}>
            <Text style={[styles.emptyText, { color: themeColors.textSecondary }]}>No technician accounts registered yet.</Text>
            <TouchableOpacity
              style={styles.seedBtn}
              onPress={async () => {
                await seedSampleTechnicians();
                Alert.alert('Success', 'Sample technicians created.');
              }}
            >
              <Text style={styles.seedBtnText}>Seed Sample Technicians</Text>
            </TouchableOpacity>
          </View>
        ) : (
          technicians.map((tech) => {
            const available = (tech.availability || 'Available') === 'Available';
            const specialties = Array.isArray(tech.specialties)
              ? tech.specialties
              : String(tech.specialty || '').split(/[,/&]/).map((s) => s.trim());
            const matchesCategory = specialties.some(
              (s) => String(s).toLowerCase() === String(ticket?.category || '').toLowerCase()
            );
            const activeWorkload = tickets.filter(
              (t) => t.assignedTo === tech.id && ACTIVE_WORKLOAD_STATUSES.includes(t.status)
            ).length;

            return (
              <View
                key={tech.id}
                style={[
                  styles.techCard,
                  { backgroundColor: themeColors.surface, borderColor: themeColors.border },
                  matchesCategory && styles.techCardMatch,
                ]}
              >
                <View style={styles.techAvatar}>
                  <Text style={styles.techAvatarText}>
                    {(tech.fullName || tech.email || 'T').slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.techDetails}>
                  <View style={styles.techRow}>
                    <Text style={[styles.techName, { color: themeColors.textPrimary }]}>{tech.fullName || tech.email}</Text>
                    {matchesCategory && (
                      <View style={styles.matchBadge}>
                        <Text style={styles.matchBadgeText}>Match</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.techSpecialty, { color: themeColors.textSecondary }]}>
                    {tech.specialty || tech.department || 'Facilities Maintenance'}
                  </Text>
                  <View style={styles.metaRow}>
                    <Text style={[styles.availText, available ? styles.availGreen : styles.availYellow]}>
                      {tech.availability || 'Available'}
                    </Text>
                    <Text style={[styles.workloadText, { color: themeColors.textSecondary }]}>
                      • {activeWorkload} active {activeWorkload === 1 ? 'ticket' : 'tickets'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={styles.assignBtn}
                  onPress={() => handleAssign(tech)}
                  disabled={saving}
                >
                  <Text style={styles.assignBtnText}>Assign</Text>
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: typography.size.lg, fontWeight: typography.weight.bold },
  content: { padding: 16, paddingBottom: 40 },
  ticketCard: { borderRadius: 12, borderWidth: 1, padding: 16, marginBottom: 16 },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  ticketCode: { fontSize: typography.size.xs, fontWeight: 'bold' },
  ticketTitle: { fontSize: typography.size.md, fontWeight: 'bold', marginBottom: 4 },
  ticketCategory: { fontSize: typography.size.xs },
  recommendationCard: {
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    padding: 16,
    marginBottom: 20,
  },
  recHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  recTitle: { fontSize: typography.size.xs, fontWeight: 'bold', color: colors.primary },
  recBody: { fontSize: typography.size.xs, lineHeight: 18, marginBottom: 12 },
  recButton: { backgroundColor: colors.primary, borderRadius: 8, paddingVertical: 10, alignItems: 'center' },
  recButtonText: { color: colors.white, fontSize: typography.size.xs, fontWeight: 'bold' },
  sectionHeading: { fontSize: typography.size.sm, fontWeight: 'bold', marginBottom: 12 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: typography.size.sm },
  emptyTechs: { alignItems: 'center', paddingVertical: 24 },
  seedBtn: { backgroundColor: colors.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, marginTop: 12 },
  seedBtnText: { color: colors.white, fontSize: typography.size.xs, fontWeight: 'bold' },
  techCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  techCardMatch: { borderColor: colors.primary },
  techAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E5EAF2', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  techAvatarText: { color: colors.primary, fontWeight: 'bold', fontSize: 16 },
  techDetails: { flex: 1, marginRight: 8 },
  techRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  techName: { fontSize: typography.size.sm, fontWeight: 'bold' },
  matchBadge: { backgroundColor: '#DCFCE7', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 },
  matchBadgeText: { fontSize: 9, color: colors.green, fontWeight: 'bold' },
  techSpecialty: { fontSize: 11, marginTop: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  availText: { fontSize: 10, fontWeight: 'bold' },
  availGreen: { color: colors.green },
  availYellow: { color: '#B45309' },
  workloadText: { fontSize: 10, marginLeft: 4 },
  assignBtn: { backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 7 },
  assignBtnText: { color: colors.white, fontSize: typography.size.xs, fontWeight: 'bold' },
});

