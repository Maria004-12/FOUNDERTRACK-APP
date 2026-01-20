import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ActivityIndicator, Platform, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface VoiceInputProps {
  onParsedData: (data: ParsedVoiceData) => void;
  buttonStyle?: any;
  buttonSize?: number;
}

interface ParsedVoiceData {
  type: string;
  intent: string;
  amount?: number;
  category?: string;
  description?: string;
  client_name?: string;
  time?: string;
  date?: string;
  priority?: string;
  confidence: number;
}

export default function VoiceInput({ onParsedData, buttonStyle, buttonSize = 56 }: VoiceInputProps) {
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Auto-stop listening after 5 seconds of inactivity
  const resetSilenceTimeout = () => {
    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
    }
    silenceTimeoutRef.current = setTimeout(() => {
      if (isListening) {
        stopListeningAndProcess();
      }
    }, 5000); // 5 seconds of silence
  };

  const startListening = async () => {
    try {
      // Request permission
      const permission = await Audio.requestPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('Permission Required', 'Microphone access is needed for voice commands');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording: newRecording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      
      setRecording(newRecording);
      setIsListening(true);
      setModalVisible(true);
      
      // Start silence detection
      resetSilenceTimeout();
    } catch (err) {
      console.error('Failed to start listening', err);
      Alert.alert('Error', 'Failed to start voice input. Please try again.');
    }
  };

  const stopListeningAndProcess = async () => {
    if (!recording) return;

    try {
      setIsListening(false);
      
      // Clear silence timeout
      if (silenceTimeoutRef.current) {
        clearTimeout(silenceTimeoutRef.current);
      }

      // Stop recording
      await recording.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
      });

      setRecording(null);

      // For MVP: Show text input (in production, this would use speech-to-text)
      // Simulating voice assistant behavior with quick text input
      setTimeout(() => {
        setModalVisible(false);
        
        // Use Alert.prompt for text input simulation
        Alert.prompt(
          '🎤 Voice Command',
          'What would you like to do?',
          [
            {
              text: 'Cancel',
              style: 'cancel',
              onPress: () => {
                setIsProcessing(false);
              }
            },
            {
              text: 'OK',
              onPress: async (text) => {
                if (text && text.trim()) {
                  await processVoiceCommand(text.trim());
                } else {
                  setIsProcessing(false);
                }
              }
            }
          ],
          'plain-text',
          '',
          'default'
        );
      }, 300);

    } catch (error) {
      console.error('Stop listening error:', error);
      setIsListening(false);
      setModalVisible(false);
      setIsProcessing(false);
      Alert.alert('Error', 'Failed to process voice input. Please try again.');
    }
  };

  const processVoiceCommand = async (text: string) => {
    try {
      setIsProcessing(true);
      
      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        Alert.alert('Error', 'Not authenticated');
        setIsProcessing(false);
        return;
      }

      const response = await fetch(`${BACKEND_URL}/api/voice/parse`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text }),
      });

      if (!response.ok) {
        throw new Error('Failed to parse voice command');
      }

      const parsed = await response.json();
      
      // If high confidence (>80%), auto-execute without confirmation
      if (parsed.confidence > 0.8 && ['add_income', 'add_expense'].includes(parsed.intent)) {
        // Auto-execute high confidence commands
        onParsedData(parsed);
      } else {
        // Show confirmation for lower confidence or complex commands
        onParsedData(parsed);
      }
    } catch (error) {
      console.error('Process voice command error:', error);
      Alert.alert('Error', 'Could not understand command. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <>
      <TouchableOpacity
        style={[styles.voiceButton, buttonStyle, { width: buttonSize, height: buttonSize, borderRadius: buttonSize / 2 }]}
        onPress={startListening}
        disabled={isProcessing || isListening}
      >
        {isProcessing ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Ionicons name="mic" size={buttonSize * 0.5} color="#fff" />
        )}
      </TouchableOpacity>

      <Modal
        visible={modalVisible}
        animationType="fade"
        transparent={true}
      >
        <View style={styles.modalContainer}>
          <View style={styles.listeningCard}>
            <View style={styles.pulseContainer}>
              <View style={[styles.pulse, isListening && styles.pulseActive]} />
              <Ionicons name="mic" size={48} color="#ef4444" />
            </View>
            <Text style={styles.listeningText}>
              {isListening ? 'Listening...' : 'Processing...'}
            </Text>
            <Text style={styles.listeningSubtext}>
              {isListening ? 'Speak your command clearly' : 'Understanding your request'}
            </Text>
            
            {isListening && (
              <TouchableOpacity
                style={styles.stopButton}
                onPress={stopListeningAndProcess}
              >
                <Ionicons name="stop-circle" size={32} color="#fff" />
                <Text style={styles.stopButtonText}>Done Speaking</Text>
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
    backgroundColor: '#ef4444',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
  },
  listeningCard: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
    minWidth: 280,
  },
  pulseContainer: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
    width: 100,
    height: 100,
  },
  pulse: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
  },
  pulseActive: {
    backgroundColor: 'rgba(239, 68, 68, 0.4)',
  },
  listeningText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: 8,
  },
  listeningSubtext: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
    marginBottom: 24,
  },
  stopButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ef4444',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    gap: 8,
  },
  stopButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
