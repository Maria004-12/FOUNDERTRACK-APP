import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Modal, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { format } from 'date-fns';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export default function GoalsScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [revenueTarget, setRevenueTarget] = useState('');
  const [expenseLimit, setExpenseLimit] = useState('');
  const [customerTarget, setCustomerTarget] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [goalData, setGoalData] = useState<any>(null);
  const [currentMonth, setCurrentMonth] = useState('');

  useEffect(() => {
    const now = new Date();
    const month = format(now, 'yyyy-MM');
    setCurrentMonth(month);
    fetchGoal(month);
  }, []);

  const fetchGoal = async (month: string) => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        router.replace('/');
        return;
      }

      const response = await fetch(`${BACKEND_URL}/api/goals/${month}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setGoalData(data);
        if (data.goal) {
          setRevenueTarget(data.goal.revenue_target.toString());
          setExpenseLimit(data.goal.expense_limit.toString());
          setCustomerTarget(data.goal.customer_target.toString());
        }
      }
    } catch (error) {
      console.error('Fetch goal error:', error);
    } finally {
      setLoading(false);
    }
  };

  const saveGoal = async () => {
    if (!revenueTarget || !expenseLimit || !customerTarget) {
      alert('Please fill all fields');
      return;
    }

    try {
      setSubmitting(true);
      const token = await AsyncStorage.getItem('session_token');

      const params = new URLSearchParams({
        month: currentMonth,
        revenue_target: revenueTarget,
        expense_limit: expenseLimit,
        customer_target: customerTarget,
      });

      const response = await fetch(`${BACKEND_URL}/api/goals?${params.toString()}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        setModalVisible(false);
        fetchGoal(currentMonth);
      } else {
        alert('Failed to save goal');
      }
    } catch (error) {
      console.error('Save goal error:', error);
      alert('Failed to save goal');
    } finally {
      setSubmitting(false);
    }
  };

  const getProgressPercentage = (actual: number, target: number) => {
    if (!target) return 0;
    return Math.min((actual / target) * 100, 100);
  };

  const getProgressColor = (percentage: number) => {
    if (percentage >= 80) return '#10b981';
    if (percentage >= 50) return '#f59e0b';
    return '#ef4444';
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#6366f1" />
      </View>
    );
  }

  const hasGoal = goalData?.goal;
  const actuals = goalData?.actuals || { revenue: 0, expenses: 0, customers: 0 };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Goals & Progress</Text>
        <TouchableOpacity onPress={() => setModalVisible(true)} style={styles.editButton}>
          <Ionicons name="create-outline" size={24} color="#6366f1" />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scrollView}>
        <View style={styles.monthCard}>
          <Text style={styles.monthLabel}>Current Month</Text>
          <Text style={styles.monthText}>{format(new Date(), 'MMMM yyyy')}</Text>
        </View>

        {!hasGoal ? (
          <View style={styles.emptyState}>
            <Ionicons name="trophy-outline" size={64} color="#d1d5db" />
            <Text style={styles.emptyText}>No goals set for this month</Text>
            <Text style={styles.emptySubtext}>Set your targets to track progress</Text>
            <TouchableOpacity style={styles.setGoalButton} onPress={() => setModalVisible(true)}>
              <Text style={styles.setGoalButtonText}>Set Monthly Goals</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.goalsContainer}>
            {/* Revenue Goal */}
            <View style={styles.goalCard}>
              <View style={styles.goalHeader}>
                <View style={[styles.iconCircle, { backgroundColor: '#ecfdf5' }]}>
                  <Ionicons name="trending-up" size={24} color="#10b981" />
                </View>
                <View style={styles.goalInfo}>
                  <Text style={styles.goalLabel}>Revenue Target</Text>
                  <Text style={styles.goalTarget}>${goalData.goal.revenue_target.toFixed(2)}</Text>
                </View>
              </View>
              <View style={styles.progressContainer}>
                <View style={styles.progressBar}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${getProgressPercentage(actuals.revenue, goalData.goal.revenue_target)}%`,
                        backgroundColor: getProgressColor(getProgressPercentage(actuals.revenue, goalData.goal.revenue_target))
                      }
                    ]}
                  />
                </View>
                <View style={styles.progressStats}>
                  <Text style={styles.actualText}>${actuals.revenue.toFixed(2)} achieved</Text>
                  <Text style={styles.percentageText}>
                    {getProgressPercentage(actuals.revenue, goalData.goal.revenue_target).toFixed(0)}%
                  </Text>
                </View>
              </View>
            </View>

            {/* Expense Limit */}
            <View style={styles.goalCard}>
              <View style={styles.goalHeader}>
                <View style={[styles.iconCircle, { backgroundColor: '#fef2f2' }]}>
                  <Ionicons name="wallet" size={24} color="#ef4444" />
                </View>
                <View style={styles.goalInfo}>
                  <Text style={styles.goalLabel}>Expense Limit</Text>
                  <Text style={styles.goalTarget}>${goalData.goal.expense_limit.toFixed(2)}</Text>
                </View>
              </View>
              <View style={styles.progressContainer}>
                <View style={styles.progressBar}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${Math.min((actuals.expenses / goalData.goal.expense_limit) * 100, 100)}%`,
                        backgroundColor: actuals.expenses <= goalData.goal.expense_limit ? '#10b981' : '#ef4444'
                      }
                    ]}
                  />
                </View>
                <View style={styles.progressStats}>
                  <Text style={styles.actualText}>${actuals.expenses.toFixed(2)} spent</Text>
                  <Text style={[
                    styles.percentageText,
                    { color: actuals.expenses <= goalData.goal.expense_limit ? '#10b981' : '#ef4444' }
                  ]}>
                    {((actuals.expenses / goalData.goal.expense_limit) * 100).toFixed(0)}%
                  </Text>
                </View>
              </View>
            </View>

            {/* Customer Target */}
            <View style={styles.goalCard}>
              <View style={styles.goalHeader}>
                <View style={[styles.iconCircle, { backgroundColor: '#eff6ff' }]}>
                  <Ionicons name="people" size={24} color="#3b82f6" />
                </View>
                <View style={styles.goalInfo}>
                  <Text style={styles.goalLabel}>Customer Acquisition</Text>
                  <Text style={styles.goalTarget}>{goalData.goal.customer_target} customers</Text>
                </View>
              </View>
              <View style={styles.progressContainer}>
                <View style={styles.progressBar}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${getProgressPercentage(actuals.customers, goalData.goal.customer_target)}%`,
                        backgroundColor: getProgressColor(getProgressPercentage(actuals.customers, goalData.goal.customer_target))
                      }
                    ]}
                  />
                </View>
                <View style={styles.progressStats}>
                  <Text style={styles.actualText}>{actuals.customers} acquired</Text>
                  <Text style={styles.percentageText}>
                    {getProgressPercentage(actuals.customers, goalData.goal.customer_target).toFixed(0)}%
                  </Text>
                </View>
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalContainer}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Set Monthly Goals</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color="#6b7280" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.form}>
              <Text style={styles.label}>Revenue Target *</Text>
              <TextInput
                style={styles.input}
                placeholder="10000.00"
                keyboardType="decimal-pad"
                value={revenueTarget}
                onChangeText={setRevenueTarget}
              />

              <Text style={styles.label}>Expense Limit *</Text>
              <TextInput
                style={styles.input}
                placeholder="5000.00"
                keyboardType="decimal-pad"
                value={expenseLimit}
                onChangeText={setExpenseLimit}
              />

              <Text style={styles.label}>Customer Acquisition Target *</Text>
              <TextInput
                style={styles.input}
                placeholder="10"
                keyboardType="number-pad"
                value={customerTarget}
                onChangeText={setCustomerTarget}
              />

              <TouchableOpacity
                style={[styles.submitButton, submitting && styles.submitButtonDisabled]}
                onPress={saveGoal}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.submitButtonText}>
                    {hasGoal ? 'Update Goals' : 'Set Goals'}
                  </Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  backButton: {
    padding: 8,
  },
  editButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#111827',
  },
  scrollView: {
    flex: 1,
  },
  monthCard: {
    backgroundColor: '#6366f1',
    margin: 16,
    padding: 20,
    borderRadius: 12,
    alignItems: 'center',
  },
  monthLabel: {
    fontSize: 14,
    color: '#c7d2fe',
    marginBottom: 4,
  },
  monthText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 40,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#6b7280',
    marginTop: 16,
    textAlign: 'center',
  },
  emptySubtext: {
    fontSize: 14,
    color: '#9ca3af',
    marginTop: 8,
    textAlign: 'center',
  },
  setGoalButton: {
    backgroundColor: '#6366f1',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 24,
  },
  setGoalButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  goalsContainer: {
    padding: 16,
  },
  goalCard: {
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 12,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  goalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  goalInfo: {
    flex: 1,
  },
  goalLabel: {
    fontSize: 14,
    color: '#6b7280',
    marginBottom: 4,
  },
  goalTarget: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#111827',
  },
  progressContainer: {
    marginTop: 8,
  },
  progressBar: {
    height: 8,
    backgroundColor: '#f3f4f6',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  actualText: {
    fontSize: 14,
    color: '#6b7280',
  },
  percentageText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#6366f1',
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#111827',
  },
  form: {
    padding: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    marginBottom: 16,
  },
  submitButton: {
    backgroundColor: '#6366f1',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 20,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
