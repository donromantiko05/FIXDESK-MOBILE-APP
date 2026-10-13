import { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import colors from '../constants/colors';
import useTheme from '../contexts/ThemeContext';
import typography from '../constants/typography';
import { PriorityBadge } from '../components/TicketCard';
import Timeline from '../components/Timeline';
import useTicketDetail from '../hooks/useTicketDetail';

export default function TicketDetailScreen({ navigation, route }) {
  const { colors: themeColors } = useTheme();
  const paramTicket = route?.params?.ticket;
  const paramId = route?.params?.id || paramTicket?.id || paramTicket?.code;
  const { ticket, loading } = useTicketDetail(paramId, paramTicket);

  if (loading) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={['top']}>
        <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
          <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={24} color={themeColors.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Ticket Detail</Text>
          <View style={styles.headerRightSpacer} />
        </View>
        <ActivityIndicator style={{ marginTop: 60 }} color={themeColors.primary} size="large" />
      </SafeAreaView>
    );
  }

  if (!ticket) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={['top']}>
        <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
          <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={24} color={themeColors.textPrimary} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Ticket Detail</Text>
          <View style={styles.headerRightSpacer} />
        </View>
        <View style={styles.emptyWrap}>
          <Ionicons name="alert-circle-outline" size={48} color={themeColors.textSecondary} style={{ marginBottom: 12 }} />
          <Text style={[styles.emptyTitle, { color: themeColors.textPrimary }]}>Ticket Not Found</Text>
          <Text style={[styles.emptySubtitle, { color: themeColors.textSecondary }]}>
            This ticket may have been removed or does not exist.
          </Text>
          <TouchableOpacity style={styles.goBackBtn} onPress={() => navigation.goBack()}>
            <Text style={styles.goBackText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const displayTitle =
    ticket.fullTitle ||
    (ticket.title && ticket.location
      ? `${ticket.title} — ${ticket.location}`
      : ticket.title || 'Facilities Ticket');

  const photos = ticket.photos || [];
  const completionPhotos = ticket.completionPhotos || [];
  const isDone = ['completed', 'resolved'].includes(ticket.status);

  // Dynamic milestone generation
  const timeline = (ticket.timeline && ticket.timeline.length) ? ticket.timeline : [
    {
      title: 'Reported',
      time: ticket.filedDate || (ticket.createdAt?.toDate ? ticket.createdAt.toDate().toLocaleString() : 'Recorded in system'),
      done: true,
    },
    {
      title: 'Priority Evaluated',
      subtitle: `Priority set to ${(ticket.priority || 'Medium').toUpperCase()}`,
      done: true,
    },
    {
      title: 'Technician Assigned',
      subtitle: ticket.assignedTechnician ? `${ticket.assignedTechnician} assigned` : 'Awaiting assignment',
      done: Boolean(ticket.assignedTo || ticket.assignedTechnician),
    },
    {
      title: 'Repair In Progress',
      subtitle: ticket.workLog ? ticket.workLog : undefined,
      done: ['accepted', 'in_progress', 'parts_ordered', 'on_hold', 'completed', 'resolved'].includes(ticket.status),
    },
    {
      title: 'Completed',
      subtitle: isDone ? (ticket.completedAt?.toDate ? ticket.completedAt.toDate().toLocaleString() : 'Repair finished') : undefined,
      done: isDone,
    },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={['top']}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={12}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={themeColors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Ticket Detail</Text>
        <View style={styles.headerRightSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Ticket Info Card */}
        <View style={[styles.card, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.title, { color: themeColors.textPrimary }]} numberOfLines={2}>
              {displayTitle}
            </Text>
            <PriorityBadge level={ticket.priority || 'medium'} />
          </View>

          <View style={styles.codeRow}>
            <Text style={[styles.code, { color: themeColors.primary }]}>{ticket.code || ticket.id}</Text>
            <Text style={[styles.filedDate, { color: themeColors.textSecondary }]}>
              {ticket.filedDate ? `Filed ${ticket.filedDate}` : 'Filed recently'}
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: themeColors.border }]} />

          <View style={styles.detailsTable}>
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { color: themeColors.textSecondary }]}>Category</Text>
              <Text style={[styles.detailValue, { color: themeColors.textPrimary }]}>{ticket.category || 'General'}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { color: themeColors.textSecondary }]}>Location</Text>
              <Text style={[styles.detailValue, { color: themeColors.textPrimary }]}>
                {ticket.location || 'Location not specified'}
              </Text>
            </View>
            {ticket.equipmentName ? (
              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: themeColors.textSecondary }]}>Equipment</Text>
                <Text style={[styles.detailValue, { color: themeColors.textPrimary }]}>{ticket.equipmentName}</Text>
              </View>
            ) : null}
            {ticket.equipmentId ? (
              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: themeColors.textSecondary }]}>Asset ID</Text>
                <Text style={[styles.detailValue, { color: themeColors.textPrimary }]}>{ticket.equipmentId}</Text>
              </View>
            ) : null}
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { color: themeColors.textSecondary }]}>Reporter</Text>
              <Text style={[styles.detailValue, { color: themeColors.textPrimary }]}>
                {ticket.reporter || 'Employee'}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={[styles.detailLabel, { color: themeColors.textSecondary }]}>Technician</Text>
              <Text style={[styles.detailValue, { color: themeColors.textPrimary }]}>
                {ticket.assignedTechnician || 'Unassigned'}
              </Text>
            </View>
            {ticket.description ? (
              <View style={styles.descBlock}>
                <Text style={[styles.detailLabel, { color: themeColors.textSecondary, marginBottom: 4 }]}>Description</Text>
                <Text style={[styles.descText, { color: themeColors.textPrimary }]}>{ticket.description}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Photos Section */}
        <View style={styles.photosSection}>
          <Text style={[styles.sectionHeaderTitle, { color: themeColors.textPrimary }]}>
            ATTACHED PHOTOS ({photos.length})
          </Text>
          {photos.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.photosRow}>
                {photos.map((uri, idx) => (
                  <Image
                    key={idx}
                    source={{ uri }}
                    style={styles.photoThumb}
                    resizeMode="cover"
                  />
                ))}
              </View>
            </ScrollView>
          ) : (
            <View style={styles.noPhotos}>
              <Ionicons
                name="image-outline"
                size={20}
                color={colors.placeholder}
              />
              <Text style={[styles.noPhotosText, { color: themeColors.textSecondary }]}>No photos attached</Text>
            </View>
          )}
        </View>

        {/* Completion Photos Section (if any) */}
        {completionPhotos.length > 0 && (
          <View style={styles.photosSection}>
            <Text style={[styles.sectionHeaderTitle, { color: themeColors.textPrimary }]}>
              COMPLETION PHOTOS ({completionPhotos.length})
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.photosRow}>
                {completionPhotos.map((uri, idx) => (
                  <Image
                    key={idx}
                    source={{ uri }}
                    style={styles.photoThumb}
                    resizeMode="cover"
                  />
                ))}
              </View>
            </ScrollView>
          </View>
        )}

        {/* Work Progress Section */}
        <View style={[styles.progressCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
          <Text style={[styles.progressTitle, { color: themeColors.textPrimary }]}>Work Progress</Text>
          <Timeline steps={timeline} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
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
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    color: colors.textPrimary,
  },
  headerRightSpacer: {
    width: 32,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyTitle: {
    fontSize: typography.size.md,
    fontWeight: typography.weight.bold,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: typography.size.xs,
    textAlign: 'center',
    marginBottom: 20,
  },
  goBackBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  goBackText: {
    color: colors.white,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
  },
  card: {
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: typography.size.md,
    fontWeight: typography.weight.bold,
    lineHeight: 22,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 6,
  },
  code: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
  },
  filedDate: {
    fontSize: typography.size.xs,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 14,
  },
  detailsTable: {
    gap: 10,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detailLabel: {
    fontSize: typography.size.sm,
  },
  detailValue: {
    fontSize: typography.size.sm,
    fontWeight: typography.weight.semibold,
  },
  descBlock: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  descText: {
    fontSize: typography.size.xs,
    lineHeight: 18,
  },
  photosSection: {
    marginHorizontal: 16,
    marginTop: 18,
  },
  sectionHeaderTitle: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
    marginBottom: 10,
    letterSpacing: 0.5,
  },
  photosRow: {
    flexDirection: 'row',
    gap: 10,
  },
  photoThumb: {
    width: 80,
    height: 80,
    borderRadius: 8,
    backgroundColor: colors.border,
  },
  noPhotos: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
  },
  noPhotosText: {
    fontSize: typography.size.xs,
  },
  progressCard: {
    backgroundColor: colors.surface,
    marginHorizontal: 16,
    marginTop: 18,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  progressTitle: {
    fontSize: typography.size.md,
    fontWeight: typography.weight.bold,
    marginBottom: 14,
  },
});
