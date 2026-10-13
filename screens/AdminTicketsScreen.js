import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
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
import TicketCard, { PriorityBadge } from '../components/TicketCard';
import NotificationBell from '../components/NotificationBell';
import EmptyState from '../components/EmptyState';
import useTickets from '../hooks/useTickets';
import {
  subscribeTechnicians,
  seedSampleTechnicians,
} from '../firebase/technicians';
import {
  autoAssignTicket,
  findBestTechnician,
  updateTicket,
} from '../firebase/tickets';
import { createNotification } from '../firebase/messaging';

const ACTIVE_WORKLOAD_STATUSES = ['assigned', 'accepted', 'in_progress', 'parts_ordered', 'on_hold'];

export default function AdminTicketsScreen({ navigation }) {
  const { colors: themeColors } = useTheme();
  const { tickets, loading } = useTickets();
  const [technicians, setTechnicians] = useState([]);
  const [assigningTicketId, setAssigningTicketId] = useState('');
  const [selectedTicketForAssign, setSelectedTicketForAssign] = useState(null);
  const [seedingTechs, setSeedingTechs] = useState(false);
  const [autoAssigningBatch, setAutoAssigningBatch] = useState(false);
  const autoAssigningRef = useRef(new Set());

  // Subscribe to real-time technicians
  useEffect(() => {
    const unsub = subscribeTechnicians(
      (list) => setTechnicians(list),
      () => setTechnicians([])
    );
    return unsub;
  }, []);

  // Compute best technician recommendation for the currently selected modal ticket
  const recommendedTech = useMemo(() => {
    if (!selectedTicketForAssign || !technicians.length) return null;
    return findBestTechnician(selectedTicketForAssign, technicians, tickets);
  }, [selectedTicketForAssign, technicians, tickets]);

  // Count unassigned tickets waiting for assignment
  const unassignedTickets = useMemo(() => {
    return tickets.filter(
      (t) => !t.assignedTo && ['evaluating', 'unassigned'].includes(t.status)
    );
  }, [tickets]);

  // Perform assignment for a ticket to a selected technician
  const handleAssignToTechnician = async (ticket, technician) => {
    if (!ticket || !technician) return;
    setAssigningTicketId(ticket.id);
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

      // Send in-app notification to technician
      createNotification({
        userId: technician.id,
        title: 'New ticket assigned',
        description: `${ticket.code}: ${ticket.title || 'Facilities job'} assigned to you.`,
        ticketCode: ticket.code,
        ticketId: updated.id,
        icon: 'construct-outline',
      }).catch((e) => {
        if (__DEV__) console.warn('Technician notification failed:', e?.message);
      });

      // Send in-app notification to employee reporter
      if (updated.reporterId) {
        createNotification({
          userId: updated.reporterId,
          title: 'Technician assigned',
          description: `${techName} was assigned to ${ticket.code}.`,
          ticketCode: ticket.code,
          ticketId: updated.id,
          icon: 'person-outline',
        }).catch((e) => {
          if (__DEV__) console.warn('Reporter notification failed:', e?.message);
        });
      }

      setSelectedTicketForAssign(null);
    } catch (error) {
      Alert.alert('Assignment failed', error?.message || 'Check Firebase access and try again.');
    } finally {
      setAssigningTicketId('');
    }
  };

  // Batch auto-assign all waiting unassigned tickets
  const handleAutoAssignAll = async () => {
    if (!unassignedTickets.length) {
      Alert.alert('No Tickets Waiting', 'All tickets are already assigned.');
      return;
    }
    if (!technicians.length) {
      Alert.alert('No Technicians Found', 'Seed or add technician accounts first.');
      return;
    }

    setAutoAssigningBatch(true);
    let assignedCount = 0;

    for (const ticket of unassignedTickets) {
      const bestTech = findBestTechnician(ticket, technicians, tickets);
      if (bestTech) {
        const techName = bestTech.fullName || bestTech.email || 'Technician';
        try {
          const updated = await autoAssignTicket(ticket.id, bestTech.id, techName);
          if (updated) {
            assignedCount++;
            createNotification({
              userId: bestTech.id,
              title: 'New ticket assigned',
              description: `${ticket.code} automatically assigned based on specialty matching.`,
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
          }
        } catch (err) {
          if (__DEV__) console.warn('Batch assign failed for ticket:', ticket.code, err?.message);
        }
      }
    }

    setAutoAssigningBatch(false);
    Alert.alert(
      'Auto-Assignment Completed',
      assignedCount > 0
        ? `Successfully assigned ${assignedCount} ticket(s) to eligible technicians.`
        : 'No eligible available technicians found for pending tickets.'
    );
  };

  // Seed sample technician accounts
  const handleSeedTechnicians = async () => {
    setSeedingTechs(true);
    try {
      await seedSampleTechnicians();
      Alert.alert('Technicians Added', 'Sample technicians (James Cruz, Sarah Lopez, Mark Tan, Alex Ramos) have been created.');
    } catch (e) {
      Alert.alert('Seed Failed', e?.message || 'Could not seed technicians.');
    } finally {
      setSeedingTechs(false);
    }
  };

  const renderTicket = ({ item }) => {
    const isAssigned = Boolean(item.assignedTo || item.assignedTechnician);
    return (
      <View style={[styles.ticketWrap, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
        <TicketCard
          ticket={item}
          onPress={() => navigation.navigate('Details', { ticket: item, id: item.id })}
        />
        <View style={styles.ticketFooter}>
          <View style={styles.assignedInfo}>
            <Ionicons
              name={isAssigned ? 'person-circle-outline' : 'time-outline'}
              size={16}
              color={isAssigned ? colors.primary : themeColors.textSecondary}
              style={{ marginRight: 5 }}
            />
            <Text style={[styles.assignedText, { color: isAssigned ? themeColors.textPrimary : themeColors.textSecondary }]}>
              {isAssigned ? `Assigned to ${item.assignedTechnician}` : 'Waiting for assignment'}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.assignButton, isAssigned && styles.reassignButton]}
            onPress={() => setSelectedTicketForAssign(item)}
            accessibilityRole="button"
            accessibilityLabel={isAssigned ? 'Reassign technician' : 'Assign technician'}
          >
            <Text style={styles.assignText}>{isAssigned ? 'Reassign' : 'Assign'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={['top']}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Tickets Management</Text>
          <Text style={[styles.subHeader, { color: themeColors.textSecondary }]}>
            {tickets.length} total • {unassignedTickets.length} unassigned
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <NotificationBell navigation={navigation} style={{ marginRight: 8 }} />
          {unassignedTickets.length > 0 && (
            <TouchableOpacity
              style={styles.autoAssignHeaderBtn}
              onPress={handleAutoAssignAll}
              disabled={autoAssigningBatch}
            >
              <Ionicons name="sparkles" size={14} color={colors.white} style={{ marginRight: 4 }} />
              <Text style={styles.autoAssignHeaderText}>
                {autoAssigningBatch ? 'Assigning...' : 'Auto-Assign'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {loading ? (
        <ActivityIndicator style={styles.loader} color={themeColors.primary} size="large" />
      ) : (
        <FlatList
          data={tickets}
          keyExtractor={(item) => item.id || item.code}
          renderItem={renderTicket}
          contentContainerStyle={tickets.length ? styles.list : styles.empty}
          ListEmptyComponent={
            <EmptyState
              icon="ticket-outline"
              title="No tickets yet"
              message="Submitted maintenance tickets will appear here for review and technician assignment."
            />
          }
        />
      )}

      {/* Assign Technician Modal */}
      <Modal
        visible={Boolean(selectedTicketForAssign)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedTicketForAssign(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: themeColors.surface }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: themeColors.textPrimary }]}>Assign Technician</Text>
                <Text style={[styles.modalTicketCode, { color: themeColors.primary }]}>
                  {selectedTicketForAssign?.code} • {selectedTicketForAssign?.category || 'General'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setSelectedTicketForAssign(null)}
                style={styles.modalCloseBtn}
                hitSlop={10}
              >
                <Ionicons name="close" size={24} color={themeColors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalScrollContent} showsVerticalScrollIndicator={false}>
              {/* Ticket Summary Banner */}
              <View style={[styles.ticketSummaryCard, { backgroundColor: themeColors.background, borderColor: themeColors.border }]}>
                <View style={styles.ticketSummaryTop}>
                  <Text style={[styles.ticketSummaryTitle, { color: themeColors.textPrimary }]} numberOfLines={1}>
                    {selectedTicketForAssign?.title}
                  </Text>
                  <PriorityBadge level={selectedTicketForAssign?.priority || 'medium'} />
                </View>
                <Text style={[styles.ticketSummaryLocation, { color: themeColors.textSecondary }]}>
                  Location: {selectedTicketForAssign?.location || 'General Area'}
                </Text>
              </View>

              {/* Recommended Best Match Banner */}
              {recommendedTech && (
                <View style={styles.recommendationCard}>
                  <View style={styles.recommendationHeader}>
                    <Ionicons name="sparkles" size={18} color={colors.primary} />
                    <Text style={styles.recommendationTitle}>Intelligent Recommendation</Text>
                  </View>
                  <Text style={styles.recommendationDetails}>
                    <Text style={{ fontWeight: 'bold' }}>{recommendedTech.fullName}</Text> matches specialty ({selectedTicketForAssign?.category}) and has the lowest active workload.
                  </Text>
                  <TouchableOpacity
                    style={styles.autoAssignBtn}
                    onPress={() => handleAssignToTechnician(selectedTicketForAssign, recommendedTech)}
                    disabled={Boolean(assigningTicketId)}
                  >
                    <Ionicons name="checkmark-circle" size={16} color={colors.white} style={{ marginRight: 6 }} />
                    <Text style={styles.autoAssignBtnText}>
                      {assigningTicketId ? 'Assigning...' : `Assign Best Match (${recommendedTech.fullName})`}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Available Technicians List */}
              <Text style={[styles.techListSectionTitle, { color: themeColors.textPrimary }]}>
                Eligible Technicians ({technicians.length})
              </Text>

              {technicians.length === 0 ? (
                <View style={styles.noTechsWrap}>
                  <Text style={[styles.noTechsText, { color: themeColors.textSecondary }]}>
                    No technician accounts found in database.
                  </Text>
                  <TouchableOpacity
                    style={styles.seedTechsBtn}
                    onPress={handleSeedTechnicians}
                    disabled={seedingTechs}
                  >
                    <Text style={styles.seedTechsText}>
                      {seedingTechs ? 'Creating...' : 'Seed Sample Technicians'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                technicians.map((tech) => {
                  const available = (tech.availability || 'Available') === 'Available';
                  const specialties = Array.isArray(tech.specialties)
                    ? tech.specialties
                    : String(tech.specialty || '').split(/[,/&]/).map((s) => s.trim());
                  const matchesCategory = specialties.some(
                    (s) => String(s).toLowerCase() === String(selectedTicketForAssign?.category || '').toLowerCase()
                  );
                  const activeWorkload = tickets.filter(
                    (t) => t.assignedTo === tech.id && ACTIVE_WORKLOAD_STATUSES.includes(t.status)
                  ).length;
                  const isCurrentAssignee = selectedTicketForAssign?.assignedTo === tech.id;

                  return (
                    <View
                      key={tech.id}
                      style={[
                        styles.techRowCard,
                        { backgroundColor: themeColors.background, borderColor: themeColors.border },
                        matchesCategory && styles.techRowHighlighted,
                      ]}
                    >
                      <View style={styles.techAvatar}>
                        <Text style={styles.techAvatarText}>
                          {(tech.fullName || 'T').slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                      <View style={styles.techMetaWrap}>
                        <View style={styles.techNameRow}>
                          <Text style={[styles.techName, { color: themeColors.textPrimary }]}>
                            {tech.fullName || tech.email}
                          </Text>
                          {matchesCategory && (
                            <View style={styles.matchBadge}>
                              <Text style={styles.matchBadgeText}>Specialty Match</Text>
                            </View>
                          )}
                        </View>
                        <Text style={[styles.techEmail, { color: themeColors.textSecondary }]}>
                          {tech.department || tech.specialty || 'General Maintenance'}
                        </Text>
                        <View style={styles.techBadgesRow}>
                          <View
                            style={[
                              styles.availBadge,
                              available ? styles.availBadgeGreen : styles.availBadgeYellow,
                            ]}
                          >
                            <Text
                              style={[
                                styles.availBadgeText,
                                available ? styles.availTextGreen : styles.availTextYellow,
                              ]}
                            >
                              {tech.availability || 'Available'}
                            </Text>
                          </View>
                          <Text style={[styles.workloadText, { color: themeColors.textSecondary }]}>
                            {activeWorkload} active {activeWorkload === 1 ? 'ticket' : 'tickets'}
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        style={[
                          styles.techAssignBtn,
                          isCurrentAssignee && styles.techCurrentAssignBtn,
                        ]}
                        disabled={Boolean(assigningTicketId) || isCurrentAssignee}
                        onPress={() => handleAssignToTechnician(selectedTicketForAssign, tech)}
                      >
                        <Text style={styles.techAssignBtnText}>
                          {isCurrentAssignee ? 'Assigned' : 'Assign'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: typography.size.lg, fontWeight: typography.weight.bold, color: colors.textPrimary },
  subHeader: { fontSize: typography.size.xs, marginTop: 2 },
  autoAssignHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  autoAssignHeaderText: { color: colors.white, fontSize: 11, fontWeight: 'bold' },
  loader: { marginTop: 40 },
  list: { padding: 14, paddingBottom: 32 },
  empty: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  ticketWrap: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
  },
  ticketFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  assignedInfo: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 },
  assignedText: { fontSize: typography.size.xs },
  assignButton: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  reassignButton: {
    backgroundColor: colors.textPrimary,
  },
  assignText: { color: colors.white, fontSize: typography.size.xs, fontWeight: typography.weight.bold },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  modalTitle: { fontSize: typography.size.lg, fontWeight: typography.weight.bold },
  modalTicketCode: { fontSize: typography.size.xs, fontWeight: 'bold', marginTop: 2 },
  modalCloseBtn: { padding: 4 },
  modalScrollContent: { paddingBottom: 20 },
  ticketSummaryCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  ticketSummaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  ticketSummaryTitle: { flex: 1, fontSize: typography.size.sm, fontWeight: 'bold', marginRight: 8 },
  ticketSummaryLocation: { fontSize: typography.size.xs },
  recommendationCard: {
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    padding: 14,
    marginBottom: 16,
  },
  recommendationHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  recommendationTitle: { fontSize: typography.size.xs, fontWeight: 'bold', color: colors.primary },
  recommendationDetails: { fontSize: typography.size.xs, color: colors.textPrimary, lineHeight: 18, marginBottom: 10 },
  autoAssignBtn: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  autoAssignBtnText: { color: colors.white, fontSize: typography.size.xs, fontWeight: 'bold' },
  techListSectionTitle: { fontSize: typography.size.sm, fontWeight: 'bold', marginBottom: 10 },
  noTechsWrap: { alignItems: 'center', paddingVertical: 20 },
  noTechsText: { fontSize: typography.size.xs, marginBottom: 10 },
  seedTechsBtn: { backgroundColor: colors.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  seedTechsText: { color: colors.white, fontSize: typography.size.xs, fontWeight: 'bold' },
  techRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  techRowHighlighted: {
    borderColor: colors.primary,
  },
  techAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E5EAF2',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  techAvatarText: { color: colors.primary, fontWeight: 'bold', fontSize: 16 },
  techMetaWrap: { flex: 1, marginRight: 8 },
  techNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  techName: { fontSize: typography.size.sm, fontWeight: 'bold' },
  matchBadge: { backgroundColor: '#DCFCE7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  matchBadgeText: { fontSize: 9, color: colors.green, fontWeight: 'bold' },
  techEmail: { fontSize: 11, marginTop: 1 },
  techBadgesRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  availBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  availBadgeGreen: { backgroundColor: '#DCFCE7' },
  availBadgeYellow: { backgroundColor: '#FEF3C7' },
  availBadgeText: { fontSize: 10, fontWeight: 'bold' },
  availTextGreen: { color: colors.green },
  availTextYellow: { color: '#B45309' },
  workloadText: { fontSize: 10 },
  techAssignBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 7,
  },
  techCurrentAssignBtn: {
    backgroundColor: colors.border,
  },
  techAssignBtnText: { color: colors.white, fontSize: typography.size.xs, fontWeight: 'bold' },
});
