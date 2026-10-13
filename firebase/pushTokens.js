import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './config';

const tokenKey = (userId) => `fixdesk.pushToken.${userId}`;
const tokenDocumentId = (token) => encodeURIComponent(token);

export const registerPushToken = async (userId) => {
  if (!userId || Platform.OS === 'web') return null;

  try {
    if (Platform.OS === 'android') {
      try {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'FixDesk updates',
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      } catch (channelError) {
        if (__DEV__) console.warn('Could not set notification channel:', channelError?.message);
      }
    }

    const current = await Notifications.getPermissionsAsync().catch(() => ({ granted: false }));
    const permission = current.granted ? current : await Notifications.requestPermissionsAsync().catch(() => ({ granted: false }));
    if (!permission.granted) return null;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    if (!projectId) {
      if (__DEV__) console.warn('Push registration skipped: No EAS projectId configured.');
      return null;
    }

    const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId }).catch((tokenError) => {
      // In Expo Go on Android, push notifications are not supported by Expo and throw an error.
      // We safely catch this so it does not crash or break the app.
      if (__DEV__) console.warn('Expo push token not available in this environment:', tokenError?.message);
      return null;
    });

    if (!tokenResult?.data) return null;

    const token = tokenResult.data;
    const id = tokenDocumentId(token);
    const previousId = await AsyncStorage.getItem(tokenKey(userId)).catch(() => null);

    await setDoc(doc(db, 'users', userId, 'pushTokens', id), {
      token,
      platform: Platform.OS,
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    if (previousId && previousId !== id) {
      await deleteDoc(doc(db, 'users', userId, 'pushTokens', previousId)).catch(() => {});
    }

    await AsyncStorage.setItem(tokenKey(userId), id).catch(() => {});
    return token;
  } catch (err) {
    if (__DEV__) console.warn('Push token registration safely ignored:', err?.message);
    return null;
  }
};

export const removePushToken = async (userId) => {
  if (!userId || Platform.OS === 'web') return;
  try {
    const id = await AsyncStorage.getItem(tokenKey(userId)).catch(() => null);
    if (!id) return;
    await deleteDoc(doc(db, 'users', userId, 'pushTokens', id)).catch(() => {});
    await AsyncStorage.removeItem(tokenKey(userId)).catch(() => {});
  } catch (err) {
    if (__DEV__) console.warn('Push token removal safely ignored:', err?.message);
  }
};
