import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator, Alert, Modal, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import VoiceInput, { ParsedVoiceData } from '../components/VoiceInput';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface DashboardData {
  today_revenue: number;
  today_expenses: number;
  pending_payments: number;
  leads_count: number;
  overdue_tasks: number;
  cash_runway_days: number;
  status: string;
}

interface WeeklyPerformance {
  this_week: {
    revenue: number;
    expenses: number;
    profit: number;
    new_clients: number;
  };
  last_week: {
    revenue: number;
    expenses: number;
    profit: number;
  };
  changes: {
    revenue_change: number;
    expense_change: number;
    profit_change: number;
  };
}

export default function DashboardScreen() {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [weeklyPerformance, setWeeklyPerformance] = useState<WeeklyPerformance | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userName, setUserName] = useState('User');
  const [voiceModalVisible, setVoiceModalVisible] = useState(false);
  const [parsedData, setParsedData] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadUserName();
    fetchDashboard();
  }, []);

  const loadUserName = async () => {
    try {
      const userData = await AsyncStorage.getItem('user_data');
      if (userData) {
        const user = JSON.parse(userData);
        setUserName(user.name || 'User');
      }
    } catch (error) {
      console.error('Load user error:', error);
    }
  };

  const fetchDashboard = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        router.replace('/');
        return;
      }

      // Fetch dashboard data
      const dashboardResponse = await fetch(`${BACKEND_URL}/api/dashboard`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (dashboardResponse.status === 401) {
        await AsyncStorage.removeItem('session_token');
        router.replace('/');
        return;
      }

      if (dashboardResponse.ok) {
        const data = await dashboardResponse.json();
        setDashboard(data);
      }

      // Fetch weekly performance
      const performanceResponse = await fetch(`${BACKEND_URL}/api/weekly-performance`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (performanceResponse.ok) {
        const performanceData = await performanceResponse.json();
        setWeeklyPerformance(performanceData);
      }
    } catch (error) {
      console.error('Dashboard fetch error:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchDashboard();
  };

  const handleLogout = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (token) {
        await fetch(`${BACKEND_URL}/api/auth/logout`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
      }
      await AsyncStorage.removeItem('session_token');
      await AsyncStorage.removeItem('user_data');
      router.replace('/');
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  const handleVoiceParsed = (data: ParsedVoiceData) => {
    setParsedData(data);
    setVoiceModalVisible(true);
  };

  const handleSaveVoiceData = async () => {
    if (!parsedData) return;

    try {
      setSaving(true);
      const token = await AsyncStorage.getItem('session_token');

      // Handle different intents
      if (parsedData.intent === 'add_income' || parsedData.type === 'income') {
        const params = new URLSearchParams({
          amount: (parsedData.amount || 0).toString(),
          category: parsedData.category || 'Other',
          note: parsedData.description || '',
        });

        await fetch(`${BACKEND_URL}/api/income?${params.toString()}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        
        Alert.alert('✅ Income Added', `$${parsedData.amount} has been logged successfully!`);
        
      } else if (parsedData.intent === 'add_expense' || parsedData.type === 'expense') {
        const params = new URLSearchParams({
          amount: (parsedData.amount || 0).toString(),
          category: parsedData.category || 'Other',
          note: parsedData.description || '',
        });

        await fetch(`${BACKEND_URL}/api/expenses?${params.toString()}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        
        Alert.alert('✅ Expense Added', `$${parsedData.amount} expense has been logged!`);
        
      } else if (parsedData.intent === 'add_task' || parsedData.type === 'task') {
        const params = new URLSearchParams({
          title: parsedData.description || 'New Task',
          priority: parsedData.priority || 'medium',
        });
        if (parsedData.date) {
          params.append('deadline', parsedData.date);
        }

        await fetch(`${BACKEND_URL}/api/tasks?${params.toString()}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        
        Alert.alert('✅ Task Created', `Task "${parsedData.description || 'New Task'}" has been created!`);
        
      } else if (parsedData.intent === 'add_client' && parsedData.client_name) {
        const params = new URLSearchParams({
          name: parsedData.client_name,
          payment_status: 'pending',
        });

        await fetch(`${BACKEND_URL}/api/clients?${params.toString()}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        
        Alert.alert('✅ Client Added', `${parsedData.client_name} has been added to your client list!`);
        
      } else if (parsedData.intent === 'schedule_meeting' || parsedData.type === 'meeting') {
        const response = await fetch(`${BACKEND_URL}/api/meetings`, {
          method: 'POST',
          headers: { 
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            title: parsedData.description || 'Meeting',
            date: parsedData.date || new Date().toISOString().split('T')[0],
            time: parsedData.time,
            participants: parsedData.client_name,
          })
        });

        if (response.ok) {
          const timeStr = parsedData.time ? ` at ${parsedData.time}` : '';
          Alert.alert('✅ Meeting Scheduled', `"${parsedData.description || 'Meeting'}"${timeStr} has been scheduled!`);
        } else {
          throw new Error('Failed to schedule meeting');
        }
        
      } else if (parsedData.intent === 'set_reminder' || parsedData.type === 'reminder') {
        const response = await fetch(`${BACKEND_URL}/api/reminders`, {
          method: 'POST',
          headers: { 
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            title: parsedData.description || 'Reminder',
            date: parsedData.date || new Date().toISOString().split('T')[0],
            time: parsedData.time,
            priority: parsedData.priority || 'medium',
            recurring: parsedData.recurring || false,
          })
        });

        if (response.ok) {
          const dateStr = parsedData.date ? ` for ${parsedData.date}` : '';
          Alert.alert('✅ Reminder Set', `"${parsedData.description || 'Reminder'}"${dateStr} has been created!`);
        } else {
          throw new Error('Failed to set reminder');
        }

      } else if (parsedData.intent === 'send_email' || parsedData.type === 'email') {
        // For MVP, we'll show a helpful message about email
        Alert.alert(
          '📧 Email Draft', 
          `Email to: ${parsedData.client_name || 'recipient'}\nSubject: ${parsedData.email_subject || parsedData.description || 'No subject'}\n\nEmail sending is not yet configured. Would you like to add this as a task instead?`,
          [
            { text: 'Cancel', style: 'cancel' },
            { 
              text: 'Create Task', 
              onPress: async () => {
                const params = new URLSearchParams({
                  title: `Email: ${parsedData.email_subject || parsedData.description || 'Follow up'}`,
                  priority: 'high',
                });
                await fetch(`${BACKEND_URL}/api/tasks?${params.toString()}`, {
                  method: 'POST',
                  headers: { 'Authorization': `Bearer ${token}` }
                });
                Alert.alert('✅ Task Created', 'Email task has been added to your list!');
              }
            }
          ]
        );
        setVoiceModalVisible(false);
        setParsedData(null);
        return; // Exit early to prevent double closing
        
      } else {
        Alert.alert('ℹ️ Command Received', `I understood: "${parsedData.description || parsedData.type}"\n\nThis action type is not yet fully implemented.`);
      }

      setVoiceModalVisible(false);
      setParsedData(null);
      fetchDashboard(); // Refresh dashboard
    } catch (error) {
      console.error('Save error:', error);
      Alert.alert('❌ Error', 'Failed to save data. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'green': return '#10b981';
      case 'yellow': return '#f59e0b';
      case 'red': return '#ef4444';
      default: return '#6b7280';
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#6366f1" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#6366f1']} />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Hello, {userName}</Text>
            <Text style={styles.subtitle}>Here's your business pulse</Text>
          </View>
          <TouchableOpacity onPress={handleLogout} style={styles.logoutButton}>
            <Ionicons name="log-out-outline" size={24} color="#6b7280" />
          </TouchableOpacity>
        </View>

        {/* Status Indicator */}
        {dashboard && (
          <View style={[styles.statusCard, { borderLeftColor: getStatusColor(dashboard.status) }]}>
            <View style={styles.statusHeader}>
              <View style={[styles.statusDot, { backgroundColor: getStatusColor(dashboard.status) }]} />
              <Text style={styles.statusText}>
                Business Health: {dashboard.status === 'green' ? 'Good' : dashboard.status === 'yellow' ? 'Attention Needed' : 'Critical'}
              </Text>
            </View>
          </View>
        )}

        {/* Weekly Performance - CORE FEATURE */}
        {weeklyPerformance && (
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>📊 This Week's Performance</Text>
              <TouchableOpacity onPress={() => router.push('/analytics')}>
                <Text style={styles.viewAllText}>View Trends →</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.performanceCard}>
              {weeklyPerformance.changes.revenue_change !== 0 && (
                <View style={styles.performanceItem}>
                  <View style={styles.performanceLeft}>
                    <Ionicons
                      name={weeklyPerformance.changes.revenue_change > 0 ? "trending-up" : "trending-down"}
                      size={24}
                      color={weeklyPerformance.changes.revenue_change > 0 ? "#10b981" : "#ef4444"}
                    />
                    <Text style={styles.performanceLabel}>Revenue</Text>
                  </View>
                  <View style={styles.performanceRight}>
                    <Text style={[
                      styles.performanceChange,
                      { color: weeklyPerformance.changes.revenue_change > 0 ? "#10b981" : "#ef4444" }
                    ]}>
                      {weeklyPerformance.changes.revenue_change > 0 ? "+" : ""}
                      {weeklyPerformance.changes.revenue_change.toFixed(1)}%
                    </Text>
                    <Text style={styles.performanceValue}>
                      ${weeklyPerformance.this_week.revenue.toFixed(0)}
                    </Text>
                  </View>
                </View>
              )}

              {weeklyPerformance.changes.expense_change !== 0 && (
                <View style={styles.performanceItem}>
                  <View style={styles.performanceLeft}>
                    <Ionicons
                      name={weeklyPerformance.changes.expense_change > 0 ? "trending-up" : "trending-down"}
                      size={24}
                      color={weeklyPerformance.changes.expense_change > 0 ? "#ef4444" : "#10b981"}
                    />
                    <Text style={styles.performanceLabel}>Expenses</Text>
                  </View>
                  <View style={styles.performanceRight}>
                    <Text style={[
                      styles.performanceChange,
                      { color: weeklyPerformance.changes.expense_change > 0 ? "#ef4444" : "#10b981" }
                    ]}>
                      {weeklyPerformance.changes.expense_change > 0 ? "+" : ""}
                      {weeklyPerformance.changes.expense_change.toFixed(1)}%
                    </Text>
                    <Text style={styles.performanceValue}>
                      ${weeklyPerformance.this_week.expenses.toFixed(0)}
                    </Text>
                  </View>
                </View>
              )}

              <View style={[styles.performanceItem, { borderBottomWidth: 0 }]}>
                <View style={styles.performanceLeft}>
                  <Ionicons
                    name="wallet"
                    size={24}
                    color="#6366f1"
                  />
                  <Text style={styles.performanceLabel}>Net Profit</Text>
                </View>
                <View style={styles.performanceRight}>
                  <Text style={[
                    styles.performanceChange,
                    { color: weeklyPerformance.this_week.profit >= 0 ? "#10b981" : "#ef4444" }
                  ]}>
                    {weeklyPerformance.this_week.profit >= 0 ? "+" : ""}
                    ${Math.abs(weeklyPerformance.this_week.profit).toFixed(0)}
                  </Text>
                  {weeklyPerformance.changes.profit_change !== 0 && (
                    <Text style={styles.performanceValue}>
                      ({weeklyPerformance.changes.profit_change > 0 ? "+" : ""}
                      {weeklyPerformance.changes.profit_change.toFixed(1)}%)
                    </Text>
                  )}
                </View>
              </View>
            </View>
          </View>
        )}

        {/* Today's Metrics */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Today's Activity</Text>
          <View style={styles.metricsGrid}>
            <View style={[styles.metricCard, { backgroundColor: '#ecfdf5' }]}>
              <Ionicons name="trending-up" size={24} color="#10b981" />
              <Text style={styles.metricValue}>${dashboard?.today_revenue.toFixed(2) || '0.00'}</Text>
              <Text style={styles.metricLabel}>Revenue</Text>
            </View>
            <View style={[styles.metricCard, { backgroundColor: '#fef2f2' }]}>
              <Ionicons name="trending-down" size={24} color="#ef4444" />
              <Text style={styles.metricValue}>${dashboard?.today_expenses.toFixed(2) || '0.00'}</Text>
              <Text style={styles.metricLabel}>Expenses</Text>
            </View>
          </View>
        </View>

        {/* Key Metrics */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Key Metrics</Text>
          <TouchableOpacity style={styles.listCard} onPress={() => router.push('/clients')}>
            <View style={styles.listCardLeft}>
              <Ionicons name="cash-outline" size={24} color="#f59e0b" />
              <View style={styles.listCardText}>
                <Text style={styles.listCardTitle}>Pending Payments</Text>
                <Text style={styles.listCardSubtitle}>${dashboard?.pending_payments.toFixed(2) || '0.00'}</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.listCard} onPress={() => router.push('/clients')}>
            <View style={styles.listCardLeft}>
              <Ionicons name="people-outline" size={24} color="#6366f1" />
              <View style={styles.listCardText}>
                <Text style={styles.listCardTitle}>Active Leads</Text>
                <Text style={styles.listCardSubtitle}>{dashboard?.leads_count || 0} leads in pipeline</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.listCard} onPress={() => router.push('/tasks')}>
            <View style={styles.listCardLeft}>
              <Ionicons name="alert-circle-outline" size={24} color="#ef4444" />
              <View style={styles.listCardText}>
                <Text style={styles.listCardTitle}>Overdue Tasks</Text>
                <Text style={styles.listCardSubtitle}>{dashboard?.overdue_tasks || 0} tasks need attention</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
          </TouchableOpacity>

          <View style={[styles.listCard, { backgroundColor: dashboard && dashboard.cash_runway_days < 30 ? '#fef2f2' : '#f0fdf4' }]}>
            <View style={styles.listCardLeft}>
              <Ionicons name="calendar-outline" size={24} color={dashboard && dashboard.cash_runway_days < 30 ? '#ef4444' : '#10b981'} />
              <View style={styles.listCardText}>
                <Text style={styles.listCardTitle}>Cash Runway</Text>
                <Text style={styles.listCardSubtitle}>{dashboard?.cash_runway_days || 0} days remaining</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Quick Actions */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          <View style={styles.actionsGrid}>
            <TouchableOpacity style={styles.actionCard} onPress={() => router.push('/income')}>
              <View style={[styles.actionIcon, { backgroundColor: '#ecfdf5' }]}>
                <Ionicons name="add-circle" size={28} color="#10b981" />
              </View>
              <Text style={styles.actionText}>Add Income</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionCard} onPress={() => router.push('/expenses')}>
              <View style={[styles.actionIcon, { backgroundColor: '#fef2f2' }]}>
                <Ionicons name="remove-circle" size={28} color="#ef4444" />
              </View>
              <Text style={styles.actionText}>Add Expense</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionCard} onPress={() => router.push('/clients')}>
              <View style={[styles.actionIcon, { backgroundColor: '#eff6ff' }]}>
                <Ionicons name="person-add" size={28} color="#3b82f6" />
              </View>
              <Text style={styles.actionText}>New Client</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionCard} onPress={() => router.push('/tasks')}>
              <View style={[styles.actionIcon, { backgroundColor: '#fef3c7' }]}>
                <Ionicons name="checkbox" size={28} color="#f59e0b" />
              </View>
              <Text style={styles.actionText}>Add Task</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* More Features */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>More Features</Text>
          <TouchableOpacity style={styles.listCard} onPress={() => router.push('/employees')}>
            <View style={styles.listCardLeft}>
              <Ionicons name="people" size={24} color="#3b82f6" />
              <Text style={styles.listCardTitle}>Employee Management</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.listCard} onPress={() => router.push('/goals')}>
            <View style={styles.listCardLeft}>
              <Ionicons name="trophy-outline" size={24} color="#8b5cf6" />
              <Text style={styles.listCardTitle}>Goals & Progress</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.listCard} onPress={() => router.push('/insights')}>
            <View style={styles.listCardLeft}>
              <Ionicons name="bulb-outline" size={24} color="#f59e0b" />
              <Text style={styles.listCardTitle}>Smart Insights</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.listCard} onPress={() => router.push('/support')}>
            <View style={styles.listCardLeft}>
              <Ionicons name="help-circle-outline" size={24} color="#10b981" />
              <Text style={styles.listCardTitle}>Support & Help</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Voice Input Button - Prominent Floating Action Button */}
      <View style={styles.voiceButtonContainer}>
        <VoiceInput onParsedData={handleVoiceParsed} buttonSize={70} />
        <Text style={styles.voiceButtonLabel}>🎤 Tap & Speak</Text>
      </View>

      {/* Voice Helper Tip - Show for first-time users */}
      {!weeklyPerformance && (
        <View style={styles.voiceTipBanner}>
          <Ionicons name="mic-circle" size={20} color="#6366f1" />
          <Text style={styles.voiceTipText}>
            Try: "Add expense 1000 for marketing" or "Log income 5000 from Client A"
          </Text>
        </View>
      )}

      {/* Confirmation Modal */}
      <Modal
        visible={voiceModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setVoiceModalVisible(false)}
      >
        <View style={styles.confirmModalContainer}>
          <View style={styles.confirmModalContent}>
            <View style={styles.confirmModalHeader}>
              <Text style={styles.confirmModalTitle}>Confirm Transaction</Text>
              <TouchableOpacity onPress={() => setVoiceModalVisible(false)}>
                <Ionicons name="close" size={24} color="#6b7280" />
              </TouchableOpacity>
            </View>

            {parsedData && (
              <View style={styles.parsedDataContainer}>
                <View style={styles.parsedDataRow}>
                  <Ionicons 
                    name={
                      parsedData.intent === 'add_task' || parsedData.type === 'task' ? 'checkbox' :
                      parsedData.intent === 'add_client' || parsedData.type === 'client' ? 'person' :
                      parsedData.intent === 'schedule_meeting' || parsedData.type === 'meeting' ? 'calendar' :
                      parsedData.intent === 'set_reminder' || parsedData.type === 'reminder' ? 'alarm' :
                      parsedData.intent === 'send_email' || parsedData.type === 'email' ? 'mail' :
                      (parsedData.intent === 'add_income' || parsedData.type === 'income') ? 'trending-up' : 'trending-down'
                    }
                    size={24} 
                    color={
                      parsedData.intent === 'add_task' || parsedData.type === 'task' ? '#f59e0b' :
                      parsedData.intent === 'add_client' || parsedData.type === 'client' ? '#3b82f6' :
                      parsedData.intent === 'schedule_meeting' || parsedData.type === 'meeting' ? '#8b5cf6' :
                      parsedData.intent === 'set_reminder' || parsedData.type === 'reminder' ? '#ec4899' :
                      parsedData.intent === 'send_email' || parsedData.type === 'email' ? '#14b8a6' :
                      (parsedData.intent === 'add_income' || parsedData.type === 'income') ? '#10b981' : '#ef4444'
                    }
                  />
                  <Text style={styles.parsedDataType}>
                    {parsedData.intent === 'add_task' || parsedData.type === 'task' ? 'Create Task' :
                     parsedData.intent === 'add_client' || parsedData.type === 'client' ? 'Add Client' :
                     parsedData.intent === 'schedule_meeting' || parsedData.type === 'meeting' ? 'Schedule Meeting' :
                     parsedData.intent === 'set_reminder' || parsedData.type === 'reminder' ? 'Set Reminder' :
                     parsedData.intent === 'send_email' || parsedData.type === 'email' ? 'Send Email' :
                     parsedData.intent === 'add_income' || parsedData.type === 'income' ? 'Log Income' :
                     parsedData.intent === 'add_expense' || parsedData.type === 'expense' ? 'Add Expense' : 
                     'Action'}
                  </Text>
                </View>

                <View style={styles.parsedDataDetails}>
                  {parsedData.amount && (
                    <View style={styles.parsedDataItem}>
                      <Text style={styles.parsedDataLabel}>Amount:</Text>
                      <Text style={styles.parsedDataValue}>${parsedData.amount?.toFixed(2)}</Text>
                    </View>
                  )}

                  {parsedData.category && (
                    <View style={styles.parsedDataItem}>
                      <Text style={styles.parsedDataLabel}>Category:</Text>
                      <Text style={styles.parsedDataValue}>{parsedData.category}</Text>
                    </View>
                  )}

                  {parsedData.description && (
                    <View style={styles.parsedDataItem}>
                      <Text style={styles.parsedDataLabel}>Description:</Text>
                      <Text style={styles.parsedDataValue}>{parsedData.description}</Text>
                    </View>
                  )}

                  {parsedData.client_name && (
                    <View style={styles.parsedDataItem}>
                      <Text style={styles.parsedDataLabel}>Client:</Text>
                      <Text style={styles.parsedDataValue}>{parsedData.client_name}</Text>
                    </View>
                  )}

                  {parsedData.date && (
                    <View style={styles.parsedDataItem}>
                      <Text style={styles.parsedDataLabel}>Date:</Text>
                      <Text style={styles.parsedDataValue}>{parsedData.date}</Text>
                    </View>
                  )}

                  {parsedData.time && (
                    <View style={styles.parsedDataItem}>
                      <Text style={styles.parsedDataLabel}>Time:</Text>
                      <Text style={styles.parsedDataValue}>{parsedData.time}</Text>
                    </View>
                  )}

                  {parsedData.priority && (
                    <View style={styles.parsedDataItem}>
                      <Text style={styles.parsedDataLabel}>Priority:</Text>
                      <Text style={styles.parsedDataValue}>{parsedData.priority}</Text>
                    </View>
                  )}

                  <View style={styles.confidenceRow}>
                    <Text style={styles.confidenceLabel}>AI Confidence:</Text>
                    <Text style={[styles.confidenceValue, { color: parsedData.confidence > 0.8 ? '#10b981' : '#f59e0b' }]}>
                      {(parsedData.confidence * 100).toFixed(0)}%
                    </Text>
                  </View>
                </View>

                <View style={styles.confirmButtons}>
                  <TouchableOpacity
                    style={styles.cancelButton}
                    onPress={() => setVoiceModalVisible(false)}
                  >
                    <Text style={styles.cancelButtonText}>Cancel</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.saveButton, saving && styles.saveButtonDisabled]}
                    onPress={handleSaveVoiceData}
                    disabled={saving}
                  >
                    {saving ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.saveButtonText}>✓ Confirm</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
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
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f9fafb',
  },
  scrollView: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#fff',
  },
  greeting: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#111827',
  },
  subtitle: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 4,
  },
  logoutButton: {
    padding: 8,
  },
  statusCard: {
    backgroundColor: '#fff',
    margin: 16,
    padding: 16,
    borderRadius: 12,
    borderLeftWidth: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#374151',
  },
  section: {
    marginTop: 8,
    marginBottom: 16,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 12,
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  metricCard: {
    flex: 1,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#111827',
    marginTop: 8,
  },
  metricLabel: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 4,
  },
  listCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  listCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  listCardText: {
    marginLeft: 12,
    flex: 1,
  },
  listCardTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
  },
  listCardSubtitle: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 2,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  actionCard: {
    width: '48%',
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  actionIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#374151',
    textAlign: 'center',
  },
  performanceCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  performanceItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  performanceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  performanceLabel: {
    fontSize: 16,
    fontWeight: '500',
    color: '#374151',
  },
  performanceRight: {
    alignItems: 'flex-end',
  },
  performanceChange: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  performanceValue: {
    fontSize: 14,
    color: '#6b7280',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  viewAllText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6366f1',
  },
  voiceButtonContainer: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    alignItems: 'center',
  },
  voiceButtonLabel: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: '600',
    color: '#ef4444',
  },
  voiceTipBanner: {
    position: 'absolute',
    bottom: 110,
    left: 16,
    right: 90,
    backgroundColor: '#eef2ff',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  voiceTipText: {
    flex: 1,
    fontSize: 11,
    color: '#4338ca',
    lineHeight: 16,
  },
  confirmModalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    padding: 20,
  },
  confirmModalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    width: '100%',
    maxWidth: 400,
  },
  confirmModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  confirmModalTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#111827',
  },
  parsedDataContainer: {
    padding: 20,
  },
  parsedDataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 8,
  },
  parsedDataType: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#111827',
  },
  parsedDataDetails: {
    backgroundColor: '#f9fafb',
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
  },
  parsedDataItem: {
    marginBottom: 12,
  },
  parsedDataLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 4,
  },
  parsedDataValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
  },
  confidenceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  confidenceLabel: {
    fontSize: 14,
    color: '#6b7280',
  },
  confidenceValue: {
    fontSize: 16,
    fontWeight: '600',
  },
  confirmButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    alignItems: 'center',
  },
  cancelButtonText: {
    color: '#6b7280',
    fontSize: 16,
    fontWeight: '600',
  },
  saveButton: {
    flex: 1,
    padding: 14,
    borderRadius: 8,
    backgroundColor: '#6366f1',
    alignItems: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
