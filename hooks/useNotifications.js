import { useState, useEffect, useCallback } from 'react';
import {
  subscribeNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  clearAllNotifications,
  createNotification,
} from '../firebase/messaging';
import useAuth from './useAuth';

export default function useNotifications() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const userId = user?.uid || null;

  useEffect(() => {
    if (!userId) {
      setNotifications([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    return subscribeNotifications(
      userId,
      (list) => {
        setNotifications(list);
        setLoading(false);
      },
      () => {
        setNotifications([]);
        setLoading(false);
      }
    );
  }, [userId]);

  const markAsRead = useCallback(
    (id) => markNotificationAsRead(id, userId),
    [userId]
  );

  const markAllAsRead = useCallback(
    () => markAllNotificationsAsRead(userId),
    [userId]
  );

  const clearAll = useCallback(
    () => clearAllNotifications(userId),
    [userId]
  );

  const notify = useCallback(
    (data) => createNotification({ userId, ...data }),
    [userId]
  );

  const unreadCount = notifications.filter((item) => item.unread).length;

  return {
    notifications,
    loading,
    unreadCount,
    markAsRead,
    markAllAsRead,
    clearAll,
    notify,
  };
}
