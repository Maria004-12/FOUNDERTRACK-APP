import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Modal, KeyboardAvoidingView, Platform, ActivityIndicator, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Employee {
  name: string;
  role?: string;
  department?: string;
  joining_date?: string;
  salary?: number;
  targets?: string;
  performance_status: string;
  tasks_completed: number;
  goals_achieved: number;
  performance_score?: number;
  notes?: string;
}

interface PerformanceOverview {
  total_employees: number;
  active_employees: number;
  total_tasks_completed: number;
  total_goals_achieved: number;
  avg_performance_score: number;
  top_performers: Array<{ name: string; score: number }>;
}

export default function EmployeesScreen() {
  const router = useRouter();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [performanceOverview, setPerformanceOverview] = useState<PerformanceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [department, setDepartment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchEmployees();
    fetchPerformanceOverview();
  }, []);

  const fetchEmployees = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        router.replace('/');
        return;
      }

      const response = await fetch(`${BACKEND_URL}/api/employees`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setEmployees(data.employees || []);
      }
    } catch (error) {
      console.error('Fetch employees error:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchPerformanceOverview = async () => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) return;

      const response = await fetch(`${BACKEND_URL}/api/employees/performance-overview`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setPerformanceOverview(data);
      }
    } catch (error) {
      console.error('Fetch performance overview error:', error);
    }
  };

  const handleUploadExcel = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel'],
        copyToCacheDirectory: true
      });

      if (result.canceled) {
        return;
      }

      setUploading(true);

      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        Alert.alert('Error', 'Not authenticated');
        return;
      }

      const formData = new FormData();
      formData.append('file', {
        uri: result.assets[0].uri,
        type: result.assets[0].mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        name: result.assets[0].name || 'employees.xlsx',
      } as any);

      const response = await fetch(`${BACKEND_URL}/api/employees/upload-excel`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
        body: formData,
      });

      if (response.ok) {
        const data = await response.json();
        Alert.alert('Success', data.message);
        fetchEmployees();
        fetchPerformanceOverview();
      } else {
        const error = await response.json();
        Alert.alert('Error', error.detail || 'Failed to upload Excel file');
      }
    } catch (error) {
      console.error('Upload error:', error);
      Alert.alert('Error', 'Failed to upload file');
    } finally {
      setUploading(false);
    }
  };

  const handleAddEmployee = async () => {
    if (!name) {
      Alert.alert('Error', 'Please enter employee name');
      return;
    }

    try {
      setSubmitting(true);
      const token = await AsyncStorage.getItem('session_token');

      const params = new URLSearchParams({
        name,
        performance_status: 'active',
      });

      if (role) params.append('role', role);
      if (department) params.append('department', department);

      const response = await fetch(`${BACKEND_URL}/api/employees?${params.toString()}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        setModalVisible(false);
        setName('');
        setRole('');
        setDepartment('');
        fetchEmployees();
        fetchPerformanceOverview();
      } else {
        Alert.alert('Error', 'Failed to add employee');
      }
    } catch (error) {
      console.error('Add employee error:', error);
      Alert.alert('Error', 'Failed to add employee');
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active': return '#10b981';
      case 'inactive': return '#6b7280';
      case 'on_leave': return '#f59e0b';
      default: return '#6b7280';
    }
  };

  const getStatusBg = (status: string) => {
    switch (status) {
      case 'active': return '#ecfdf5';
      case 'inactive': return '#f3f4f6';
      case 'on_leave': return '#fef3c7';
      default: return '#f3f4f6';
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
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Employee Management</Text>
        <View style={styles.placeholder} />
      </View>

      {/* Performance Overview */}
      {performanceOverview && (
        <View style={styles.overviewCard}>
          <Text style={styles.overviewTitle}>Team Overview</Text>
          <View style={styles.overviewGrid}>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewValue}>{performanceOverview.total_employees}</Text>
              <Text style={styles.overviewLabel}>Total Employees</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={[styles.overviewValue, { color: '#10b981' }]}>
                {performanceOverview.active_employees}
              </Text>
              <Text style={styles.overviewLabel}>Active</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={styles.overviewValue}>{performanceOverview.total_tasks_completed}</Text>
              <Text style={styles.overviewLabel}>Tasks Done</Text>
            </View>
            <View style={styles.overviewItem}>
              <Text style={[styles.overviewValue, { color: '#6366f1' }]}>
                {performanceOverview.avg_performance_score.toFixed(1)}
              </Text>
              <Text style={styles.overviewLabel}>Avg Score</Text>
            </View>
          </View>
        </View>
      )}

      {/* Action Buttons */}
      <View style={styles.actionButtons}>
        <TouchableOpacity
          style={[styles.actionButton, uploading && styles.actionButtonDisabled]}
          onPress={handleUploadExcel}
          disabled={uploading}
        >
          <Ionicons name="cloud-upload" size={20} color="#fff" />
          <Text style={styles.actionButtonText}>
            {uploading ? 'Uploading...' : 'Upload Excel'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionButton, { backgroundColor: '#10b981' }]}
          onPress={() => setModalVisible(true)}
        >
          <Ionicons name="person-add" size={20} color="#fff" />
          <Text style={styles.actionButtonText}>Add Manually</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.list}>
        {employees.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="people-outline" size={64} color="#d1d5db" />
            <Text style={styles.emptyText}>No employees yet</Text>
            <Text style={styles.emptySubtext}>
              Upload an Excel file or add employees manually
            </Text>
          </View>
        ) : (
          employees.map((employee, index) => (
            <View key={index} style={styles.employeeCard}>
              <View style={styles.employeeHeader}>
                <View style={styles.avatarCircle}>
                  <Text style={styles.avatarText}>
                    {employee.name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.employeeInfo}>
                  <Text style={styles.employeeName}>{employee.name}</Text>
                  {employee.role && (
                    <Text style={styles.employeeRole}>{employee.role}</Text>
                  )}
                  {employee.department && (
                    <Text style={styles.employeeDepartment}>{employee.department}</Text>
                  )}
                </View>
                <View style={[styles.statusBadge, { backgroundColor: getStatusBg(employee.performance_status) }]}>
                  <Text style={[styles.statusText, { color: getStatusColor(employee.performance_status) }]}>
                    {employee.performance_status}
                  </Text>
                </View>
              </View>

              <View style={styles.performanceRow}>
                <View style={styles.performanceItem}>
                  <Ionicons name="checkmark-circle" size={16} color="#10b981" />
                  <Text style={styles.performanceText}>
                    {employee.tasks_completed} tasks
                  </Text>
                </View>
                <View style={styles.performanceItem}>
                  <Ionicons name="trophy" size={16} color="#f59e0b" />
                  <Text style={styles.performanceText}>
                    {employee.goals_achieved} goals
                  </Text>
                </View>
                {employee.performance_score && (
                  <View style={styles.performanceItem}>
                    <Ionicons name="star" size={16} color="#6366f1" />
                    <Text style={styles.performanceText}>
                      {employee.performance_score}/10
                    </Text>
                  </View>
                )}
              </View>

              {employee.targets && (
                <View style={styles.targetsRow}>
                  <Ionicons name="flag-outline" size={14} color="#6b7280" />
                  <Text style={styles.targetsText}>{employee.targets}</Text>
                </View>
              )}
            </View>
          ))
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
              <Text style={styles.modalTitle}>Add Employee</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color="#6b7280" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.form}>
              <Text style={styles.label}>Employee Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="John Doe"
                value={name}
                onChangeText={setName}
              />

              <Text style={styles.label}>Role</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., Sales Manager"
                value={role}
                onChangeText={setRole}
              />

              <Text style={styles.label}>Department</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g., Sales"
                value={department}
                onChangeText={setDepartment}
              />

              <TouchableOpacity
                style={[styles.submitButton, submitting && styles.submitButtonDisabled]}
                onPress={handleAddEmployee}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.submitButtonText}>Add Employee</Text>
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
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#111827',
  },
  placeholder: {
    width: 40,
  },
  overviewCard: {
    backgroundColor: '#6366f1',
    margin: 16,
    padding: 20,
    borderRadius: 12,
  },
  overviewTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 16,
  },
  overviewGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  overviewItem: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    padding: 12,
    borderRadius: 8,
  },
  overviewValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 4,
  },
  overviewLabel: {
    fontSize: 12,
    color: '#e0e7ff',
  },
  actionButtons: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 12,
    marginBottom: 16,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#6366f1',
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  actionButtonDisabled: {
    opacity: 0.6,
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  list: {
    flex: 1,
    paddingHorizontal: 16,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#6b7280',
    marginTop: 16,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#9ca3af',
    marginTop: 8,
    textAlign: 'center',
  },
  employeeCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  employeeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#6366f1',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  employeeInfo: {
    flex: 1,
  },
  employeeName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 2,
  },
  employeeRole: {
    fontSize: 14,
    color: '#6b7280',
  },
  employeeDepartment: {
    fontSize: 12,
    color: '#9ca3af',
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  performanceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    marginBottom: 8,
  },
  performanceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  performanceText: {
    fontSize: 13,
    color: '#6b7280',
  },
  targetsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
  },
  targetsText: {
    fontSize: 13,
    color: '#6b7280',
    fontStyle: 'italic',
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
