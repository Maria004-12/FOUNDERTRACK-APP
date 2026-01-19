import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform, Alert, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

const FAQS = [
  {
    question: 'How do I track my daily revenue?',
    answer: 'Go to the Dashboard and tap "Add Income" or navigate to Income section. Enter the amount you earned today and select a category. It\'s that simple!'
  },
  {
    question: 'What is Cash Runway?',
    answer: 'Cash Runway shows how many days your business can operate with current cash based on average daily expenses. Green means healthy (60+ days), yellow means caution (30-60 days), red means urgent action needed (<30 days).'
  },
  {
    question: 'How do I set monthly goals?',
    answer: 'Go to Goals & Progress screen. Tap the edit icon and enter your revenue target, expense limit, and customer acquisition goal. The app will automatically track your progress.'
  },
  {
    question: 'What are Smart Insights?',
    answer: 'Smart Insights analyze your business data weekly and provide actionable feedback like expense trends, client follow-ups, and cash flow warnings to help you make better decisions.'
  },
  {
    question: 'How do I manage clients and leads?',
    answer: 'Visit the Clients & Leads section. Add new clients with their contact info and payment status. Track pending payments and set follow-up reminders to never miss an opportunity.'
  },
  {
    question: 'Can I export my data?',
    answer: 'Data export feature is coming soon! You\'ll be able to download weekly reports and export data to Excel/PDF.'
  }
];

