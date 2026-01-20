import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ActivityIndicator, Platform, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as Speech from 'expo-speech';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface VoiceInputProps {
  onParsedData: (data: ParsedVoiceData) => void;
  buttonStyle?: any;
  buttonSize?: number;
}

interface ParsedVoiceData {
  type: string;
  amount?: number;
  category?: string;
  description?: string;
  client_name?: string;
  date?: string;
  confidence: number;
}

export default function VoiceInput({ onParsedData, buttonStyle, buttonSize = 56 }: VoiceInputProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [transcribedText, setTranscribedText] = useState('');

  const startRecording = async () => {
    try {
      // Request permission
      const permission = await Audio.requestPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('Permission Denied', 'Microphone permission is required for voice input');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      
      setRecording(recording);
      setIsRecording(true);
      setModalVisible(true);
    } catch (err) {
      console.error('Failed to start recording', err);
      Alert.alert('Error', 'Failed to start recording');
    }
  };

  const stopRecording = async () => {
    if (!recording) return;

    try {
      setIsRecording(false);
      await recording.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
      });

      setRecording(null);
      
      // For MVP: Show text input prompt immediately after recording
      setTimeout(() => {
        Alert.prompt(
          '🎤 Voice Command',
          'Type your command (e.g., "Add expense 5000 for marketing"):',
          [
            {
              text: 'Cancel',
              style: 'cancel',
              onPress: () => setModalVisible(false)
            },
            {
              text: 'Process',
              onPress: (text) => {
                if (text && text.trim()) {
                  processVoiceInput(text);
                } else {
                  Alert.alert('Error', 'Please enter a command');
                  setModalVisible(false);
                }
              }
            }
          ],
          'plain-text',
          '',
          'default'
        );
      }, 500);

    } catch (error) {
      console.error('Failed to stop recording', error);
      setModalVisible(false);
      Alert.alert('Error', 'Failed to stop recording. Please try again.');
    }
  };

  const processVoiceInput = async (text: string) => {
    try {
      setIsProcessing(true);
      setTranscribedText(text);
      
      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        Alert.alert('Error', 'Not authenticated');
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
        throw new Error('Failed to parse voice input');
      }

      const parsed = await response.json();
      
      // Show confirmation with parsed data
      onParsedData(parsed);
    } catch (error) {
      console.error('Process voice input error:', error);
      Alert.alert('Error', 'Failed to process voice input');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <>
      <TouchableOpacity
        style={[styles.voiceButton, buttonStyle, { width: buttonSize, height: buttonSize, borderRadius: buttonSize / 2 }]}
        onPress={startRecording}
        disabled={isProcessing}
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
        onRequestClose={() => {
          if (isRecording) {
            stopRecording();
          }
        }}
      >
        <View style={styles.modalContainer}>
          <View style={styles.recordingCard}>
            <View style={styles.pulseContainer}>
              <View style={[styles.pulse, isRecording && styles.pulseActive]} />
              <Ionicons name="mic" size={48} color="#ef4444" />
            </View>
            <Text style={styles.recordingText}>Listening...</Text>
            <Text style={styles.recordingSubtext}>Speak clearly about your transaction</Text>
            
            <TouchableOpacity
              style={styles.stopButton}
              onPress={stopRecording}
            >
              <Ionicons name="stop-circle" size={32} color="#fff" />
              <Text style={styles.stopButtonText}>Stop Recording</Text>
            </TouchableOpacity>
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
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  recordingCard: {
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
  },
  pulse: {
    position: 'absolute',
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(239, 68, 68, 0.3)',
  },
  pulseActive: {
    // Animation would go here
    transform: [{ scale: 1.2 }],
  },
  recordingText: {
    fontSize: 20,
    fontWeight: '600',
    color: '#111827',
    marginBottom: 8,
  },
  recordingSubtext: {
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
