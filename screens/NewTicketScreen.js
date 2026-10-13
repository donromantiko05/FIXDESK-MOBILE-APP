import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  KeyboardAvoidingView, Platform, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import colors from '../constants/colors';
import useTheme from '../contexts/ThemeContext';
import typography from '../constants/typography';
import Button from '../components/Button';
import PhotoAttachment from '../components/PhotoAttachment';
import { createTicket, autoAssignTicket, findBestTechnician } from '../firebase/tickets';
import { getTechnicians } from '../firebase/technicians';
import { uploadImageToFirebase } from '../firebase/storage';
import { createNotification, notifyAdmins, notifyTechnician, notifyEmployee } from '../firebase/messaging';
import { scoreTicketPriority } from '../constants/priorityRules';
import { auth } from '../firebase/config';

const CATEGORIES = ['Electrical', 'Plumbing', 'HVAC', 'IT Equipment', 'Furniture', 'Other'];
const STEPS = [{ id: 1, label: 'Category' }, { id: 2, label: 'Location' }, { id: 3, label: 'Details' }, { id: 4, label: 'Review' }];

export default function NewTicketScreen({ navigation, route }) {
  const { colors: themeColors } = useTheme();
  const equipment = route?.params?.equipment;
  const [selectedCategory, setSelectedCategory] = useState('Electrical');
  const [location, setLocation] = useState(equipment?.location || '');
  const [description, setDescription] = useState('');
  const [reporterUrgent, setReporterUrgent] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (equipment) setLocation(equipment.location || '');
  }, [equipment?.assetId, equipment?.id]);

  const handleSubmit = async () => {
    if (loading) return;
    if (!selectedCategory || !location.trim() || !description.trim()) {
      setError('Select a category and enter a location and description.');
      return;
    }

    setError('');
    setLoading(true);
    const priorityResult = scoreTicketPriority({
      category: selectedCategory,
      description,
      incidentCount: equipment?.history?.length || 0,
      reporterUrgent,
    });
    const userId = auth.currentUser?.uid || null;
    if (!userId) {
      setError('You must be signed in to submit a ticket.');
      setLoading(false);
      return;
    }

    try {
      const photoResults = await Promise.allSettled(photos.map((uri) => uploadImageToFirebase(uri)));
      const photoUrls = photoResults
        .filter((result) => result.status === 'fulfilled' && result.value)
        .map((result) => result.value);
      const photoUploadFailed = photoResults.some((result) => result.status === 'rejected');
      const ticket = await createTicket({
        title: description.length > 35 ? description.slice(0, 32).trim() + '...' : description,
        fullTitle: description.slice(0, 48).trim() + ' - ' + location.trim(),
        category: selectedCategory,
        location: location.trim(),
        description: description.trim(),
        priority: priorityResult.priority,
        priorityScore: priorityResult.score,
        slaTarget: priorityResult.slaTarget,
        priorityFactors: priorityResult.factors,
        status: 'unassigned',
        reporter: auth.currentUser?.displayName || auth.currentUser?.email || 'Employee',
        reporterId: userId,
        equipmentId: equipment?.assetId || equipment?.id || null,
        equipmentName: equipment?.name || null,
        photos: photoUrls,
      });

      let finalTicket = ticket;

      // 1. Notify all Administrators about the newly filed ticket (with Facebook-style badge alert)
      notifyAdmins({
        title: 'New Maintenance Ticket',
        description: `${ticket.code}: ${ticket.title} at ${ticket.location} (${priorityResult.priority.toUpperCase()})`,
        ticketId: ticket.id,
        ticketCode: ticket.code,
        icon: 'alert-circle-outline',
        eventKey: 'new_ticket',
      }).catch((adminErr) => {
        if (__DEV__) console.warn('Admin notification dispatch failed:', adminErr?.message);
      });

      // 2. Notify the employee about the successful ticket submission and priority evaluation
      if (userId) {
        createNotification({
          userId,
          title: 'Ticket submitted',
          description: `${ticket.code} priority evaluated as ${priorityResult.priority.toUpperCase()} (SLA: ${priorityResult.slaTarget || '24 hrs'}).`,
          ticketCode: ticket.code,
          ticketId: ticket.id,
          icon: 'document-text-outline',
          notificationId: `notif_${userId}_submitted_${ticket.id}`,
        }).catch((err) => {
          if (__DEV__) console.warn('Ticket notification failed:', err?.message);
        });
      }

      // 3. Intelligent technician matching and auto-assignment
      try {
        const technicians = await getTechnicians();
        const bestTechnician = findBestTechnician(ticket, technicians, []);
        if (bestTechnician) {
          const techName = bestTechnician.fullName || bestTechnician.email || 'Technician';
          const assigned = await autoAssignTicket(ticket.id, bestTechnician.id, techName);
          if (assigned) {
            finalTicket = assigned;
            // Notify assigned technician
            notifyTechnician({
              technicianId: bestTechnician.id,
              title: 'New ticket assigned',
              description: `${ticket.code} matches your specialty (${bestTechnician.specialty || ticket.category}).`,
              ticketCode: ticket.code,
              ticketId: ticket.id,
              icon: 'construct-outline',
              eventKey: 'auto_assigned',
            }).catch(() => {});

            // Notify employee of assignment
            if (userId) {
              notifyEmployee({
                employeeId: userId,
                title: 'Technician assigned',
                description: `${techName} was automatically assigned to ${ticket.code}.`,
                ticketCode: ticket.code,
                ticketId: ticket.id,
                icon: 'person-outline',
                eventKey: 'auto_assigned_employee',
              }).catch(() => {});
            }
          }
        }
      } catch (autoAssignErr) {
        if (__DEV__) console.warn('Auto-assignment skipped:', autoAssignErr?.message);
      }

      navigation.navigate('TicketSubmitted', { ticket: finalTicket, photoUploadFailed });
    } catch (err) {
      setError('Ticket could not be fully saved. Check Firebase access and try again.');
      if (__DEV__) console.warn('Ticket submission failed:', err?.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: themeColors.background }]} edges={['top']}>
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={24} color={themeColors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>New Ticket</Text><View style={styles.headerRightSpacer} />
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.stepper}>
            {STEPS.map((step) => {
              const active = step.id === 1;
              return <View key={step.id} style={styles.stepItem}><View style={[styles.stepCircle, active ? styles.stepCircleActive : styles.stepCircleInactive]}><Text style={[styles.stepNum, active ? styles.stepNumActive : styles.stepNumInactive]}>{step.id}</Text></View><Text style={[styles.stepLabel, active ? styles.stepLabelActive : styles.stepLabelInactive]}>{step.label}</Text></View>;
            })}
          </View>
          {equipment ? <Text style={[styles.label, { color: themeColors.primary }]}>Reporting a problem for {equipment.name} ({equipment.assetId || equipment.id})</Text> : null}
          <Text style={[styles.label, { color: themeColors.textSecondary }]}>Select Category</Text>
          <View style={styles.categoryGrid}>
            {CATEGORIES.map((category) => {
              const selected = selectedCategory === category;
              return <TouchableOpacity key={category} style={[styles.categoryBtn, { backgroundColor: themeColors.surface, borderColor: themeColors.border }, selected && styles.categoryBtnSelected]} onPress={() => setSelectedCategory(category)}><Text style={[styles.categoryBtnText, { color: themeColors.textPrimary }, selected && styles.categoryBtnTextSelected]}>{category}</Text></TouchableOpacity>;
            })}
          </View>
          <Text style={[styles.label, { color: themeColors.textSecondary }]}>Location / Area</Text>
          <TextInput style={[styles.input, { backgroundColor: themeColors.surface, borderColor: themeColors.border, color: themeColors.textPrimary }]} value={location} onChangeText={setLocation} placeholder="e.g. Fl. 3, East Wing" placeholderTextColor={themeColors.placeholder} />
          <Text style={[styles.label, { color: themeColors.textSecondary }]}>Problem Description</Text>
          <TextInput style={[styles.textArea, { backgroundColor: themeColors.surface, borderColor: themeColors.border, color: themeColors.textPrimary }]} value={description} onChangeText={setDescription} placeholder="Describe the issue in detail..." placeholderTextColor={themeColors.placeholder} multiline numberOfLines={4} textAlignVertical="top" />
          <TouchableOpacity
            style={[styles.urgentToggle, { borderColor: reporterUrgent ? themeColors.danger : themeColors.border, backgroundColor: themeColors.surface }]}
            onPress={() => setReporterUrgent((value) => !value)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: reporterUrgent }}
          >
            <Ionicons name={reporterUrgent ? 'checkbox' : 'square-outline'} size={20} color={reporterUrgent ? themeColors.danger : themeColors.textSecondary} />
            <Text style={[styles.urgentText, { color: themeColors.textPrimary }]}>This issue is urgent</Text>
          </TouchableOpacity>
          <PhotoAttachment photos={photos} onChange={setPhotos} />
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <Button title={loading ? 'Submitting...' : 'Submit Ticket'} onPress={handleSubmit} style={styles.submitBtn} disabled={loading} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: typography.size.lg, fontWeight: typography.weight.bold, color: colors.textPrimary },
  headerRightSpacer: { width: 32 },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
  stepper: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, paddingHorizontal: 4 },
  stepItem: { flexDirection: 'row', alignItems: 'center' },
  stepCircle: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 6 },
  stepCircleActive: { backgroundColor: colors.primary },
  stepCircleInactive: { backgroundColor: colors.border },
  stepNum: { fontSize: 11, fontWeight: typography.weight.bold },
  stepNumActive: { color: colors.white },
  stepNumInactive: { color: colors.textSecondary },
  stepLabel: { fontSize: typography.size.xs },
  stepLabelActive: { fontWeight: typography.weight.bold, color: colors.primary },
  stepLabelInactive: { color: colors.textSecondary },
  label: { fontSize: typography.size.sm, fontWeight: typography.weight.semibold, color: colors.textSecondary, marginBottom: 8, marginTop: 14 },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  categoryBtn: { width: '48.5%', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 8, height: 46, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  categoryBtnSelected: { borderColor: colors.primary, borderWidth: 1.5 },
  categoryBtnText: { fontSize: typography.size.sm, color: colors.textPrimary, fontWeight: typography.weight.medium },
  categoryBtnTextSelected: { color: colors.primary, fontWeight: typography.weight.bold },
  input: { height: 48, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 14, fontSize: typography.size.sm, color: colors.textPrimary },
  textArea: { minHeight: 96, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, fontSize: typography.size.sm, color: colors.textPrimary },
  urgentToggle: { minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  urgentText: { fontSize: typography.size.sm, fontWeight: typography.weight.medium },
  errorText: { color: colors.danger, fontSize: typography.size.xs, marginTop: 8 },
  submitBtn: { marginTop: 20 },
});
