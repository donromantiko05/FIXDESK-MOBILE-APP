import { View, StyleSheet, Platform } from 'react-native';
import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { useCallback, useEffect, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { auth } from './firebase/config';
import { registerPushToken, removePushToken } from './firebase/pushTokens';
import { UserPreferencesProvider } from './hooks/useUserPreferences';
import useUserPreferences from './hooks/useUserPreferences';
import useTheme, { ThemeProvider } from './contexts/ThemeContext';
import StackNavigator from './navigation/StackNavigator';

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldShowAlert: true,
    }),
  });
} catch (e) {
  if (__DEV__) console.warn('Notification handler setup skipped:', e?.message);
}

function PushRegistration() {
  const { preferences } = useUserPreferences();

  useEffect(() => {
    let previousUserId = null;
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const nextUserId = user?.uid || null;
      if (previousUserId && previousUserId !== nextUserId) {
        await removePushToken(previousUserId).catch(() => {});
      }
      previousUserId = nextUserId;
      if (active && nextUserId && preferences?.pushNotifications) {
        registerPushToken(nextUserId).catch((error) => {
          if (__DEV__) console.warn('Push token registration failed:', error?.message);
        });
      } else if (active && nextUserId) {
        removePushToken(nextUserId).catch((error) => {
          if (__DEV__) console.warn('Push token removal failed:', error?.message);
        });
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [preferences?.pushNotifications]);

  return null;
}

function AppNavigation() {
  const { navigationTheme, isDark, colors: themeColors } = useTheme();
  const navigationRef = useNavigationContainerRef();
  const pendingTicketId = useRef(null);
  const handledResponseId = useRef(null);

  const openTicketFromNotification = useCallback((response) => {
    const responseId = response?.notification?.request?.identifier;
    if (responseId && handledResponseId.current === responseId) return;
    const data = response?.notification?.request?.content?.data;
    const ticketId = data?.ticketId || data?.ticketCode;
    if (!ticketId) return;
    handledResponseId.current = responseId || ticketId;
    try {
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
    } catch (e) {}
    if (!navigationRef.isReady()) {
      pendingTicketId.current = ticketId;
      return;
    }
    navigationRef.navigate('Details', { id: ticketId });
  }, [navigationRef]);

  useEffect(() => {
    let subscription;
    try {
      subscription = Notifications.addNotificationResponseReceivedListener(openTicketFromNotification);
    } catch (e) {
      if (__DEV__) console.warn('Notification listener setup skipped:', e?.message);
    }
    try {
      Notifications.getLastNotificationResponseAsync().then(openTicketFromNotification).catch(() => {});
    } catch (e) {}
    return () => {
      try {
        subscription?.remove?.();
      } catch (e) {}
    };
  }, [openTicketFromNotification]);

  const handleNavigationReady = () => {
    if (pendingTicketId.current) {
      navigationRef.navigate('Details', { id: pendingTicketId.current });
      pendingTicketId.current = null;
    }
  };

  return (
    <View style={[styles.rootContainer, Platform.OS === 'web' && styles.webRoot]}>
      <View style={[styles.appFrame, Platform.OS === 'web' && styles.webAppFrame, { backgroundColor: themeColors.background }]}>
        <NavigationContainer ref={navigationRef} theme={navigationTheme} onReady={handleNavigationReady}>
          <StatusBar style={isDark ? 'light' : 'dark'} />
          <PushRegistration />
          <StackNavigator />
        </NavigationContainer>
      </View>
    </View>
  );
}

export default function App() {
  return (
    <UserPreferencesProvider>
      <ThemeProvider>
        <AppNavigation />
      </ThemeProvider>
    </UserPreferencesProvider>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  webRoot: {
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? { height: '100vh', width: '100vw', overflow: 'hidden' } : {}),
  },
  appFrame: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  webAppFrame: {
    maxWidth: 720,
    width: '100%',
    height: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 10,
  },
});
