import { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import PhotoAttachment from '../components/PhotoAttachment';
import { uploadImageToFirebase } from '../firebase/storage';
import { createNotification } from '../firebase/messaging';
import { updateTicket } from '../firebase/tickets';
import colors from '../constants/colors';
import typography from '../constants/typography';
import useTheme from '../contexts/ThemeContext';
import useAuth from '../hooks/useAuth';
import useTickets from '../hooks/useTickets';

const STATUS_OPTIONS = [
  'In Progress',
  'Parts Ordered',
  'On Hold',
  'Completed',
];

export default function TechStatusScreen({ navigation, route }) {
  const { colors: themeColors } = useTheme();
  const { user, profile } = useAuth();
  const { tickets } = useTickets();
  const techId = user?.uid;
  const techName = profile?.fullName || user?.displayName || '';

  const activeJob = useMemo(() => {
    if (route?.params?.ticketId || route?.params?.ticketCode) {
      return (
        tickets.find(
          (t) => t.id === route.params.ticketId || t.code === route.params.ticketCode
        ) || null
      );
    }
    return (
      tickets.find(
        (ticket) =>
          (ticket.assignedTo === techId ||
            (techName && ticket.assignedTechnician === techName)) &&
          ['accepted', 'in_progress', 'parts_ordered', 'on_hold'].includes(
            ticket.status
          )
      ) || null
    );
  }, [tickets, techId, techName, route?.params]);

  const ticketId = route?.params?.ticketId || activeJob?.id;
  const ticketCode = route?.params?.ticketCode || activeJob?.code;
  const ticketTitle = route?.params?.ticketTitle || activeJob?.title || '';
  const defaultStatus = route?.params?.defaultStatus || 'In Progress';

  const [selectedStatus, setSelectedStatus] = useState(defaultStatus);
  const [workLog, setWorkLog] = useState('');
  const [photos, setPhotos] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (submitting) return;
    if (!ticketId && !ticketCode) {
      setError('No active ticket selected. Pick a ticket from your queue.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      // Resilient photo upload
      const photoResults = await Promise.allSettled(
        photos.map((uri) => uploadImageToFirebase(uri, 'work-photos'))
      );
      const uploadedPhotos = photoResults
        .filter((r) => r.status === 'fulfilled' && r.value)
        .map((r) => r.value);

      const statusValue = {
        'In Progress': 'in_progress',
        'Parts Ordered': 'parts_ordered',
        'On Hold': 'on_hold',
        Completed: 'completed',
      }[selectedStatus];

      const ticketTarget = ticketId || ticketCode;
      const ticket = await updateTicket(ticketTarget, {
        status: statusValue,
        workLog: workLog.trim(),
        completionPhotos: uploadedPhotos,
        ...(statusValue === 'completed' ? { completedAt: new Date() } : {}),
        timelineEntry: {
          title: selectedStatus,
          subtitle: workLog.trim() || 'Status updated by technician',
          time: new Date().toLocaleString(),
          done: true,
        },
      });

      if (ticket?.reporterId) {
        const reporterId = ticket.reporterId;
        createNotification({
          userId: reporterId,
          title: selectedStatus === 'completed' ? 'Repair completed' : 'Ticket update',
          description: `${ticketCode || 'Ticket'}: ${selectedStatus}${workLog.trim() ? ' - ' + workLog.trim() : ''}`,
          ticketCode: ticketCode || ticket.code,
          ticketId: ticket.id,
        }).catch((notificationError) => {
          if (__DEV__) console.warn('Ticket updated, but notification failed:', notificationError?.message);
        });
      }

      Alert.alert(
        'Status Updated',
        `Ticket ${ticketCode || 'job'} status was saved as "${selectedStatus}".`,
        [
          {
            text: 'OK',
            onPress: () => {
              if (navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.navigate('Main', { screen: 'Queue' });
              }
            },
          },
        ]
      );
    } catch (submitError) {
      setError('Could not save the ticket update. Check Firebase access and try again.');
      if (__DEV__) console.warn('Ticket status update failed:', submitError?.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('Main', { screen: 'Queue' });
    }
  };

  return (
    <View style={styles.backdrop}>
      <KeyboardAvoidingView
        style={styles.keyboardWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <SafeAreaView style={[styles.safeSheet, { backgroundColor: themeColors.surface }]} edges={['bottom']}>
          {/* Top handle pill */}
          <View style={styles.handleBar} />

          <ScrollView
            contentContainerStyle={styles.sheetContent}
            keyboardShouldPersistTaps="handled"
          >
            {/* If no ticket is assigned or selected */}
            {!ticketId && !ticketCode ? (
              <View style={styles.emptyContainer}>
                <Ionicons name="clipboard-outline" size={48} color={themeColors.textSecondary} style={{ marginBottom: 12 }} />
                <Text style={[styles.sheetTitle, { color: themeColors.textPrimary }]}>No Active Job Selected</Text>
                <Text style={[styles.emptyHint, { color: themeColors.textSecondary }]}>
                  To update progress or complete repairs, accept a ticket from your Queue first.
                </Text>
                <TouchableOpacity
                  style={styles.submitBtn}
                  onPress={() => navigation.navigate('Main', { screen: 'Queue' })}
                >
                  <Text style={styles.submitBtnText}>Go to Queue</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.cancelBtn} onPress={handleCancel}>
                  <Text style={styles.cancelBtnText}>Dismiss</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {/* Header */}
                <View style={styles.sheetHeader}>
                  <Text style={[styles.sheetTitle, { color: themeColors.textPrimary }]}>Update Status</Text>
                  <Text style={[styles.ticketCode, { color: themeColors.primary }]}>{ticketCode}</Text>
                </View>
                {ticketTitle ? (
                  <Text style={[styles.ticketTitle, { color: themeColors.textSecondary }]} numberOfLines={1}>
                    {ticketTitle}
                  </Text>
                ) : null}

                {/* Radio options container */}
                <View style={styles.radioContainer}>
                  {STATUS_OPTIONS.map((status, index) => {
                    const isSelected = selectedStatus === status;
                    const isLast = index === STATUS_OPTIONS.length - 1;
                    return (
                      <TouchableOpacity
                        key={status}
                        style={[
                          styles.radioRow,
                          !isLast && styles.radioDivider,
                          { borderBottomColor: themeColors.border },
                        ]}
                        onPress={() => setSelectedStatus(status)}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.radioLabel,
                            { color: isSelected ? themeColors.primary : themeColors.textPrimary },
                            isSelected && styles.radioLabelSelected,
                          ]}
                        >
                          {status}
                        </Text>
                        <View
                          style={[
                            styles.radioCircle,
                            { borderColor: isSelected ? themeColors.primary : themeColors.border },
                            isSelected && { backgroundColor: themeColors.primary },
                          ]}
                        >
                          {isSelected && <View style={styles.radioInnerDot} />}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Work Log / Resolution Notes */}
                <Text style={[styles.fieldLabel, { color: themeColors.textSecondary }]}>Work Log / Resolution Notes</Text>
                <TextInput
                  style={[styles.textArea, { backgroundColor: themeColors.background, borderColor: themeColors.border, color: themeColors.textPrimary }]}
                  placeholder="Describe what was repaired or inspected..."
                  placeholderTextColor={themeColors.placeholder}
                  value={workLog}
                  onChangeText={setWorkLog}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                />

                {/* Attach completion photo */}
                <PhotoAttachment photos={photos} onChange={setPhotos} />

                {error ? <Text style={styles.error}>{error}</Text> : null}

                {/* Buttons */}
                <TouchableOpacity
                  style={styles.submitBtn}
                  onPress={handleSubmit}
                  activeOpacity={0.85}
                  disabled={submitting}
                >
                  <Text style={styles.submitBtnText}>
                    {submitting ? 'Submitting…' : 'Submit Update'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={handleCancel}
                  activeOpacity={0.7}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 34, 51, 0.45)',
    justifyContent: 'flex-end',
  },
  keyboardWrap: {
    width: '100%',
  },
  safeSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '92%',
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  sheetContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 28,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  sheetTitle: {
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    color: colors.textPrimary,
  },
  ticketCode: {
    fontSize: typography.size.sm,
    fontWeight: typography.weight.bold,
  },
  ticketTitle: {
    fontSize: typography.size.xs,
    marginBottom: 12,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  emptyHint: {
    fontSize: typography.size.sm,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 20,
    lineHeight: 20,
  },
  radioContainer: {
    backgroundColor: colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    marginTop: 10,
    marginBottom: 16,
  },
  radioRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  radioDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  radioLabel: {
    fontSize: typography.size.sm,
    color: colors.textPrimary,
  },
  radioLabelSelected: {
    fontWeight: typography.weight.bold,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInnerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.white,
  },
  fieldLabel: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    color: colors.textSecondary,
    marginBottom: 6,
  },
  textArea: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: typography.size.sm,
    minHeight: 80,
    color: colors.textPrimary,
  },
  error: {
    color: colors.danger,
    fontSize: typography.size.xs,
    marginTop: 10,
    textAlign: 'center',
  },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  submitBtnText: {
    color: colors.white,
    fontSize: typography.size.sm,
    fontWeight: typography.weight.bold,
  },
  cancelBtn: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  cancelBtnText: {
    color: colors.textSecondary,
    fontSize: typography.size.sm,
  },
});
