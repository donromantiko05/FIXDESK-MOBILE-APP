import { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  FlatList,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import colors from '../constants/colors';
import useTheme from '../contexts/ThemeContext';
import typography from '../constants/typography';
import { PriorityBadge } from '../components/TicketCard';
import useAuth from '../hooks/useAuth';
import useTickets from '../hooks/useTickets';

export default function TechHistoryScreen({ navigation, route }) {
  const { colors: themeColors } = useTheme();
  const { user, profile } = useAuth();
  const { tickets } = useTickets();
  const paramTicket = route?.params?.ticket;

  const techId = user?.uid;
  const techName = profile?.fullName || user?.displayName || '';

  // Completed tickets for this technician
  const completedTickets = useMemo(() => {
    return tickets.filter((t) => {
      const isMyTicket =
        t.assignedTo === techId ||
        (techName && t.assignedTechnician === techName);
      const isDone = ['completed', 'resolved'].includes(t.status);
      return isMyTicket && isDone;
    });
  }, [tickets, techId, techName]);

  // If viewing a specific ticket passed via navigation params
  if (paramTicket) {
    return (
      <SingleTicketHistoryView
        ticket={paramTicket}
        navigation={navigation}
        themeColors={themeColors}
      />
    );
  }

  // Otherwise, render Technician's Completed Jobs History list
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={['top']}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Work History</Text>
          <View style={styles.badgeCount}>
            <Text style={styles.badgeCountText}>{completedTickets.length} completed</Text>
          </View>
        </View>
      </View>

      {completedTickets.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="checkmark-done-circle-outline" size={54} color={themeColors.textSecondary} style={{ marginBottom: 14 }} />
          <Text style={[styles.emptyTitle, { color: themeColors.textPrimary }]}>No Completed Jobs Yet</Text>
          <Text style={[styles.emptySubtitle, { color: themeColors.textSecondary }]}>
            Tickets that you accept and mark as Completed will be recorded here in your maintenance history.
          </Text>
          <TouchableOpacity
            style={styles.viewQueueButton}
            onPress={() => navigation.navigate('Main', { screen: 'Queue' })}
          >
            <Text style={styles.viewQueueText}>View Active Queue</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={completedTickets}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[styles.historyCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}
              onPress={() => navigation.navigate('TicketDetail', { ticket: item, id: item.id })}
              activeOpacity={0.8}
            >
              <View style={styles.cardHeader}>
                <View style={styles.cardCodeRow}>
                  <Text style={[styles.ticketCode, { color: themeColors.primary }]}>{item.code || item.id}</Text>
                  <View style={styles.completedTag}>
                    <Ionicons name="checkmark-circle" size={13} color={colors.green} />
                    <Text style={styles.completedTagText}>Completed</Text>
                  </View>
                </View>
                <PriorityBadge level={item.priority || 'medium'} />
              </View>

              <Text style={[styles.ticketTitle, { color: themeColors.textPrimary }]} numberOfLines={2}>
                {item.title}
              </Text>

              <View style={styles.metaRow}>
                <Ionicons name="location-outline" size={14} color={themeColors.textSecondary} />
                <Text style={[styles.metaText, { color: themeColors.textSecondary }]}>{item.location || 'Location not specified'}</Text>
              </View>

              {item.workLog ? (
                <View style={[styles.workLogBox, { backgroundColor: themeColors.background, borderColor: themeColors.border }]}>
                  <Text style={[styles.workLogLabel, { color: themeColors.textSecondary }]}>Work Log:</Text>
                  <Text style={[styles.workLogText, { color: themeColors.textPrimary }]} numberOfLines={2}>
                    {item.workLog}
                  </Text>
                </View>
              ) : null}

              {item.completionPhotos && item.completionPhotos.length > 0 && (
                <View style={styles.photoRow}>
                  {item.completionPhotos.slice(0, 3).map((uri, idx) => (
                    <Image key={idx} source={{ uri }} style={styles.photoThumbnail} />
                  ))}
                  {item.completionPhotos.length > 3 && (
                    <View style={styles.morePhotosBadge}>
                      <Text style={styles.morePhotosText}>+{item.completionPhotos.length - 3}</Text>
                    </View>
                  )}
                </View>
              )}

              <View style={[styles.divider, { backgroundColor: themeColors.border }]} />

              <View style={styles.cardFooter}>
                <Text style={[styles.dateText, { color: themeColors.textSecondary }]}>
                  {item.completedAt?.toDate
                    ? 'Finished ' + item.completedAt.toDate().toLocaleDateString()
                    : item.filedDate ? 'Filed ' + item.filedDate : 'Completed'}
                </Text>
                <View style={styles.viewDetailsRow}>
                  <Text style={[styles.viewDetailsText, { color: themeColors.primary }]}>View Details</Text>
                  <Ionicons name="chevron-forward" size={14} color={themeColors.primary} />
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

function SingleTicketHistoryView({ ticket, navigation, themeColors }) {
  const isDone = ['completed', 'resolved'].includes(ticket.status);
  const isInProgress = ['in_progress', 'accepted', 'parts_ordered', 'on_hold'].includes(ticket.status);

  const statusSteps = [
    { label: 'Reported', done: true },
    { label: 'Evaluated', done: true },
    { label: 'Technician Assigned', done: Boolean(ticket.assignedTo || ticket.assignedTechnician) },
    { label: 'Accepted', done: ['accepted', 'in_progress', 'parts_ordered', 'on_hold', 'completed', 'resolved'].includes(ticket.status) },
    { label: 'Repair in Progress', done: isInProgress || isDone },
    { label: 'Completed', done: isDone },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={8}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={themeColors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Ticket History</Text>
        <View style={styles.headerRightSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.listContent}>
        <View style={[styles.historyCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.ticketCode, { color: themeColors.primary }]}>{ticket.code || ticket.id}</Text>
            <PriorityBadge level={ticket.priority || 'medium'} />
          </View>
          <Text style={[styles.ticketTitle, { color: themeColors.textPrimary }]}>{ticket.title}</Text>
          <Text style={[styles.metaText, { color: themeColors.textSecondary, marginTop: 4 }]}>
            {ticket.category || 'General'} • {ticket.location || 'Location not specified'}
          </Text>

          <View style={[styles.divider, { backgroundColor: themeColors.border }]} />

          <Text style={[styles.sectionHeading, { color: themeColors.textPrimary }]}>Progress Milestones</Text>
          {statusSteps.map((step, idx) => (
            <View key={idx} style={styles.stepRow}>
              <Ionicons
                name={step.done ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={step.done ? colors.green : themeColors.textSecondary}
              />
              <Text style={[styles.stepLabel, { color: step.done ? themeColors.textPrimary : themeColors.textSecondary }]}>
                {step.label}
              </Text>
            </View>
          ))}

          {ticket.workLog ? (
            <>
              <View style={[styles.divider, { backgroundColor: themeColors.border }]} />
              <Text style={[styles.sectionHeading, { color: themeColors.textPrimary }]}>Work Notes</Text>
              <Text style={[styles.workLogText, { color: themeColors.textSecondary }]}>{ticket.workLog}</Text>
            </>
          ) : null}
        </View>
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
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    color: colors.textPrimary,
  },
  badgeCount: {
    backgroundColor: 'rgba(24,119,242,0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  badgeCountText: {
    fontSize: 11,
    color: colors.primary,
    fontWeight: 'bold',
  },
  backBtn: { padding: 4 },
  headerRightSpacer: { width: 32 },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  emptyTitle: {
    fontSize: typography.size.md,
    fontWeight: typography.weight.bold,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: typography.size.xs,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  viewQueueButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  viewQueueText: {
    color: colors.white,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
  },
  historyCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
    backgroundColor: colors.surface,
    borderColor: colors.border,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ticketCode: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
  },
  completedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  completedTagText: {
    fontSize: 10,
    color: colors.green,
    fontWeight: 'bold',
  },
  ticketTitle: {
    fontSize: typography.size.sm,
    fontWeight: typography.weight.bold,
    marginBottom: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 8,
  },
  metaText: {
    fontSize: typography.size.xs,
  },
  workLogBox: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 10,
    marginTop: 4,
    marginBottom: 8,
  },
  workLogLabel: {
    fontSize: 10,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  workLogText: {
    fontSize: typography.size.xs,
    lineHeight: 16,
  },
  photoRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
    marginBottom: 6,
  },
  photoThumbnail: {
    width: 48,
    height: 48,
    borderRadius: 6,
    backgroundColor: colors.border,
  },
  morePhotosBadge: {
    width: 48,
    height: 48,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  morePhotosText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: 'bold',
  },
  divider: {
    height: 1,
    marginVertical: 10,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dateText: {
    fontSize: typography.size.xs,
  },
  viewDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewDetailsText: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
  },
  sectionHeading: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
    marginBottom: 10,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  stepLabel: {
    fontSize: typography.size.xs,
  },
});
