import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  Modal, 
  ActivityIndicator,
  Platform,
  Animated,
  Easing
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { 
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from 'expo-speech-recognition';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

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
  | 'idle'           // Not active
  | 'requesting'     // Requesting mic permission
  | 'listening'      // Actively listening
  | 'thinking'       // Processing command
  | 'confirming'     // Confirming the action
  | 'executing'      // Executing action
  | 'success'        // Done!
  | 'error';         // Error state

export default function VoiceAssistant({ onActionComplete, buttonSize = 64 }: VoiceAssistantProps) {
  const [phase, setPhase] = useState<AssistantPhase>('idle');
  const [modalVisible, setModalVisible] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [assistantMessage, setAssistantMessage] = useState('');
  const [parsedAction, setParsedAction] = useState<AssistantAction | null>(null);
  const [isRecognizing, setIsRecognizing] = useState(false);
  
  // Animations
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const waveAnim1 = useRef(new Animated.Value(0.3)).current;
  const waveAnim2 = useRef(new Animated.Value(0.3)).current;
  const waveAnim3 = useRef(new Animated.Value(0.3)).current;

  // Speech recognition event handlers
  useSpeechRecognitionEvent("start", () => {
    console.log("Speech recognition started");
    setIsRecognizing(true);
    setPhase('listening');
    setAssistantMessage("I'm listening...");
  });

  useSpeechRecognitionEvent("end", () => {
    console.log("Speech recognition ended");
    setIsRecognizing(false);
    
    // Process the transcript if we have one
    if (transcript.trim()) {
      processCommand(transcript.trim());
    } else if (interimTranscript.trim()) {
      processCommand(interimTranscript.trim());
    }
  });

  useSpeechRecognitionEvent("result", (event) => {
    const results = event.results;
    if (results && results.length > 0) {
      const latestResult = results[results.length - 1];
      if (latestResult && latestResult.length > 0) {
        const text = latestResult[0].transcript;
        if (event.isFinal) {
          setTranscript(text);
          setInterimTranscript('');
        } else {
          setInterimTranscript(text);
        }
      }
    }
  });

  useSpeechRecognitionEvent("error", (event) => {
    console.error("Speech recognition error:", event.error);
    setIsRecognizing(false);
    
    if (event.error === 'no-speech') {
      setPhase('error');
      setAssistantMessage("I didn't hear anything. Please tap and try again.");
    } else if (event.error === 'not-allowed') {
      setPhase('error');
      setAssistantMessage("Microphone access denied. Please enable it in settings.");
    } else {
      setPhase('error');
      setAssistantMessage("Something went wrong. Please try again.");
    }
  });

  // Pulse animation for listening
  useEffect(() => {
    if (phase === 'listening') {
      // Sound wave animation
      const animateWaves = () => {
        Animated.loop(
          Animated.sequence([
            Animated.parallel([
              Animated.timing(waveAnim1, { toValue: 1, duration: 300, useNativeDriver: true }),
              Animated.timing(waveAnim2, { toValue: 0.6, duration: 300, useNativeDriver: true, delay: 100 }),
              Animated.timing(waveAnim3, { toValue: 0.8, duration: 300, useNativeDriver: true, delay: 200 }),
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
        ).start();
      };
      
      animateWaves();
      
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
        waveAnim1.setValue(0.3);
        waveAnim2.setValue(0.3);
        waveAnim3.setValue(0.3);
      };
    }
    pulseAnim.setValue(1);
  }, [phase]);

  const startListening = async () => {
    try {
      // Request permission
      const { granted } = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      
      if (!granted) {
        setPhase('error');
        setAssistantMessage("Microphone permission is required for voice commands.");
        return;
      }

      // Reset state
      setTranscript('');
      setInterimTranscript('');
      setParsedAction(null);
      setPhase('requesting');
      setAssistantMessage("Activating microphone...");

      // Start recognition
      ExpoSpeechRecognitionModule.start({
        lang: "en-US",
        interimResults: true,
        maxAlternatives: 1,
        continuous: false,
        requiresOnDeviceRecognition: false,
        addsPunctuation: true,
      });

    } catch (error) {
      console.error("Failed to start speech recognition:", error);
      setPhase('error');
      setAssistantMessage("Could not start voice recognition. Please try again.");
    }
  };

  const stopListening = () => {
    if (isRecognizing) {
      ExpoSpeechRecognitionModule.stop();
    }
  };

  const openAssistant = async () => {
    setModalVisible(true);
    setPhase('requesting');
    setAssistantMessage("Starting...");
    
    // Small delay to ensure modal is visible before starting
    setTimeout(() => {
      startListening();
    }, 300);
  };

  const closeAssistant = () => {
    stopListening();
    setPhase('idle');
    setModalVisible(false);
    setTranscript('');
    setInterimTranscript('');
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
        setAssistantMessage("Please log in first to use voice commands.");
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

      // High confidence - auto execute
      if (parsed.confidence > 0.85) {
        setPhase('executing');
        setAssistantMessage(confirmMessage);
        
        setTimeout(async () => {
          await executeAction(parsed);
        }, 1200);
      } else {
        // Lower confidence - ask for confirmation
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
      } else if (action.intent === 'schedule_meeting' || action.type === 'meeting') {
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
      } else if (action.intent === 'set_reminder' || action.type === 'reminder') {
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
      } else if (action.intent === 'add_task' || action.type === 'task') {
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
      }

      setPhase('success');
      setAssistantMessage(generateSuccessMessage(action));
      
      onActionComplete(action);
      
      setTimeout(() => {
        closeAssistant();
      }, 2000);

    } catch (error) {
      console.error('Execute error:', error);
      setPhase('error');
      setAssistantMessage("Failed to complete the action. Please try again.");
    }
  };

  const generateSuccessMessage = (action: AssistantAction): string => {
    switch (action.intent) {
      case 'add_expense': return `✓ Expense of $${action.amount?.toLocaleString()} recorded!`;
      case 'add_income': return `✓ Income of $${action.amount?.toLocaleString()} logged!`;
      case 'schedule_meeting': return `✓ Meeting scheduled successfully!`;
      case 'set_reminder': return `✓ Reminder set!`;
      case 'add_task': return `✓ Task created!`;
      case 'add_client': return `✓ ${action.client_name} added!`;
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
    startListening();
  };

  const getPhaseColor = () => {
    switch (phase) {
      case 'listening': return '#ef4444';
      case 'thinking': return '#6366f1';
      case 'confirming': return '#f59e0b';
      case 'executing': return '#3b82f6';
      case 'success': return '#10b981';
      case 'error': return '#ef4444';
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

            {/* Assistant Avatar with Animation */}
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
                {phase === 'thinking' || phase === 'executing' || phase === 'requesting' ? (
                  <ActivityIndicator color="#fff" size="large" />
                ) : (
                  <Ionicons name={getPhaseIcon()} size={40} color="#fff" />
                )}
              </View>
              
              {/* Sound Waves - Only during listening */}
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

            {/* Assistant Title */}
            <Text style={styles.assistantTitle}>FounderTrack Assistant</Text>

            {/* Main Message */}
            <Text style={styles.assistantMessage}>{assistantMessage}</Text>

            {/* Live Transcript - Show what's being heard */}
            {(phase === 'listening' || phase === 'thinking') && displayedTranscript ? (
              <View style={styles.transcriptBox}>
                <Text style={styles.transcriptLabel}>I heard:</Text>
                <Text style={styles.transcriptText}>"{displayedTranscript}"</Text>
              </View>
            ) : null}

            {/* Confirmation Buttons */}
            {phase === 'confirming' && (
              <View style={styles.actionButtons}>
                <TouchableOpacity style={styles.retryBtn} onPress={handleRetry}>
                  <Ionicons name="refresh" size={20} color="#6b7280" />
                  <Text style={styles.retryBtnText}>Try Again</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirm}>
                  <Ionicons name="checkmark" size={20} color="#fff" />
                  <Text style={styles.confirmBtnText}>Yes, do it!</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Error/Retry State */}
            {phase === 'error' && (
              <View style={styles.actionButtons}>
                <TouchableOpacity style={styles.retryBtn} onPress={handleRetry}>
                  <Ionicons name="mic" size={20} color="#6366f1" />
                  <Text style={[styles.retryBtnText, { color: '#6366f1' }]}>Try Again</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Listening Tap-to-Stop Hint */}
            {phase === 'listening' && (
              <TouchableOpacity style={styles.stopHint} onPress={stopListening}>
                <Text style={styles.stopHintText}>Tap when done speaking</Text>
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
    minHeight: 380,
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
  stopHint: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 20,
    backgroundColor: '#fef2f2',
    marginTop: 8,
  },
  stopHintText: {
    color: '#ef4444',
    fontSize: 14,
    fontWeight: '600',
  },
});
