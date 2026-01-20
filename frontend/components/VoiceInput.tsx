import React, { useState, useRef, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  Modal, 
  ActivityIndicator, 
  Alert,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Keyboard
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface VoiceInputProps {
  onParsedData: (data: ParsedVoiceData) => void;
  buttonStyle?: any;
  buttonSize?: number;
}

export interface ParsedVoiceData {
  type: string;
  intent: string;
  amount?: number;
  category?: string;
  description?: string;
  client_name?: string;
  time?: string;
  date?: string;
  priority?: string;
  recipient_email?: string;
  email_subject?: string;
  recurring?: boolean;
  confidence: number;
}

type AssistantState = 'idle' | 'listening' | 'processing' | 'success' | 'error';

export default function VoiceInput({ onParsedData, buttonStyle, buttonSize = 56 }: VoiceInputProps) {
  const [state, setState] = useState<AssistantState>('idle');
  const [modalVisible, setModalVisible] = useState(false);
  const [inputText, setInputText] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  
  // Animation refs
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const inputRef = useRef<TextInput>(null);

  // Pulse animation for listening state
  useEffect(() => {
    if (state === 'listening') {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.3,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    } else {
      pulseAnim.setValue(1);
    }
  }, [state]);

  // Focus input when modal opens and state changes to listening
  useEffect(() => {
    if (modalVisible && state === 'listening' && inputRef.current) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 300);
    }
  }, [modalVisible, state]);

  const openAssistant = () => {
    setInputText('');
    setErrorMessage('');
    setStatusMessage('What would you like to do?');
    setState('listening');
    setModalVisible(true);
  };

  const closeAssistant = () => {
    setState('idle');
    setModalVisible(false);
    setInputText('');
    setErrorMessage('');
    Keyboard.dismiss();
  };

  const processCommand = async () => {
    if (!inputText.trim()) {
      setErrorMessage('Please enter a command');
      return;
    }

    try {
      setState('processing');
      setStatusMessage('Understanding your request...');
      setErrorMessage('');
      Keyboard.dismiss();
      
      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        setErrorMessage('Not authenticated. Please login again.');
        setState('error');
        return;
      }

      const response = await fetch(`${BACKEND_URL}/api/voice/parse`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: inputText.trim() }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || 'Failed to process command');
      }

      const parsed: ParsedVoiceData = await response.json();
      
      // Show success state briefly
      setState('success');
      setStatusMessage(getSuccessMessage(parsed));
      
      // Wait a moment to show success, then close and callback
      setTimeout(() => {
        setModalVisible(false);
        setState('idle');
        onParsedData(parsed);
      }, 800);

    } catch (error: any) {
      console.error('Voice command error:', error);
      setState('error');
      setErrorMessage(error.message || 'Failed to understand command. Please try again.');
    }
  };

  const getSuccessMessage = (parsed: ParsedVoiceData): string => {
    switch (parsed.intent) {
      case 'add_income':
        return `Got it! Adding income of $${parsed.amount}`;
      case 'add_expense':
        return `Got it! Adding expense of $${parsed.amount}`;
      case 'schedule_meeting':
        return `Got it! Scheduling meeting${parsed.time ? ` at ${parsed.time}` : ''}`;
      case 'set_reminder':
        return `Got it! Setting reminder${parsed.date ? ` for ${parsed.date}` : ''}`;
      case 'add_task':
        return `Got it! Creating task: ${parsed.description?.substring(0, 30) || 'New task'}`;
      case 'add_client':
        return `Got it! Adding client: ${parsed.client_name || 'New client'}`;
      case 'send_email':
        return `Got it! Preparing email${parsed.client_name ? ` to ${parsed.client_name}` : ''}`;
      default:
        return 'Got it! Processing your request...';
    }
  };

  const getPlaceholderExamples = (): string[] => {
    return [
      '"Add expense 5000 for marketing"',
      '"Received 20000 from Client A"',
      '"Schedule meeting at 9 PM"',
      '"Remind me to follow up tomorrow"',
      '"Create task: review reports"'
    ];
  };

  const getStateIcon = () => {
    switch (state) {
      case 'listening':
        return 'mic';
      case 'processing':
        return 'sync';
      case 'success':
        return 'checkmark-circle';
      case 'error':
        return 'alert-circle';
      default:
        return 'mic';
    }
  };

  const getStateColor = () => {
    switch (state) {
      case 'listening':
        return '#ef4444';
      case 'processing':
        return '#6366f1';
      case 'success':
        return '#10b981';
      case 'error':
        return '#f59e0b';
      default:
        return '#ef4444';
    }
  };

  return (
    <>
      {/* Main Voice Button */}
      <TouchableOpacity
        style={[
          styles.voiceButton, 
          buttonStyle, 
          { width: buttonSize, height: buttonSize, borderRadius: buttonSize / 2 }
        ]}
        onPress={openAssistant}
        activeOpacity={0.8}
      >
        <Ionicons name="mic" size={buttonSize * 0.5} color="#fff" />
      </TouchableOpacity>

      {/* Voice Assistant Modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={closeAssistant}
      >
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalContainer}
        >
          <TouchableOpacity 
            style={styles.modalBackdrop} 
            activeOpacity={1} 
            onPress={() => {
              if (state !== 'processing') {
                Keyboard.dismiss();
              }
            }}
          />
          
          <View style={styles.assistantCard}>
            {/* Close Button */}
            <TouchableOpacity 
              style={styles.closeButton}
              onPress={closeAssistant}
              disabled={state === 'processing'}
            >
              <Ionicons name="close" size={24} color="#9ca3af" />
            </TouchableOpacity>

            {/* Animated Icon */}
            <View style={styles.iconContainer}>
              <Animated.View 
                style={[
                  styles.iconPulse,
                  { 
                    backgroundColor: getStateColor() + '20',
                    transform: [{ scale: pulseAnim }]
                  }
                ]}
              />
              <View style={[styles.iconCircle, { backgroundColor: getStateColor() }]}>
                {state === 'processing' ? (
                  <ActivityIndicator color="#fff" size="large" />
                ) : (
                  <Ionicons name={getStateIcon()} size={32} color="#fff" />
                )}
              </View>
            </View>

            {/* Status Message */}
            <Text style={styles.statusText}>{statusMessage}</Text>

            {/* Error Message */}
            {errorMessage ? (
              <View style={styles.errorContainer}>
                <Ionicons name="alert-circle" size={16} color="#ef4444" />
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            {/* Input Section - Only visible when listening or error */}
            {(state === 'listening' || state === 'error') && (
              <View style={styles.inputSection}>
                <TextInput
                  ref={inputRef}
                  style={styles.textInput}
                  placeholder="Type your command..."
                  placeholderTextColor="#9ca3af"
                  value={inputText}
                  onChangeText={setInputText}
                  onSubmitEditing={processCommand}
                  returnKeyType="send"
                  multiline={false}
                  autoFocus={true}
                />
                
                <TouchableOpacity 
                  style={[
                    styles.sendButton,
                    !inputText.trim() && styles.sendButtonDisabled
                  ]}
                  onPress={processCommand}
                  disabled={!inputText.trim()}
                >
                  <Ionicons 
                    name="send" 
                    size={20} 
                    color={inputText.trim() ? '#fff' : '#9ca3af'} 
                  />
                </TouchableOpacity>
              </View>
            )}

            {/* Example Commands - Only when listening */}
            {state === 'listening' && !inputText && (
              <View style={styles.examplesContainer}>
                <Text style={styles.examplesTitle}>Try saying:</Text>
                {getPlaceholderExamples().slice(0, 3).map((example, index) => (
                  <TouchableOpacity 
                    key={index}
                    style={styles.exampleChip}
                    onPress={() => setInputText(example.replace(/"/g, ''))}
                  >
                    <Text style={styles.exampleText}>{example}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Retry Button - Only when error */}
            {state === 'error' && (
              <TouchableOpacity 
                style={styles.retryButton}
                onPress={() => {
                  setState('listening');
                  setErrorMessage('');
                }}
              >
                <Ionicons name="refresh" size={18} color="#6366f1" />
                <Text style={styles.retryText}>Try Again</Text>
              </TouchableOpacity>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  voiceButton: {
    backgroundColor: '#ef4444',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  assistantCard: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 20,
    paddingHorizontal: 24,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
    minHeight: 350,
    alignItems: 'center',
  },
  closeButton: {
    position: 'absolute',
    top: 16,
    right: 16,
    padding: 8,
    zIndex: 10,
  },
  iconContainer: {
    marginTop: 20,
    marginBottom: 20,
    alignItems: 'center',
    justifyContent: 'center',
    width: 100,
    height: 100,
  },
  iconPulse: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#111827',
    textAlign: 'center',
    marginBottom: 16,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fef2f2',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 14,
    flex: 1,
  },
  inputSection: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f3f4f6',
    borderRadius: 12,
    paddingHorizontal: 16,
    marginBottom: 20,
    width: '100%',
    gap: 12,
  },
  textInput: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 16,
    color: '#111827',
  },
  sendButton: {
    backgroundColor: '#6366f1',
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: '#e5e7eb',
  },
  examplesContainer: {
    width: '100%',
    alignItems: 'flex-start',
  },
  examplesTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
    marginBottom: 12,
  },
  exampleChip: {
    backgroundColor: '#f3f4f6',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    marginBottom: 8,
    width: '100%',
  },
  exampleText: {
    fontSize: 14,
    color: '#4b5563',
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#6366f1',
  },
  retryText: {
    color: '#6366f1',
    fontSize: 14,
    fontWeight: '600',
  },
});
