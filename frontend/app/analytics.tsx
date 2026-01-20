import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Dimensions } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LineChart } from 'react-native-gifted-charts';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const screenWidth = Dimensions.get('window').width;

interface TrendData {
  date: string;
  revenue: number;
  expenses: number;
  profit: number;
}

interface AnalyticsData {
  period: string;
  start_date: string;
  end_date: string;
  trends: TrendData[];
  summary: {
    total_revenue: number;
    total_expenses: number;
    total_profit: number;
    avg_daily_revenue: number;
    avg_daily_expenses: number;
  };
}

export default function AnalyticsScreen() {
  const router = useRouter();
  const [analyticsData, setAnalyticsData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPeriod, setSelectedPeriod] = useState('week');

  useEffect(() => {
    fetchAnalytics(selectedPeriod);
  }, [selectedPeriod]);

  const fetchAnalytics = async (period: string) => {
    try {
      setLoading(true);
      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        router.replace('/');
        return;
      }

      const response = await fetch(`${BACKEND_URL}/api/analytics/trends?period=${period}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setAnalyticsData(data);
      }
    } catch (error) {
      console.error('Fetch analytics error:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return `${date.getMonth() + 1}/${date.getDate()}`;
  };

  const prepareChartData = (type: 'revenue' | 'expenses' | 'profit') => {
    if (!analyticsData) return [];
    
    return analyticsData.trends.map((trend, index) => ({
      value: trend[type],
      label: index % Math.floor(analyticsData.trends.length / 5) === 0 ? formatDate(trend.date) : '',
      dataPointText: trend[type] > 0 ? `$${trend[type].toFixed(0)}` : '',
    }));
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
        <Text style={styles.headerTitle}>Analytics & Trends</Text>
        <View style={styles.placeholder} />
      </View>

      {/* Period Selector */}
      <View style={styles.periodSelector}>
        <TouchableOpacity
          style={[styles.periodButton, selectedPeriod === 'week' && styles.periodButtonActive]}
          onPress={() => setSelectedPeriod('week')}
        >
          <Text style={[styles.periodButtonText, selectedPeriod === 'week' && styles.periodButtonTextActive]}>
            7 Days
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.periodButton, selectedPeriod === 'month' && styles.periodButtonActive]}
          onPress={() => setSelectedPeriod('month')}
        >
          <Text style={[styles.periodButtonText, selectedPeriod === 'month' && styles.periodButtonTextActive]}>
            30 Days
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.periodButton, selectedPeriod === '3months' && styles.periodButtonActive]}
          onPress={() => setSelectedPeriod('3months')}
        >
          <Text style={[styles.periodButtonText, selectedPeriod === '3months' && styles.periodButtonTextActive]}>
            90 Days
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scrollView}>
        {/* Summary Cards */}
        {analyticsData && (
          <View style={styles.summarySection}>
            <Text style={styles.sectionTitle}>Summary</Text>
            <View style={styles.summaryGrid}>
              <View style={[styles.summaryCard, { backgroundColor: '#ecfdf5' }]}>
                <Ionicons name="trending-up" size={24} color="#10b981" />
                <Text style={styles.summaryValue}>${analyticsData.summary.total_revenue.toFixed(0)}</Text>
                <Text style={styles.summaryLabel}>Total Revenue</Text>
                <Text style={styles.summarySubtext}>
                  ${analyticsData.summary.avg_daily_revenue.toFixed(0)}/day avg
                </Text>
              </View>

              <View style={[styles.summaryCard, { backgroundColor: '#fef2f2' }]}>
                <Ionicons name="trending-down" size={24} color="#ef4444" />
                <Text style={styles.summaryValue}>${analyticsData.summary.total_expenses.toFixed(0)}</Text>
                <Text style={styles.summaryLabel}>Total Expenses</Text>
                <Text style={styles.summarySubtext}>
                  ${analyticsData.summary.avg_daily_expenses.toFixed(0)}/day avg
                </Text>
              </View>

              <View style={[styles.summaryCard, { backgroundColor: analyticsData.summary.total_profit >= 0 ? '#eff6ff' : '#fef2f2' }]}>
                <Ionicons name="wallet" size={24} color={analyticsData.summary.total_profit >= 0 ? '#3b82f6' : '#ef4444'} />
                <Text style={[styles.summaryValue, { color: analyticsData.summary.total_profit >= 0 ? '#3b82f6' : '#ef4444' }]}>
                  ${Math.abs(analyticsData.summary.total_profit).toFixed(0)}
                </Text>
                <Text style={styles.summaryLabel}>Net Profit</Text>
                <Text style={styles.summarySubtext}>
                  {analyticsData.summary.total_profit >= 0 ? 'Profitable' : 'Loss'}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* Revenue Chart */}
        {analyticsData && analyticsData.trends.length > 0 && (
          <View style={styles.chartSection}>
            <View style={styles.chartHeader}>
              <Ionicons name="trending-up" size={20} color="#10b981" />
              <Text style={styles.chartTitle}>Revenue Trend</Text>
            </View>
            <View style={styles.chartContainer}>
              <LineChart
                data={prepareChartData('revenue')}
                width={screenWidth - 64}
                height={200}
                spacing={Math.max(40, (screenWidth - 80) / analyticsData.trends.length)}
                thickness={3}
                color="#10b981"
                startFillColor="rgba(16, 185, 129, 0.3)"
                endFillColor="rgba(16, 185, 129, 0.05)"
                areaChart
                hideRules
                hideYAxisText
                yAxisColor="#e5e7eb"
                xAxisColor="#e5e7eb"
                xAxisLabelTextStyle={{ color: '#6b7280', fontSize: 10 }}
                curved
                animateOnDataChange
                animationDuration={500}
              />
            </View>
          </View>
        )}

        {/* Expenses Chart */}
        {analyticsData && analyticsData.trends.length > 0 && (
          <View style={styles.chartSection}>
            <View style={styles.chartHeader}>
              <Ionicons name="trending-down" size={20} color="#ef4444" />
              <Text style={styles.chartTitle}>Expenses Trend</Text>
            </View>
            <View style={styles.chartContainer}>
              <LineChart
                data={prepareChartData('expenses')}
                width={screenWidth - 64}
                height={200}
                spacing={Math.max(40, (screenWidth - 80) / analyticsData.trends.length)}
                thickness={3}
                color="#ef4444"
                startFillColor="rgba(239, 68, 68, 0.3)"
                endFillColor="rgba(239, 68, 68, 0.05)"
                areaChart
                hideRules
                hideYAxisText
                yAxisColor="#e5e7eb"
                xAxisColor="#e5e7eb"
                xAxisLabelTextStyle={{ color: '#6b7280', fontSize: 10 }}
                curved
                animateOnDataChange
                animationDuration={500}
              />
            </View>
          </View>
        )}

        {/* Profit Chart */}
        {analyticsData && analyticsData.trends.length > 0 && (
          <View style={styles.chartSection}>
            <View style={styles.chartHeader}>
              <Ionicons name="stats-chart" size={20} color="#6366f1" />
              <Text style={styles.chartTitle}>Profit Trend</Text>
            </View>
            <View style={styles.chartContainer}>
              <LineChart
                data={prepareChartData('profit')}
                width={screenWidth - 64}
                height={200}
                spacing={Math.max(40, (screenWidth - 80) / analyticsData.trends.length)}
                thickness={3}
                color="#6366f1"
                startFillColor="rgba(99, 102, 241, 0.3)"
                endFillColor="rgba(99, 102, 241, 0.05)"
                areaChart
                hideRules
                hideYAxisText
                yAxisColor="#e5e7eb"
                xAxisColor="#e5e7eb"
                xAxisLabelTextStyle={{ color: '#6b7280', fontSize: 10 }}
                curved
                animateOnDataChange
                animationDuration={500}
              />
            </View>
          </View>
        )}

        {analyticsData && analyticsData.trends.length === 0 && (
          <View style={styles.emptyState}>
            <Ionicons name="analytics-outline" size={64} color="#d1d5db" />
            <Text style={styles.emptyText}>No data available</Text>
            <Text style={styles.emptySubtext}>
              Start tracking income and expenses to see analytics
            </Text>
          </View>
        )}
      </ScrollView>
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
  periodSelector: {
    flexDirection: 'row',
    padding: 16,
    gap: 8,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  periodButton: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#f3f4f6',
    alignItems: 'center',
  },
  periodButtonActive: {
    backgroundColor: '#6366f1',
  },
  periodButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
  },
  periodButtonTextActive: {
    color: '#fff',
  },
  scrollView: {
    flex: 1,
  },
  summarySection: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 12,
  },
  summaryGrid: {
    gap: 12,
  },
  summaryCard: {
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  summaryValue: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#111827',
    marginTop: 8,
  },
  summaryLabel: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 4,
  },
  summarySubtext: {
    fontSize: 12,
    color: '#9ca3af',
    marginTop: 2,
  },
  chartSection: {
    marginBottom: 24,
    paddingHorizontal: 16,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  chartTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
  },
  chartContainer: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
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
});
