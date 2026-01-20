import React, { useState, useRef, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  Modal, 
  ActivityIndicator,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Keyboard,
  Easing
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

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
  | 'greeting'       // "Hi! How can I help?"
  | 'listening'      // Waiting for input
  | 'thinking'       // Processing command
  | 'confirming'     // "I understood X, is that right?"
  | 'executing'      // "Got it! Doing X..."
  | 'success'        // "Done! X has been added"
  | 'error';         // "Sorry, I didn't understand"

export default function VoiceAssistant({ onActionComplete, buttonSize = 64 }: VoiceAssistantProps) {
  const [phase, setPhase] = useState<AssistantPhase>('idle');
  const [modalVisible, setModalVisible] = useState(false);
  const [inputText, setInputText] = useState('');
  const [assistantMessage, setAssistantMessage] = useState('');
  const [parsedAction, setParsedAction] = useState<AssistantAction | null>(null);
  
  // Animations
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const waveAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const inputRef = useRef<TextInput>(null);

  // Pulse animation for listening
  useEffect(() => {
    if (phase === 'listening') {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.2, duration: 600, useNativeDriver: true, easing: Easing.ease }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true, easing: Easing.ease }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    } else if (phase === 'thinking') {
      const wave = Animated.loop(
        Animated.sequence([
          Animated.timing(waveAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
          Animated.timing(waveAnim, { toValue: 0, duration: 400, useNativeDriver: true }),
        ])
      );
      wave.start();
      return () => wave.stop();
    }
    pulseAnim.setValue(1);
    waveAnim.setValue(0);
  }, [phase]);

  // Fade in assistant message
  useEffect(() => {
    if (assistantMessage) {
      fadeAnim.setValue(0);
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [assistantMessage]);

  const openAssistant = () => {
    setInputText('');
    setParsedAction(null);
    setModalVisible(true);
    
    // Greeting phase
    setPhase('greeting');
    setAssistantMessage("Hi! I'm your FounderTrack assistant. How can I help you today?");
    
    // Transition to listening after greeting
    setTimeout(() => {
      setPhase('listening');
      setAssistantMessage("I'm listening... Tell me what you'd like to do.");
      setTimeout(() => inputRef.current?.focus(), 100);
    }, 1500);
  };

  const closeAssistant = () => {
    setPhase('idle');
    setModalVisible(false);
    Keyboard.dismiss();
  };

  const processCommand = async () => {
    if (!inputText.trim()) return;
    
    const userCommand = inputText.trim();
    Keyboard.dismiss();
    
    // Thinking phase
    setPhase('thinking');
    setAssistantMessage(`Let me understand: "${userCommand}"`);
    
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        setPhase('error');
        setAssistantMessage("Oops! You need to be logged in. Please sign in and try again.");
        return;
      }

      const response = await fetch(`${BACKEND_URL}/api/voice/parse`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: userCommand }),
      });

      if (!response.ok) {
        throw new Error('Failed to process');
      }

      const parsed: AssistantAction = await response.json();
      setParsedAction(parsed);
      
      // Generate natural confirmation message
      const confirmMessage = generateConfirmationMessage(parsed);
      
      // High confidence (>85%) - auto-execute with confirmation
      if (parsed.confidence > 0.85) {
        setPhase('executing');
        setAssistantMessage(confirmMessage);
        
        // Brief pause to show the message, then execute
        setTimeout(async () => {
          await executeAction(parsed);
        }, 1500);
      } else {
        // Lower confidence - ask for confirmation
        setPhase('confirming');
        setAssistantMessage(`${confirmMessage}\n\nIs that correct?`);
      }

    } catch (error) {
      console.error('Assistant error:', error);
      setPhase('error');
      setAssistantMessage("I'm sorry, I didn't quite understand that. Could you try saying it differently?");
    }
  };

  const generateConfirmationMessage = (action: AssistantAction): string => {
    const { intent, amount, category, description, client_name, time, date, priority } = action;
    
    switch (intent) {
      case 'add_expense':
        return `Got it! Adding an expense of $${amount?.toLocaleString()}${category ? ` for ${category}` : ''}.`;
      
      case 'add_income':
        return `Great! Recording income of $${amount?.toLocaleString()}${client_name ? ` from ${client_name}` : ''}.`;
      
      case 'schedule_meeting':
        const timeStr = time ? ` at ${formatTime(time)}` : '';
        const dateStr = date ? ` on ${formatDate(date)}` : ' for today';
        return `Perfect! Scheduling ${description || 'a meeting'}${timeStr}${dateStr}.`;
      
      case 'set_reminder':
        const reminderTime = time ? ` at ${formatTime(time)}` : '';
        const reminderDate = date ? ` on ${formatDate(date)}` : '';
        return `Understood! I'll remind you to "${description}"${reminderDate}${reminderTime}.`;
      
      case 'add_task':
        return `On it! Creating a task: "${description}"${priority ? ` with ${priority} priority` : ''}.`;
      
      case 'add_client':
        return `Sure! Adding ${client_name} to your client list.`;
      
      case 'send_email':
        return `I'll help you prepare an email${client_name ? ` to ${client_name}` : ''}${action.email_subject ? ` about "${action.email_subject}"` : ''}.`;
      
      default:
        return `I understood: ${description || 'your request'}`;
    }
  };

  const formatTime = (time: string): string => {
    const [hours, minutes] = time.split(':').map(Number);
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const displayHour = hours % 12 || 12;
    return `${displayHour}:${minutes.toString().padStart(2, '0')} ${ampm}`;
  };

  const formatDate = (date: string): string => {
    const today = new Date().toISOString().split('T')[0];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
    
    if (date === today) return 'today';
    if (date === tomorrow) return 'tomorrow';
    
    const d = new Date(date);
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const executeAction = async (action: AssistantAction) => {
    try {
      const token = await AsyncStorage.getItem('session_token');
      
      // Execute based on intent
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
          headers: { 
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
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
          headers: { 
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            title: action.description || 'Reminder',
            date: action.date || new Date().toISOString().split('T')[0],
            time: action.time,
            priority: action.priority || 'medium',
            recurring: action.recurring || false,
          })
        });
        
      } else if (action.intent === 'add_task' || action.type === 'task') {
        const params = new URLSearchParams({
          title: action.description || 'New Task',
          priority: action.priority || 'medium',
        });
        if (action.date) params.append('deadline', action.date);
        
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

      // Success!
      setPhase('success');
      setAssistantMessage(generateSuccessMessage(action));
      
      // Notify parent and close after delay
      onActionComplete(action);
      setTimeout(() => {
        closeAssistant();
      }, 2500);

    } catch (error) {
      console.error('Execute error:', error);
      setPhase('error');
      setAssistantMessage("I ran into a problem saving that. Please try again.");
    }
  };

  const generateSuccessMessage = (action: AssistantAction): string => {
    switch (action.intent) {
      case 'add_expense':
        return `✓ Done! $${action.amount?.toLocaleString()} expense has been recorded.`;
      case 'add_income':
        return `✓ Excellent! $${action.amount?.toLocaleString()} income has been logged.`;
      case 'schedule_meeting':
        return `✓ Your meeting has been scheduled. I'll make sure you don't forget!`;
      case 'set_reminder':
        return `✓ Reminder set! I'll make sure to remind you.`;
      case 'add_task':
        return `✓ Task created! You've got this.`;
      case 'add_client':
        return `✓ ${action.client_name} has been added to your clients.`;
      default:
        return `✓ All done!`;
    }
  };

  const handleConfirm = () => {
    if (parsedAction) {
      setPhase('executing');
      setAssistantMessage(generateConfirmationMessage(parsedAction).replace('Got it!', 'On it!'));
      setTimeout(() => executeAction(parsedAction), 800);
    }
  };

  const handleRetry = () => {
    setPhase('listening');
    setAssistantMessage("No problem! Let's try again. What would you like to do?");
    setInputText('');
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const getPhaseIcon = () => {
    switch (phase) {
      case 'greeting': return 'happy';
      case 'listening': return 'mic';
      case 'thinking': return 'sync';
      case 'confirming': return 'help-circle';
      case 'executing': return 'rocket';
      case 'success': return 'checkmark-circle';
      case 'error': return 'alert-circle';
      default: return 'mic';
    }
  };

  const getPhaseColor = () => {
    switch (phase) {
      case 'greeting': return '#8b5cf6';
      case 'listening': return '#ef4444';
      case 'thinking': return '#6366f1';
      case 'confirming': return '#f59e0b';
      case 'executing': return '#3b82f6';
      case 'success': return '#10b981';
      case 'error': return '#ef4444';
      default: return '#6366f1';
    }
  };

  const quickCommands = [
    { text: "Add expense 500 for lunch", icon: "remove-circle" },
    { text: "Log income 2000 from client", icon: "add-circle" },
    { text: "Schedule meeting at 3 PM", icon: "calendar" },
  ];

  return (
    <>
      {/* Floating Assistant Button */}
      <TouchableOpacity
        style={[styles.assistantButton, { width: buttonSize, height: buttonSize, borderRadius: buttonSize / 2 }]}
        onPress={openAssistant}
        activeOpacity={0.85}
      >
        <View style={styles.assistantButtonInner}>
          <Ionicons name="mic" size={buttonSize * 0.45} color="#fff" />
        </View>
      </TouchableOpacity>

      {/* Assistant Modal */}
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
            style={styles.backdrop} 
            activeOpacity={1} 
            onPress={() => phase !== 'thinking' && phase !== 'executing' && Keyboard.dismiss()}
          />
          
          <View style={styles.assistantPanel}>
            {/* Close button */}
            {phase !== 'executing' && (
              <TouchableOpacity style={styles.closeBtn} onPress={closeAssistant}>
                <Ionicons name="close" size={24} color="#9ca3af" />
              </TouchableOpacity>
            )}

            {/* Assistant Avatar */}
            <View style={styles.avatarContainer}>
              <Animated.View 
                style={[
                  styles.avatarPulse,
                  { 
                    backgroundColor: getPhaseColor() + '25',
                    transform: [{ scale: pulseAnim }]
                  }
                ]}
              />
              <View style={[styles.avatar, { backgroundColor: getPhaseColor() }]}>
                {phase === 'thinking' || phase === 'executing' ? (
                  <ActivityIndicator color="#fff" size="large" />
                ) : (
                  <Ionicons name={getPhaseIcon()} size={36} color="#fff" />
                )}
              </View>
            </View>

            {/* Assistant Name */}
            <Text style={styles.assistantName}>FounderTrack Assistant</Text>

            {/* Assistant Message */}
            <Animated.View style={[styles.messageContainer, { opacity: fadeAnim }]}>
              <Text style={styles.assistantMessage}>{assistantMessage}</Text>
            </Animated.View>

            {/* Input Area - Only in listening phase */}
            {phase === 'listening' && (
              <View style={styles.inputArea}>
                <View style={styles.inputWrapper}>
                  <TextInput
                    ref={inputRef}
                    style={styles.textInput}
                    placeholder="Type or say your command..."
                    placeholderTextColor="#9ca3af"
                    value={inputText}
                    onChangeText={setInputText}
                    onSubmitEditing={processCommand}
                    returnKeyType="send"
                    autoFocus
                  />
                  <TouchableOpacity 
                    style={[styles.sendBtn, !inputText.trim() && styles.sendBtnDisabled]}
                    onPress={processCommand}
                    disabled={!inputText.trim()}
                  >
                    <Ionicons name="send" size={20} color={inputText.trim() ? '#fff' : '#9ca3af'} />
                  </TouchableOpacity>
                </View>

                {/* Quick Commands */}
                <View style={styles.quickCommands}>
                  <Text style={styles.quickTitle}>Quick commands:</Text>
                  {quickCommands.map((cmd, idx) => (
                    <TouchableOpacity 
                      key={idx}
                      style={styles.quickChip}
                      onPress={() => setInputText(cmd.text)}
                    >
                      <Ionicons name={cmd.icon as any} size={14} color="#6366f1" />
                      <Text style={styles.quickText}>{cmd.text}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            {/* Confirmation Buttons */}
            {phase === 'confirming' && (
              <View style={styles.confirmButtons}>
                <TouchableOpacity style={styles.noBtn} onPress={handleRetry}>
                  <Text style={styles.noBtnText}>No, try again</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.yesBtn} onPress={handleConfirm}>
                  <Ionicons name="checkmark" size={20} color="#fff" />
                  <Text style={styles.yesBtnText}>Yes, do it!</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Error Retry */}
            {phase === 'error' && (
              <View style={styles.errorActions}>
                <TouchableOpacity style={styles.retryBtn} onPress={handleRetry}>
                  <Ionicons name="refresh" size={18} color="#6366f1" />
                  <Text style={styles.retryBtnText}>Try again</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.cancelBtn} onPress={closeAssistant}>
                  <Text style={styles.cancelBtnText}>Maybe later</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  assistantButton: {
    backgroundColor: '#6366f1',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 10,
  },
  assistantButtonInner: {
    width: '100%',
    height: '100%',
    borderRadius: 100,
    backgroundColor: '#6366f1',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  assistantPanel: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 24,
    paddingHorizontal: 24,
    paddingBottom: Platform.OS === 'ios' ? 44 : 28,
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
  avatarContainer: {
    marginBottom: 16,
    alignItems: 'center',
    justifyContent: 'center',
    width: 100,
    height: 100,
  },
  avatarPulse: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  assistantName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
    marginBottom: 12,
    letterSpacing: 0.5,
  },
  messageContainer: {
    paddingHorizontal: 16,
    marginBottom: 24,
  },
  assistantMessage: {
    fontSize: 18,
    fontWeight: '500',
    color: '#111827',
    textAlign: 'center',
    lineHeight: 26,
  },
  inputArea: {
    width: '100%',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f3f4f6',
    borderRadius: 16,
    paddingLeft: 16,
    paddingRight: 6,
    marginBottom: 16,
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
  quickCommands: {
    width: '100%',
  },
  quickTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#9ca3af',
    marginBottom: 10,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#eef2ff',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    marginBottom: 8,
    gap: 8,
  },
  quickText: {
    fontSize: 14,
    color: '#4338ca',
  },
  confirmButtons: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  noBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#e5e7eb',
    alignItems: 'center',
  },
  noBtnText: {
    color: '#6b7280',
    fontSize: 16,
    fontWeight: '600',
  },
  yesBtn: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  yesBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  errorActions: {
    width: '100%',
    alignItems: 'center',
    gap: 12,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: '#eef2ff',
  },
  retryBtnText: {
    color: '#6366f1',
    fontSize: 16,
    fontWeight: '600',
  },
  cancelBtn: {
    paddingVertical: 8,
  },
  cancelBtnText: {
    color: '#9ca3af',
    fontSize: 14,
  },
});
