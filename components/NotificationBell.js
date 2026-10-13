import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import colors from '../constants/colors';
import useTheme from '../contexts/ThemeContext';
import useNotifications from '../hooks/useNotifications';

/**
 * Facebook-style Notification Bell with Real-Time Unread Badge Counter.
 * - Displays exact unread count: 1, 2, 3... up to '9+' (or 99+).
 * - Hides the badge automatically when unreadCount is 0.
 * - Driven strictly by actual Firestore notification documents.
 */
export default function NotificationBell({
  navigation,
  size = 24,
  color,
  style,
  onPress,
  maxCount = 9,
}) {
  const { colors: themeColors } = useTheme();
  const { unreadCount = 0 } = useNotifications();

  const handlePress = () => {
    if (onPress) {
      onPress();
    } else if (navigation) {
      navigation.navigate('Notifications');
    }
  };

  const badgeText = unreadCount > maxCount ? `${maxCount}+` : String(unreadCount);

  return (
    <TouchableOpacity
      style={[styles.container, style]}
      onPress={handlePress}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`Notifications, ${unreadCount} unread`}
    >
      <Ionicons
        name="notifications-outline"
        size={size}
        color={color || themeColors.textPrimary}
      />
      {unreadCount > 0 && (
        <View
          style={[
            styles.badge,
            { borderColor: themeColors.surface || colors.surface },
          ]}
        >
          <Text style={styles.badgeText}>{badgeText}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.danger || '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 1.5,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
    textAlign: 'center',
  },
});

