import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

// Configure notifications to show alerts even when app is foregrounded
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    priority: Notifications.AndroidNotificationPriority.MAX,
  }),
});

export interface Reminder {
  id?: string;
  title: string;
  description?: string;
  date: string;  // YYYY-MM-DD
  time: string;  // HH:MM
  priority: 'high' | 'medium' | 'low';
  recurring?: 'daily' | 'weekly' | 'monthly' | 'none';
  recurringDay?: number; // 0-6 for weekly (Sunday=0), 1-31 for monthly
  status: 'active' | 'completed' | 'snoozed';
  notificationId?: string;
  snoozeCount?: number;
}

export interface ScheduleResult {
  success: boolean;
  notificationId?: string;
  error?: string;
}

class ReminderService {
  private static instance: ReminderService;
  
  private constructor() {
    this.setupNotificationListeners();
  }

  static getInstance(): ReminderService {
    if (!ReminderService.instance) {
      ReminderService.instance = new ReminderService();
    }
    return ReminderService.instance;
  }

  // Request permissions
  async requestPermissions(): Promise<boolean> {
    if (!Device.isDevice) {
      console.log('Notifications require a physical device');
      return false;
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.log('Notification permission not granted');
      return false;
    }

    // Setup Android channel for alarms
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('alarms', {
        name: 'Alarms & Reminders',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 250, 500, 250, 500],
        lightColor: '#FF0000',
        sound: 'default',
        enableLights: true,
        enableVibrate: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        bypassDnd: true,
      });
    }

    return true;
  }

  // Setup notification listeners
  private setupNotificationListeners() {
    // Handle notification received while app is foregrounded
    Notifications.addNotificationReceivedListener(notification => {
      console.log('Notification received:', notification);
    });

    // Handle notification response (user tapped on notification)
    Notifications.addNotificationResponseReceivedListener(async response => {
      const { notification, actionIdentifier } = response;
      const data = notification.request.content.data as any;
      
      console.log('Notification response:', actionIdentifier, data);

      if (actionIdentifier === 'snooze') {
        await this.snoozeReminder(data.reminderId, 5); // Snooze for 5 minutes
      } else if (actionIdentifier === 'dismiss' || actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
        await this.dismissReminder(data.reminderId);
      }
    });
  }

  // Schedule a reminder notification
  async scheduleReminder(reminder: Reminder): Promise<ScheduleResult> {
    try {
      const hasPermission = await this.requestPermissions();
      if (!hasPermission) {
        return { success: false, error: 'Notification permission not granted' };
      }

      // Parse date and time
      const [year, month, day] = reminder.date.split('-').map(Number);
      const [hours, minutes] = reminder.time.split(':').map(Number);
      
      const triggerDate = new Date(year, month - 1, day, hours, minutes, 0);
      
      // Don't schedule if time is in the past
      if (triggerDate.getTime() <= Date.now()) {
        // If it's today but past time, schedule for tomorrow
        if (reminder.date === new Date().toISOString().split('T')[0]) {
          triggerDate.setDate(triggerDate.getDate() + 1);
        } else {
          return { success: false, error: 'Cannot schedule reminder in the past' };
        }
      }

      // Cancel existing notification if updating
      if (reminder.notificationId) {
        await Notifications.cancelScheduledNotificationAsync(reminder.notificationId);
      }

      // Define notification actions
      await Notifications.setNotificationCategoryAsync('reminder', [
        {
          identifier: 'snooze',
          buttonTitle: '⏰ Snooze 5min',
          options: { isDestructive: false, isAuthenticationRequired: false },
        },
        {
          identifier: 'dismiss',
          buttonTitle: '✓ Done',
          options: { isDestructive: false, isAuthenticationRequired: false },
        },
      ]);

      // Schedule the notification
      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: `🔔 ${reminder.title}`,
          body: reminder.description || 'Tap to view details',
          sound: true,
          priority: Notifications.AndroidNotificationPriority.MAX,
          vibrate: [0, 500, 250, 500, 250, 500],
          categoryIdentifier: 'reminder',
          data: {
            reminderId: reminder.id,
            title: reminder.title,
            type: 'reminder',
          },
        },
        trigger: {
          date: triggerDate,
          channelId: Platform.OS === 'android' ? 'alarms' : undefined,
        },
      });

      // Schedule recurring reminders
      if (reminder.recurring && reminder.recurring !== 'none') {
        await this.scheduleRecurringReminder(reminder, notificationId);
      }

      return { success: true, notificationId };
    } catch (error) {
      console.error('Schedule reminder error:', error);
      return { success: false, error: String(error) };
    }
  }

  // Schedule recurring reminder
  private async scheduleRecurringReminder(reminder: Reminder, baseNotificationId: string) {
    const [hours, minutes] = reminder.time.split(':').map(Number);
    
    let trigger: any;
    
    switch (reminder.recurring) {
      case 'daily':
        trigger = {
          hour: hours,
          minute: minutes,
          repeats: true,
        };
        break;
      case 'weekly':
        trigger = {
          weekday: reminder.recurringDay || 1, // Default Monday
          hour: hours,
          minute: minutes,
          repeats: true,
        };
        break;
      case 'monthly':
        // For monthly, we'll reschedule after each occurrence
        // Expo doesn't support monthly repeats directly
        break;
    }

    if (trigger && reminder.recurring !== 'monthly') {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `🔔 ${reminder.title} (Recurring)`,
          body: reminder.description || 'Recurring reminder',
          sound: true,
          priority: Notifications.AndroidNotificationPriority.MAX,
          categoryIdentifier: 'reminder',
          data: {
            reminderId: reminder.id,
            title: reminder.title,
            type: 'recurring_reminder',
            recurring: reminder.recurring,
          },
        },
        trigger,
      });
    }
  }

  // Snooze a reminder
  async snoozeReminder(reminderId: string, minutes: number = 5): Promise<void> {
    try {
      const snoozeTime = new Date(Date.now() + minutes * 60 * 1000);
      
      // Get reminder details from storage or backend
      const token = await AsyncStorage.getItem('session_token');
      
      // Schedule snooze notification
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `⏰ Snoozed Reminder`,
          body: `This reminder was snoozed. Tap to view.`,
          sound: true,
          priority: Notifications.AndroidNotificationPriority.MAX,
          categoryIdentifier: 'reminder',
          data: {
            reminderId,
            type: 'snoozed_reminder',
          },
        },
        trigger: {
          date: snoozeTime,
          channelId: Platform.OS === 'android' ? 'alarms' : undefined,
        },
      });

      console.log(`Reminder ${reminderId} snoozed for ${minutes} minutes`);
    } catch (error) {
      console.error('Snooze error:', error);
    }
  }

  // Dismiss/complete a reminder
  async dismissReminder(reminderId: string): Promise<void> {
    try {
      const token = await AsyncStorage.getItem('session_token');
      
      // Update reminder status in backend
      if (token && reminderId) {
        await fetch(`${BACKEND_URL}/api/reminders/${reminderId}?status=completed`, {
          method: 'PUT',
          headers: { 'Authorization': `Bearer ${token}` },
        });
      }
      
      console.log(`Reminder ${reminderId} dismissed`);
    } catch (error) {
      console.error('Dismiss error:', error);
    }
  }

  // Cancel a reminder
  async cancelReminder(notificationId: string): Promise<void> {
    try {
      await Notifications.cancelScheduledNotificationAsync(notificationId);
    } catch (error) {
      console.error('Cancel reminder error:', error);
    }
  }

  // Get all scheduled notifications
  async getScheduledReminders(): Promise<Notifications.NotificationRequest[]> {
    return await Notifications.getAllScheduledNotificationsAsync();
  }

  // Cancel all reminders
  async cancelAllReminders(): Promise<void> {
    await Notifications.cancelAllScheduledNotificationsAsync();
  }

  // Create and schedule reminder from voice command
  async createReminderFromVoice(data: {
    title: string;
    description?: string;
    date: string;
    time: string;
    priority?: string;
    recurring?: string;
  }): Promise<{ success: boolean; reminder?: Reminder; error?: string }> {
    try {
      const token = await AsyncStorage.getItem('session_token');
      if (!token) {
        return { success: false, error: 'Not authenticated' };
      }

      // Save to backend first
      const response = await fetch(`${BACKEND_URL}/api/reminders`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: data.title,
          description: data.description,
          date: data.date,
          time: data.time,
          priority: data.priority || 'medium',
          recurring: data.recurring || 'none',
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to save reminder');
      }

      const result = await response.json();
      const reminder: Reminder = {
        id: result.reminder?.id || Date.now().toString(),
        title: data.title,
        description: data.description,
        date: data.date,
        time: data.time,
        priority: (data.priority as any) || 'medium',
        recurring: (data.recurring as any) || 'none',
        status: 'active',
      };

      // Schedule the notification
      const scheduleResult = await this.scheduleReminder(reminder);
      
      if (scheduleResult.success) {
        reminder.notificationId = scheduleResult.notificationId;
        return { success: true, reminder };
      } else {
        return { success: false, error: scheduleResult.error };
      }
    } catch (error) {
      console.error('Create reminder error:', error);
      return { success: false, error: String(error) };
    }
  }

  // Parse time from natural language
  parseTime(timeStr: string): string | null {
    // Handle formats like "9 AM", "9:30 PM", "21:00"
    const patterns = [
      /(\d{1,2}):(\d{2})\s*(AM|PM)?/i,
      /(\d{1,2})\s*(AM|PM)/i,
    ];

    for (const pattern of patterns) {
      const match = timeStr.match(pattern);
      if (match) {
        let hours = parseInt(match[1]);
        const minutes = match[2] && !match[3] ? 0 : parseInt(match[2]) || 0;
        const period = match[3] || match[2];
        
        if (period && typeof period === 'string') {
          if (period.toUpperCase() === 'PM' && hours !== 12) {
            hours += 12;
          } else if (period.toUpperCase() === 'AM' && hours === 12) {
            hours = 0;
          }
        }
        
        return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
      }
    }
    
    return null;
  }
}

export default ReminderService.getInstance();
