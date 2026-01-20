import React, { useState, useRef, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  Modal, 
  ActivityIndicator,
  Platform,
  Animated,
  Easing,
  TextInput,
  Keyboard,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ReminderService from '../services/ReminderService';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

// Check if we're on web and have Web Speech API
const isWeb = Platform.OS === 'web';
const hasWebSpeech = isWeb && typeof window !== 'undefined' && 
  ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

interface VoiceAssistantProps {
  onActionComplete: (action: AssistantAction) => void;
  buttonSize?: number;
}

export interface AssistantAction {
  intent: string;
  type: string;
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

type AssistantPhase = 
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'confirming'
  | 'executing'
  | 'success'
  | 'error'
  | 'fallback'; // Text input fallback

export default function VoiceAssistant({ onActionComplete, buttonSize = 64 }: VoiceAssistantProps) {
  const [phase, setPhase] = useState<AssistantPhase>('idle');
  const [modalVisible, setModalVisible] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [assistantMessage, setAssistantMessage] = useState('');
  const [parsedAction, setParsedAction] = useState<AssistantAction | null>(null);
  const [fallbackInput, setFallbackInput] = useState('');
  
  // Web Speech Recognition instance
  const recognitionRef = useRef<any>(null);
  
  // Animations
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const waveAnim1 = useRef(new Animated.Value(0.3)).current;
  const waveAnim2 = useRef(new Animated.Value(0.3)).current;
  const waveAnim3 = useRef(new Animated.Value(0.3)).current;
  const inputRef = useRef<TextInput>(null);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {}
      }
    };
  }, []);

  // Animation for listening state
  useEffect(() => {
    if (phase === 'listening') {
      // Sound wave animation
      const animateWaves = Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(waveAnim1, { toValue: 1, duration: 300, useNativeDriver: true }),
            Animated.timing(waveAnim2, { toValue: 0.6, duration: 300, useNativeDriver: true }),
            Animated.timing(waveAnim3, { toValue: 0.8, duration: 300, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(waveAnim1, { toValue: 0.3, duration: 300, useNativeDriver: true }),
            Animated.timing(waveAnim2, { toValue: 1, duration: 300, useNativeDriver: true }),
            Animated.timing(waveAnim3, { toValue: 0.5, duration: 300, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(waveAnim1, { toValue: 0.7, duration: 300, useNativeDriver: true }),
            Animated.timing(waveAnim2, { toValue: 0.4, duration: 300, useNativeDriver: true }),
            Animated.timing(waveAnim3, { toValue: 1, duration: 300, useNativeDriver: true }),
          ]),
        ])
      );
      animateWaves.start();
      
      // Pulse animation
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.15, duration: 500, useNativeDriver: true, easing: Easing.ease }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 500, useNativeDriver: true, easing: Easing.ease }),
        ])
      );
      pulse.start();
      
      return () => {
        pulse.stop();
        animateWaves.stop();
        waveAnim1.setValue(0.3);
        waveAnim2.setValue(0.3);
        waveAnim3.setValue(0.3);
      };
    }
    pulseAnim.setValue(1);
  }, [phase]);

  const startWebSpeechRecognition = () => {
    if (!hasWebSpeech) {
      // Fall back to text input
      setPhase('fallback');
      setAssistantMessage("Voice not available in browser. Type your command:");
      setTimeout(() => inputRef.current?.focus(), 100);
      return;
    }

    try {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const recognition = new SpeechRecognition();
      
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        console.log('Web Speech Recognition started');
        setPhase('listening');
        setAssistantMessage("I'm listening...");
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        let final = '';
        
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            final += result[0].transcript;
          } else {
            interim += result[0].transcript;
          }
        }
        
        if (final) {
          setTranscript(final);
          setInterimTranscript('');
        } else {
          setInterimTranscript(interim);
        }
      };

      recognition.onerror = (event: any) => {
        console.error('Speech recognition error:', event.error);
        
        if (event.error === 'no-speech') {
          setPhase('error');
          setAssistantMessage("I didn't hear anything. Please try again.");
        } else if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setPhase('fallback');
          setAssistantMessage("Microphone blocked. Type your command instead:");
          setTimeout(() => inputRef.current?.focus(), 100);
        } else {
          setPhase('error');
          setAssistantMessage("Something went wrong. Please try again.");
        }
      };

      recognition.onend = () => {
        console.log('Web Speech Recognition ended');
        recognitionRef.current = null;
        
        // Process if we have transcript
        const finalTranscript = transcript || interimTranscript;
        if (finalTranscript.trim() && phase === 'listening') {
          processCommand(finalTranscript.trim());
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      
    } catch (error) {
      console.error('Failed to start Web Speech API:', error);
      setPhase('fallback');
      setAssistantMessage("Voice not supported. Type your command:");
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  const startNativeSpeechRecognition = async () => {
    try {
      // Dynamically import for native only
      const { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } = 
        await import('expo-speech-recognition');
      
      const { granted } = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      
      if (!granted) {
        setPhase('fallback');
        setAssistantMessage("Microphone permission needed. Type your command:");
        setTimeout(() => inputRef.current?.focus(), 100);
        return;
      }

      setPhase('listening');
      setAssistantMessage("I'm listening...");

      ExpoSpeechRecognitionModule.start({
        lang: "en-US",
        interimResults: true,
        maxAlternatives: 1,
        continuous: false,
      });

    } catch (error) {
      console.error('Native speech error:', error);
      setPhase('fallback');
      setAssistantMessage("Voice not available. Type your command:");
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
    
    // Process whatever we have
    const finalText = transcript || interimTranscript;
    if (finalText.trim() && phase === 'listening') {
      processCommand(finalText.trim());
    }
  };

  const openAssistant = async () => {
    // Reset state
    setTranscript('');
    setInterimTranscript('');
    setFallbackInput('');
    setParsedAction(null);
    setModalVisible(true);
    setAssistantMessage("Starting...");

    // Small delay for modal animation
    setTimeout(() => {
      if (isWeb) {
        startWebSpeechRecognition();
      } else {
        startNativeSpeechRecognition();
      }
    }, 300);
  };

  const closeAssistant = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
    setPhase('idle');
    setModalVisible(false);
    setTranscript('');
    setInterimTranscript('');
    setFallbackInput('');
    Keyboard.dismiss();
  };

  const handleFallbackSubmit = () => {
    if (fallbackInput.trim()) {
      Keyboard.dismiss();
      processCommand(fallbackInput.trim());
    }
  };

  const processCommand = async (command: string) => {
    if (!command.trim()) {
      setPhase('error');
      setAssistantMessage("I didn't catch that. Please try again.");
      return;
    }

    setPhase('thinking');
    setAssistantMessage(`Understanding: "${command}"`);

    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        setPhase('error');
        setAssistantMessage("Please log in first.");
        return;
      }

      const response = await fetch(`${BACKEND_URL}/api/voice/parse`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: command }),
      });

      if (!response.ok) {
        throw new Error('Failed to process');
      }

      const parsed: AssistantAction = await response.json();
      setParsedAction(parsed);

      const confirmMessage = generateConfirmationMessage(parsed);

      if (parsed.confidence > 0.85) {
        setPhase('executing');
        setAssistantMessage(confirmMessage);
        setTimeout(() => executeAction(parsed), 1200);
      } else {
        setPhase('confirming');
        setAssistantMessage(`${confirmMessage}\n\nIs that correct?`);
      }

    } catch (error) {
      console.error('Process error:', error);
      setPhase('error');
      setAssistantMessage("I couldn't understand that. Please try again.");
    }
  };

  const generateConfirmationMessage = (action: AssistantAction): string => {
    const { intent, amount, category, description, client_name, time, date } = action;
    const taskName = (action as any).task_name || description;
    
    switch (intent) {
      case 'add_expense':
        return `Got it! Adding expense of $${amount?.toLocaleString() || 0}${category ? ` for ${category}` : ''}.`;
      case 'add_income':
        return `Great! Recording $${amount?.toLocaleString() || 0} income${client_name ? ` from ${client_name}` : ''}.`;
      case 'schedule_meeting':
        return `Perfect! Scheduling ${description || 'meeting'}${time ? ` at ${formatTime(time)}` : ''}${date ? ` on ${formatDate(date)}` : ''}.`;
      case 'set_reminder':
        return `Understood! Setting reminder: "${description}"${date ? ` for ${formatDate(date)}` : ''}.`;
      case 'add_task':
        return `On it! Creating task: "${description}".`;
      case 'add_client':
        return `Sure! Adding ${client_name} to your clients.`;
      case 'complete_task':
        return `Marking "${taskName}" as complete.`;
      case 'delete_task':
        return `Deleting task "${taskName}".`;
      default:
        return `Processing: ${description || 'your request'}`;
    }
  };

  const formatTime = (time: string): string => {
    const [hours, minutes] = time.split(':').map(Number);
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const displayHour = hours % 12 || 12;
    return `${displayHour}:${(minutes || 0).toString().padStart(2, '0')} ${ampm}`;
  };

  const formatDate = (date: string): string => {
    const today = new Date().toISOString().split('T')[0];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
    if (date === today) return 'today';
    if (date === tomorrow) return 'tomorrow';
    return new Date(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const executeAction = async (action: AssistantAction) => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      const taskName = (action as any).task_name || action.description;
      
      if (action.intent === 'add_income' || action.type === 'income') {
        const params = new URLSearchParams({
          amount: (action.amount || 0).toString(),
          category: action.category || 'Other',
          note: action.description || '',
        });
        await fetch(`${BACKEND_URL}/api/income?${params.toString()}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      } else if (action.intent === 'add_expense' || action.type === 'expense') {
        const params = new URLSearchParams({
          amount: (action.amount || 0).toString(),
          category: action.category || 'Other',
          note: action.description || '',
        });
        await fetch(`${BACKEND_URL}/api/expenses?${params.toString()}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      } else if (action.intent === 'schedule_meeting') {
        await fetch(`${BACKEND_URL}/api/meetings`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: action.description || 'Meeting',
            date: action.date || new Date().toISOString().split('T')[0],
            time: action.time,
            participants: action.client_name,
          })
        });
        
        // Also schedule a reminder alarm for the meeting
        if (action.time) {
          try {
            await ReminderService.scheduleReminder({
              title: `Meeting: ${action.description || 'Scheduled meeting'}`,
              description: action.client_name ? `With ${action.client_name}` : undefined,
              date: action.date || new Date().toISOString().split('T')[0],
              time: action.time,
              priority: 'high',
              status: 'active',
            });
          } catch (e) {
            console.log('Could not schedule meeting alarm:', e);
          }
        }
      } else if (action.intent === 'set_reminder') {
        // Use ReminderService to create and schedule the reminder with alarm
        const reminderResult = await ReminderService.createReminderFromVoice({
          title: action.description || 'Reminder',
          description: action.description,
          date: action.date || new Date().toISOString().split('T')[0],
          time: action.time || '09:00',
          priority: action.priority || 'medium',
          recurring: (action as any).recurring || 'none',
        });
        
        if (!reminderResult.success) {
          // Fallback: just save to backend without alarm
          await fetch(`${BACKEND_URL}/api/reminders`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: action.description || 'Reminder',
              date: action.date || new Date().toISOString().split('T')[0],
              time: action.time,
              priority: action.priority || 'medium',
            })
          });
          
          // Show a note that alarm won't ring (web or permission denied)
          if (Platform.OS === 'web') {
            setTimeout(() => {
              Alert.alert(
                '📝 Reminder Saved',
                'Note: Browser notifications may be limited. For full alarm functionality, use the mobile app.',
                [{ text: 'OK' }]
              );
            }, 2500);
          }
        }
      } else if (action.intent === 'add_task') {
        const params = new URLSearchParams({
          title: action.description || 'New Task',
          priority: action.priority || 'medium',
        });
        await fetch(`${BACKEND_URL}/api/tasks?${params.toString()}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      } else if (action.intent === 'add_client' && action.client_name) {
        const params = new URLSearchParams({
          name: action.client_name,
          payment_status: 'pending',
        });
        await fetch(`${BACKEND_URL}/api/clients?${params.toString()}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      } else if (action.intent === 'complete_task') {
        // Complete a task by name
        const params = new URLSearchParams({ title: taskName || '' });
        const response = await fetch(`${BACKEND_URL}/api/tasks/complete?${params.toString()}`, {
          method: 'PUT',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.detail || 'Task not found');
        }
      } else if (action.intent === 'delete_task') {
        // Delete a task by name
        const params = new URLSearchParams({ title: taskName || '' });
        const response = await fetch(`${BACKEND_URL}/api/tasks?${params.toString()}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.detail || 'Task not found');
        }
      }

      setPhase('success');
      setAssistantMessage(generateSuccessMessage(action));
      
      onActionComplete(action);
      
      setTimeout(() => closeAssistant(), 2000);

    } catch (error) {
      console.error('Execute error:', error);
      setPhase('error');
      setAssistantMessage("Failed to complete. Please try again.");
    }
  };

  const generateSuccessMessage = (action: AssistantAction): string => {
    const taskName = (action as any).task_name || action.description;
    switch (action.intent) {
      case 'add_expense': return `✓ Expense of $${action.amount?.toLocaleString()} recorded!`;
      case 'add_income': return `✓ Income of $${action.amount?.toLocaleString()} logged!`;
      case 'schedule_meeting': return `✓ Meeting scheduled!`;
      case 'set_reminder': return `✓ Reminder set!`;
      case 'add_task': return `✓ Task created!`;
      case 'add_client': return `✓ ${action.client_name} added!`;
      case 'complete_task': return `✓ "${taskName}" marked complete!`;
      case 'delete_task': return `✓ "${taskName}" deleted!`;
      default: return `✓ Done!`;
    }
  };

  const handleConfirm = () => {
    if (parsedAction) {
      setPhase('executing');
      setAssistantMessage("On it...");
      setTimeout(() => executeAction(parsedAction), 500);
    }
  };

  const handleRetry = () => {
    setTranscript('');
    setInterimTranscript('');
    setFallbackInput('');
    
    if (isWeb) {
      startWebSpeechRecognition();
    } else {
      startNativeSpeechRecognition();
    }
  };

  const getPhaseColor = () => {
    switch (phase) {
      case 'listening': return '#ef4444';
      case 'thinking': return '#6366f1';
      case 'confirming': return '#f59e0b';
      case 'executing': return '#3b82f6';
      case 'success': return '#10b981';
      case 'error': return '#ef4444';
      case 'fallback': return '#6366f1';
      default: return '#6366f1';
    }
  };

  const getPhaseIcon = () => {
    switch (phase) {
      case 'listening': return 'mic';
      case 'thinking': return 'sync';
      case 'confirming': return 'help-circle';
      case 'executing': return 'rocket';
      case 'success': return 'checkmark-circle';
      case 'error': return 'alert-circle';
      case 'fallback': return 'chatbubble-ellipses';
      default: return 'mic';
    }
  };

  const displayedTranscript = transcript || interimTranscript;

  return (
    <>
      {/* Floating Voice Button */}
      <TouchableOpacity
        style={[styles.voiceButton, { width: buttonSize, height: buttonSize, borderRadius: buttonSize / 2 }]}
        onPress={openAssistant}
        activeOpacity={0.85}
      >
        <Ionicons name="mic" size={buttonSize * 0.45} color="#fff" />
      </TouchableOpacity>

      {/* Assistant Modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={closeAssistant}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.assistantPanel}>
            {/* Close Button */}
            {phase !== 'executing' && (
              <TouchableOpacity style={styles.closeBtn} onPress={closeAssistant}>
                <Ionicons name="close" size={28} color="#9ca3af" />
              </TouchableOpacity>
            )}

            {/* Avatar with Animation */}
            <View style={styles.avatarSection}>
              <Animated.View 
                style={[
                  styles.avatarPulse,
                  { 
                    backgroundColor: getPhaseColor() + '20',
                    transform: [{ scale: pulseAnim }]
                  }
                ]}
              />
              <View style={[styles.avatar, { backgroundColor: getPhaseColor() }]}>
                {phase === 'thinking' || phase === 'executing' ? (
                  <ActivityIndicator color="#fff" size="large" />
                ) : (
                  <Ionicons name={getPhaseIcon()} size={40} color="#fff" />
                )}
              </View>
              
              {/* Sound Waves */}
              {phase === 'listening' && (
                <View style={styles.soundWaves}>
                  <Animated.View style={[styles.soundBar, { transform: [{ scaleY: waveAnim1 }] }]} />
                  <Animated.View style={[styles.soundBar, { transform: [{ scaleY: waveAnim2 }] }]} />
                  <Animated.View style={[styles.soundBar, { transform: [{ scaleY: waveAnim3 }] }]} />
                  <Animated.View style={[styles.soundBar, { transform: [{ scaleY: waveAnim2 }] }]} />
                  <Animated.View style={[styles.soundBar, { transform: [{ scaleY: waveAnim1 }] }]} />
                </View>
              )}
            </View>

            {/* Title */}
            <Text style={styles.assistantTitle}>FounderTrack Assistant</Text>

            {/* Message */}
            <Text style={styles.assistantMessage}>{assistantMessage}</Text>

            {/* Live Transcript */}
            {(phase === 'listening' || phase === 'thinking') && displayedTranscript ? (
              <View style={styles.transcriptBox}>
                <Text style={styles.transcriptLabel}>I heard:</Text>
                <Text style={styles.transcriptText}>"{displayedTranscript}"</Text>
              </View>
            ) : null}

            {/* Fallback Text Input */}
            {phase === 'fallback' && (
              <View style={styles.fallbackContainer}>
                <View style={styles.inputWrapper}>
                  <TextInput
                    ref={inputRef}
                    style={styles.textInput}
                    placeholder='e.g., "Add expense 500 for lunch"'
                    placeholderTextColor="#9ca3af"
                    value={fallbackInput}
                    onChangeText={setFallbackInput}
                    onSubmitEditing={handleFallbackSubmit}
                    returnKeyType="send"
                    autoFocus
                  />
                  <TouchableOpacity 
                    style={[styles.sendBtn, !fallbackInput.trim() && styles.sendBtnDisabled]}
                    onPress={handleFallbackSubmit}
                    disabled={!fallbackInput.trim()}
                  >
                    <Ionicons name="send" size={20} color={fallbackInput.trim() ? '#fff' : '#9ca3af'} />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Confirmation Buttons */}
            {phase === 'confirming' && (
              <View style={styles.actionButtons}>
                <TouchableOpacity style={styles.retryBtn} onPress={handleRetry}>
                  <Ionicons name="refresh" size={20} color="#6b7280" />
                  <Text style={styles.retryBtnText}>Try Again</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirm}>
                  <Ionicons name="checkmark" size={20} color="#fff" />
                  <Text style={styles.confirmBtnText}>Yes!</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Error Retry */}
            {phase === 'error' && (
              <View style={styles.actionButtons}>
                <TouchableOpacity style={styles.retryBtn} onPress={handleRetry}>
                  <Ionicons name="mic" size={20} color="#6366f1" />
                  <Text style={[styles.retryBtnText, { color: '#6366f1' }]}>Try Again</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Stop Listening Button */}
            {phase === 'listening' && (
              <TouchableOpacity style={styles.stopBtn} onPress={stopListening}>
                <Text style={styles.stopBtnText}>Done Speaking</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  voiceButton: {
    backgroundColor: '#6366f1',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 10,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  assistantPanel: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 20,
    paddingHorizontal: 24,
    paddingBottom: Platform.OS === 'ios' ? 48 : 32,
    alignItems: 'center',
    minHeight: 400,
  },
  closeBtn: {
    position: 'absolute',
    top: 16,
    right: 16,
    padding: 8,
    zIndex: 10,
  },
  avatarSection: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    marginBottom: 16,
    height: 120,
  },
  avatarPulse: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 55,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
  },
  soundWaves: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    height: 40,
    gap: 4,
  },
  soundBar: {
    width: 6,
    height: 40,
    backgroundColor: '#ef4444',
    borderRadius: 3,
  },
  assistantTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#9ca3af',
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  assistantMessage: {
    fontSize: 20,
    fontWeight: '600',
    color: '#111827',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 28,
    paddingHorizontal: 16,
  },
  transcriptBox: {
    backgroundColor: '#f3f4f6',
    borderRadius: 12,
    padding: 16,
    width: '100%',
    marginBottom: 20,
  },
  transcriptLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 4,
  },
  transcriptText: {
    fontSize: 18,
    color: '#111827',
    fontWeight: '500',
  },
  fallbackContainer: {
    width: '100%',
    marginBottom: 16,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f3f4f6',
    borderRadius: 16,
    paddingLeft: 16,
    paddingRight: 6,
  },
  textInput: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 16,
    color: '#111827',
  },
  sendBtn: {
    backgroundColor: '#6366f1',
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: '#e5e7eb',
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  retryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#e5e7eb',
  },
  retryBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#6b7280',
  },
  confirmBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#10b981',
  },
  confirmBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  stopBtn: {
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 24,
    backgroundColor: '#fef2f2',
    borderWidth: 2,
    borderColor: '#ef4444',
  },
  stopBtnText: {
    color: '#ef4444',
    fontSize: 16,
    fontWeight: '700',
  },
});
