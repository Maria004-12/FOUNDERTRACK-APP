import React, { useState, useEffect, useCallback } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TouchableOpacity, 
  RefreshControl,
  ActivityIndicator,
  Alert,
  Switch,
  Modal,
  TextInput,
  Platform
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import ReminderService, { Reminder } from '../services/ReminderService';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export default function RemindersScreen() {
  const router = useRouter();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  
  // New reminder form
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [priority, setPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [recurring, setRecurring] = useState<'none' | 'daily' | 'weekly'>('none');

  useEffect(() => {
    fetchReminders();
    requestNotificationPermission();
  }, []);

  const requestNotificationPermission = async () => {
    await ReminderService.requestPermissions();
  };

  const fetchReminders = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const response = await fetch(`${BACKEND_URL}/api/reminders`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      
      if (response.ok) {
        const data = await response.json();
        setReminders(data.reminders || []);
      }
    } catch (error) {
      console.error('Fetch reminders error:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchReminders();
  }, []);

  const formatTime = (time: string): string => {
    if (!time) return '';
    const [hours, minutes] = time.split(':').map(Number);
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const displayHour = hours % 12 || 12;
    return `${displayHour}:${minutes.toString().padStart(2, '0')} ${ampm}`;
  };

  const formatDate = (dateStr: string): string => {
    const date = new Date(dateStr);
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    if (dateStr === today.toISOString().split('T')[0]) return 'Today';
    if (dateStr === tomorrow.toISOString().split('T')[0]) return 'Tomorrow';
    
    return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high': return '#ef4444';
      case 'medium': return '#f59e0b';
      case 'low': return '#10b981';
      default: return '#6b7280';
    }
  };

  const getRecurringLabel = (recurring: string) => {
    switch (recurring) {
      case 'daily': return '🔄 Daily';
      case 'weekly': return '🔄 Weekly';
      case 'monthly': return '🔄 Monthly';
      default: return '';
    }
  };

  const addReminder = async () => {
    if (!title.trim() || !date || !time) {
      Alert.alert('Missing Info', 'Please fill in title, date, and time.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await ReminderService.createReminderFromVoice({
        title: title.trim(),
        date,
        time,
        priority,
        recurring,
      });

      if (result.success) {
        Alert.alert('✅ Reminder Set', `Alarm scheduled for ${formatTime(time)} on ${formatDate(date)}`);
        setModalVisible(false);
        resetForm();
        fetchReminders();
      } else {
        Alert.alert('Warning', result.error || 'Reminder saved but alarm may not work on this device.');
        setModalVisible(false);
        resetForm();
        fetchReminders();
      }
    } catch (error) {
      console.error('Add reminder error:', error);
      Alert.alert('Error', 'Failed to create reminder');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setTitle('');
    setDate('');
    setTime('');
    setPriority('medium');
    setRecurring('none');
  };

  const completeReminder = async (reminder: Reminder) => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      await fetch(`${BACKEND_URL}/api/reminders/${reminder.id}?status=completed`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      
      if (reminder.notificationId) {
        await ReminderService.cancelReminder(reminder.notificationId);
      }
      
      fetchReminders();
    } catch (error) {
      console.error('Complete reminder error:', error);
    }
  };

  const deleteReminder = async (reminder: Reminder) => {
    Alert.alert(
      'Delete Reminder',
      `Are you sure you want to delete "${reminder.title}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: async () => {
            try {
              const token = await AsyncStorage.getItem('session_token');
              await fetch(`${BACKEND_URL}/api/reminders/${reminder.id}?status=cancelled`, {
                method: 'PUT',
                headers: { 'Authorization': `Bearer ${token}` }
              });
              
              if (reminder.notificationId) {
                await ReminderService.cancelReminder(reminder.notificationId);
              }
              
              fetchReminders();
            } catch (error) {
              console.error('Delete reminder error:', error);
            }
          }
        }
      ]
    );
  };

  const snoozeReminder = async (reminder: Reminder) => {
    if (reminder.id) {
      await ReminderService.snoozeReminder(reminder.id, 5);
      Alert.alert('⏰ Snoozed', 'Reminder will ring again in 5 minutes.');
    }
  };

  const activeReminders = reminders.filter(r => r.status === 'active');
  const completedReminders = reminders.filter(r => r.status === 'completed');

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color="#6366f1" style={{ marginTop: 50 }} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Reminders & Alarms</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Info Banner */}
      <View style={styles.infoBanner}>
        <Ionicons name="notifications" size={20} color="#6366f1" />
        <Text style={styles.infoBannerText}>
          Reminders will ring with an alarm sound even when app is closed
        </Text>
      </View>

      <ScrollView 
        style={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Active Reminders */}
        <Text style={styles.sectionTitle}>⏰ Active Reminders ({activeReminders.length})</Text>
        
        {activeReminders.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="alarm-outline" size={48} color="#d1d5db" />
            <Text style={styles.emptyText}>No active reminders</Text>
            <Text style={styles.emptySubtext}>Use voice or tap + to create one</Text>
          </View>
        ) : (
          activeReminders.map((reminder, index) => (
            <View key={reminder.id || index} style={styles.reminderCard}>
              <View style={styles.reminderHeader}>
                <View style={[styles.priorityIndicator, { backgroundColor: getPriorityColor(reminder.priority) }]} />
                <View style={styles.reminderInfo}>
                  <Text style={styles.reminderTitle}>{reminder.title}</Text>
                  <View style={styles.reminderMeta}>
                    <Ionicons name="calendar-outline" size={14} color="#6b7280" />
                    <Text style={styles.reminderDate}>{formatDate(reminder.date)}</Text>
                    {reminder.time && (
                      <>
                        <Ionicons name="time-outline" size={14} color="#6b7280" style={{ marginLeft: 12 }} />
                        <Text style={styles.reminderTime}>{formatTime(reminder.time)}</Text>
                      </>
                    )}
                  </View>
                  {reminder.recurring && reminder.recurring !== 'none' && (
                    <Text style={styles.recurringBadge}>{getRecurringLabel(reminder.recurring)}</Text>
                  )}
                </View>
              </View>
              
              <View style={styles.reminderActions}>
                <TouchableOpacity 
                  style={[styles.actionBtn, styles.snoozeBtn]}
                  onPress={() => snoozeReminder(reminder)}
                >
                  <Ionicons name="time" size={18} color="#f59e0b" />
                  <Text style={[styles.actionBtnText, { color: '#f59e0b' }]}>Snooze</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.actionBtn, styles.completeBtn]}
                  onPress={() => completeReminder(reminder)}
                >
                  <Ionicons name="checkmark-circle" size={18} color="#10b981" />
                  <Text style={[styles.actionBtnText, { color: '#10b981' }]}>Done</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.actionBtn, styles.deleteBtn]}
                  onPress={() => deleteReminder(reminder)}
                >
                  <Ionicons name="trash" size={18} color="#ef4444" />
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}

        {/* Completed Section */}
        {completedReminders.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { marginTop: 24 }]}>✓ Completed ({completedReminders.length})</Text>
            {completedReminders.slice(0, 5).map((reminder, index) => (
              <View key={reminder.id || index} style={[styles.reminderCard, styles.completedCard]}>
                <View style={styles.reminderHeader}>
                  <Ionicons name="checkmark-circle" size={24} color="#10b981" />
                  <View style={styles.reminderInfo}>
                    <Text style={[styles.reminderTitle, styles.completedTitle]}>{reminder.title}</Text>
                    <Text style={styles.completedDate}>{formatDate(reminder.date)}</Text>
                  </View>
                </View>
              </View>
            ))}
          </>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* FAB */}
      <TouchableOpacity style={styles.fab} onPress={() => setModalVisible(true)}>
        <Ionicons name="add" size={28} color="#fff" />
      </TouchableOpacity>

      {/* Add Reminder Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Reminder</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color="#6b7280" />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>What to remind?</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Follow up with client"
              value={title}
              onChangeText={setTitle}
            />

            <View style={styles.row}>
              <View style={styles.halfInput}>
                <Text style={styles.inputLabel}>Date</Text>
                <TextInput
                  style={styles.input}
                  placeholder="YYYY-MM-DD"
                  value={date}
                  onChangeText={setDate}
                />
              </View>
              <View style={styles.halfInput}>
                <Text style={styles.inputLabel}>Time</Text>
                <TextInput
                  style={styles.input}
                  placeholder="HH:MM (e.g., 09:00)"
                  value={time}
                  onChangeText={setTime}
                />
              </View>
            </View>

            <Text style={styles.inputLabel}>Priority</Text>
            <View style={styles.priorityRow}>
              {(['low', 'medium', 'high'] as const).map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[styles.priorityBtn, priority === p && styles.priorityBtnActive, { borderColor: getPriorityColor(p) }]}
                  onPress={() => setPriority(p)}
                >
                  <Text style={[styles.priorityBtnText, priority === p && { color: getPriorityColor(p) }]}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.inputLabel}>Repeat</Text>
            <View style={styles.priorityRow}>
              {(['none', 'daily', 'weekly'] as const).map((r) => (
                <TouchableOpacity
                  key={r}
                  style={[styles.priorityBtn, recurring === r && styles.priorityBtnActive]}
                  onPress={() => setRecurring(r)}
                >
                  <Text style={[styles.priorityBtnText, recurring === r && { color: '#6366f1' }]}>
                    {r === 'none' ? 'Once' : r.charAt(0).toUpperCase() + r.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity 
              style={[styles.submitBtn, submitting && styles.submitBtnDisabled]} 
              onPress={addReminder}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="alarm" size={20} color="#fff" />
                  <Text style={styles.submitBtnText}>Set Reminder with Alarm</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f9fafb',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  backBtn: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#eef2ff',
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 10,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 13,
    color: '#4338ca',
  },
  list: {
    flex: 1,
    padding: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 12,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#9ca3af',
    marginTop: 12,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#d1d5db',
    marginTop: 4,
  },
  reminderCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  completedCard: {
    opacity: 0.7,
  },
  reminderHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  priorityIndicator: {
    width: 4,
    height: '100%',
    minHeight: 40,
    borderRadius: 2,
  },
  reminderInfo: {
    flex: 1,
  },
  reminderTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 4,
  },
  completedTitle: {
    textDecorationLine: 'line-through',
    color: '#9ca3af',
  },
  reminderMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  reminderDate: {
    fontSize: 13,
    color: '#6b7280',
  },
  reminderTime: {
    fontSize: 13,
    color: '#6b7280',
    fontWeight: '600',
  },
  completedDate: {
    fontSize: 13,
    color: '#9ca3af',
  },
  recurringBadge: {
    fontSize: 12,
    color: '#6366f1',
    marginTop: 6,
  },
  reminderActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#f9fafb',
  },
  snoozeBtn: {},
  completeBtn: {},
  deleteBtn: {
    paddingHorizontal: 10,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#6366f1',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111827',
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
    marginTop: 16,
  },
  input: {
    backgroundColor: '#f3f4f6',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: '#111827',
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  halfInput: {
    flex: 1,
  },
  priorityRow: {
    flexDirection: 'row',
    gap: 8,
  },
  priorityBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#e5e7eb',
    alignItems: 'center',
  },
  priorityBtnActive: {
    backgroundColor: '#f3f4f6',
    borderColor: '#6366f1',
  },
  priorityBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#6366f1',
    paddingVertical: 16,
    borderRadius: 12,
    marginTop: 24,
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
});