export default function SupportScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('faqs'); // faqs, contact, feedback
  const [feedbackText, setFeedbackText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [expandedFAQ, setExpandedFAQ] = useState<number | null>(null);

  const handleContactSupport = () => {
    Alert.alert(
      'Contact Support',
      'Choose how you\'d like to reach us:',
      [
        {
          text: 'Email',
          onPress: () => Linking.openURL('mailto:support@foundertrack.app?subject=FounderTrack Support Request')
        },
        {
          text: 'Cancel',
          style: 'cancel'
        }
      ]
    );
  };

  const handleSubmitFeedback = async () => {
    if (!feedbackText.trim()) {
      Alert.alert('Empty Feedback', 'Please enter your feedback before submitting.');
      return;
    }

    try {
      setSubmitting(true);
      // In a real app, this would send to backend
      // For now, just simulate success
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      Alert.alert(
        'Thank You!',
        'Your feedback has been received. We appreciate your input and will use it to improve FounderTrack.',
        [{ text: 'OK', onPress: () => setFeedbackText('') }]
      );
    } catch (error) {
      Alert.alert('Error', 'Failed to submit feedback. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#111827" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Support & Help</Text>
        <View style={styles.placeholder} />
      </View>

      {/* Tab Bar */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'faqs' && styles.tabActive]}
          onPress={() => setActiveTab('faqs')}
        >
          <Ionicons
            name="help-circle-outline"
            size={20}
            color={activeTab === 'faqs' ? '#6366f1' : '#6b7280'}
          />
          <Text style={[styles.tabText, activeTab === 'faqs' && styles.tabTextActive]}>
            FAQs
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, activeTab === 'contact' && styles.tabActive]}
          onPress={() => setActiveTab('contact')}
        >
          <Ionicons
            name="chatbubble-outline"
            size={20}
            color={activeTab === 'contact' ? '#6366f1' : '#6b7280'}
          />
          <Text style={[styles.tabText, activeTab === 'contact' && styles.tabTextActive]}>
            Contact
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, activeTab === 'feedback' && styles.tabActive]}
          onPress={() => setActiveTab('feedback')}
        >
          <Ionicons
            name="star-outline"
            size={20}
            color={activeTab === 'feedback' ? '#6366f1' : '#6b7280'}
          />
          <Text style={[styles.tabText, activeTab === 'feedback' && styles.tabTextActive]}>
            Feedback
          </Text>
        </TouchableOpacity>
      </View>

      {/* FAQs Tab */}
      {activeTab === 'faqs' && (
        <ScrollView style={styles.content}>
          <View style={styles.sectionHeader}>
            <Ionicons name="help-circle" size={28} color="#6366f1" />
            <Text style={styles.sectionTitle}>Frequently Asked Questions</Text>
          </View>
          
          {FAQS.map((faq, index) => (
            <TouchableOpacity
              key={index}
              style={styles.faqCard}
              onPress={() => setExpandedFAQ(expandedFAQ === index ? null : index)}
            >
              <View style={styles.faqHeader}>
                <Text style={styles.faqQuestion}>{faq.question}</Text>
                <Ionicons
                  name={expandedFAQ === index ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color="#6b7280"
                />
              </View>
              {expandedFAQ === index && (
                <Text style={styles.faqAnswer}>{faq.answer}</Text>
              )}
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* Contact Tab */}
      {activeTab === 'contact' && (
        <ScrollView style={styles.content}>
          <View style={styles.sectionHeader}>
            <Ionicons name="chatbubbles" size={28} color="#6366f1" />
            <Text style={styles.sectionTitle}>Get in Touch</Text>
          </View>

          <Text style={styles.description}>
            Need help? Our support team is here for you. Choose your preferred way to reach us.
          </Text>

          <TouchableOpacity style={styles.contactCard} onPress={handleContactSupport}>
            <View style={styles.contactIcon}>
              <Ionicons name="mail" size={24} color="#6366f1" />
            </View>
            <View style={styles.contactInfo}>
              <Text style={styles.contactTitle}>Email Support</Text>
              <Text style={styles.contactSubtitle}>support@foundertrack.app</Text>
              <Text style={styles.contactTime}>Response within 24 hours</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
          </TouchableOpacity>

          <View style={styles.infoCard}>
            <Ionicons name="information-circle" size={20} color="#3b82f6" />
            <Text style={styles.infoText}>
              Before contacting support, check our FAQs for quick answers to common questions.
            </Text>
          </View>
        </ScrollView>
      )}

      {/* Feedback Tab */}
      {activeTab === 'feedback' && (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.content}
        >
          <ScrollView>
            <View style={styles.sectionHeader}>
              <Ionicons name="star" size={28} color="#6366f1" />
              <Text style={styles.sectionTitle}>Share Your Feedback</Text>
            </View>

            <Text style={styles.description}>
              Your feedback helps us improve FounderTrack. Tell us what you love or what could be better!
            </Text>

            <View style={styles.feedbackForm}>
              <Text style={styles.label}>Your Feedback</Text>
              <TextInput
                style={styles.textArea}
                placeholder="Share your thoughts, suggestions, or report issues..."
                value={feedbackText}
                onChangeText={setFeedbackText}
                multiline
                numberOfLines={8}
                textAlignVertical="top"
              />

              <TouchableOpacity
                style={[styles.submitButton, submitting && styles.submitButtonDisabled]}
                onPress={handleSubmitFeedback}
                disabled={submitting}
              >
                <Text style={styles.submitButtonText}>
                  {submitting ? 'Submitting...' : 'Submit Feedback'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.thankYouCard}>
              <Ionicons name="heart" size={24} color="#ef4444" />
              <Text style={styles.thankYouText}>
                Thank you for helping us build a better FounderTrack!
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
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
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 6,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: '#6366f1',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#6b7280',
  },
  tabTextActive: {
    color: '#6366f1',
    fontWeight: '600',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#111827',
  },
  description: {
    fontSize: 14,
    color: '#6b7280',
    lineHeight: 20,
    marginBottom: 20,
  },
  faqCard: {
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
  faqHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  faqQuestion: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    flex: 1,
    marginRight: 8,
  },
  faqAnswer: {
    fontSize: 14,
    color: '#6b7280',
    lineHeight: 20,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
  },
  contactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  contactIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#eef2ff',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  contactInfo: {
    flex: 1,
  },
  contactTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 2,
  },
  contactSubtitle: {
    fontSize: 14,
    color: '#6366f1',
    marginBottom: 2,
  },
  contactTime: {
    fontSize: 12,
    color: '#9ca3af',
  },
  infoCard: {
    flexDirection: 'row',
    backgroundColor: '#eff6ff',
    padding: 12,
    borderRadius: 8,
    gap: 8,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: '#1e40af',
    lineHeight: 18,
  },
  feedbackForm: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  textArea: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    minHeight: 150,
    marginBottom: 16,
  },
  submitButton: {
    backgroundColor: '#6366f1',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  thankYouCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  thankYouText: {
    flex: 1,
    fontSize: 14,
    color: '#6b7280',
    lineHeight: 20,
  },
});