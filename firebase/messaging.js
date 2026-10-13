import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './config';

const notificationsRef = collection(db, 'notifications');

// Shared hubs for multi-component subscriptions per user.
// Prevents duplicate Firestore onSnapshot listeners and provides zero-latency cache.
const userNotificationHubs = new Map();

export const subscribeNotifications = (userId, callback, onError = () => {}) => {
  if (!userId) {
    callback([]);
    return () => {};
  }

  let hub = userNotificationHubs.get(userId);
  if (!hub) {
    hub = {
      callbacks: new Set(),
      cache: [],
      unsubscribe: null,
    };
    userNotificationHubs.set(userId, hub);

    const q = query(notificationsRef, where('userId', '==', userId));
    hub.unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((item) => ({ id: item.id, ...item.data() }))
          .sort((a, b) => {
            const timeA = a.createdAt?.toMillis?.() || a.createdAt?.seconds * 1000 || 0;
            const timeB = b.createdAt?.toMillis?.() || b.createdAt?.seconds * 1000 || 0;
            return timeB - timeA;
          });
        hub.cache = list;
        hub.callbacks.forEach((cb) => {
          try {
            cb(list);
          } catch (e) {
            if (__DEV__) console.warn('Notification callback error:', e?.message);
          }
        });
      },
      (error) => {
        if (__DEV__) console.warn('subscribeNotifications error:', error?.message);
        onError(error);
      }
    );
  }

  hub.callbacks.add(callback);

  // Deliver cached notifications immediately on mount
  if (hub.cache.length > 0) {
    callback(hub.cache);
  }

  return () => {
    hub.callbacks.delete(callback);
    if (hub.callbacks.size === 0) {
      if (hub.unsubscribe) hub.unsubscribe();
      userNotificationHubs.delete(userId);
    }
  };
};

/**
 * Creates a notification record in Firestore.
 * Supports optional deterministic notificationId for complete idempotency.
 */
export const createNotification = async ({
  userId,
  title,
  description,
  isTicket = true,
  ticketCode = null,
  ticketId = null,
  icon = 'notifications-outline',
  notificationId = null,
}) => {
  if (!userId) throw new Error('A user ID is required for a notification.');

  const record = {
    userId,
    title: String(title || 'FixDesk update'),
    description: String(description || ''),
    isTicket,
    ticketCode,
    ticketId,
    icon,
    unread: true,
    createdAt: serverTimestamp(),
  };

  if (notificationId) {
    const targetRef = doc(db, 'notifications', String(notificationId));
    await setDoc(targetRef, record, { merge: true });
    return { id: notificationId, ...record };
  }

  const ref = await addDoc(notificationsRef, record);
  return { id: ref.id, ...record };
};

/**
 * Notifies all users with role 'admin' about ticket events.
 * Idempotent: Uses deterministic notification IDs to prevent duplicates.
 */
export const notifyAdmins = async ({
  title,
  description,
  ticketId = null,
  ticketCode = null,
  icon = 'alert-circle-outline',
  eventKey = 'new_ticket',
}) => {
  try {
    const adminQuery = query(collection(db, 'users'), where('role', '==', 'admin'));
    const adminSnap = await getDocs(adminQuery);

    if (adminSnap.empty) {
      if (__DEV__) {
        console.warn('notifyAdmins: No users with role "admin" found in Firestore users collection.');
      }
      return [];
    }

    const createdNotifications = await Promise.all(
      adminSnap.docs.map(async (adminDoc) => {
        const notifId = `notif_${adminDoc.id}_${eventKey}_${ticketId || ticketCode || Date.now()}`;
        return createNotification({
          userId: adminDoc.id,
          title: title || 'New Maintenance Ticket',
          description: description || `Ticket ${ticketCode || ''} requires review.`,
          isTicket: true,
          ticketCode,
          ticketId,
          icon,
          notificationId: notifId,
        });
      })
    );

    return createdNotifications;
  } catch (err) {
    if (__DEV__) console.warn('notifyAdmins error:', err?.message);
    return [];
  }
};

/**
 * Notifies an assigned technician.
 * Idempotent: Uses deterministic notification ID based on technician ID, eventKey, and ticketId.
 */
export const notifyTechnician = async ({
  technicianId,
  title,
  description,
  ticketId = null,
  ticketCode = null,
  icon = 'construct-outline',
  eventKey = 'assigned',
}) => {
  if (!technicianId) return null;
  const notifId = `notif_${technicianId}_${eventKey}_${ticketId || ticketCode || Date.now()}`;
  return createNotification({
    userId: technicianId,
    title: title || 'New ticket assigned',
    description: description || `Ticket ${ticketCode || ''} assigned to you.`,
    isTicket: true,
    ticketCode,
    ticketId,
    icon,
    notificationId: notifId,
  });
};

/**
 * Notifies a reporting employee about ticket status changes.
 */
export const notifyEmployee = async ({
  employeeId,
  title,
  description,
  ticketId = null,
  ticketCode = null,
  icon = 'document-text-outline',
  eventKey = 'update',
}) => {
  if (!employeeId) return null;
  const notifId = `notif_${employeeId}_${eventKey}_${ticketId || ticketCode || Date.now()}`;
  return createNotification({
    userId: employeeId,
    title: title || 'Ticket Update',
    description: description || `Ticket ${ticketCode || ''} status was updated.`,
    isTicket: true,
    ticketCode,
    ticketId,
    icon,
    notificationId: notifId,
  });
};

/**
 * Marks a notification as read with optimistic local cache update.
 */
export const markNotificationAsRead = async (notificationId, userId) => {
  if (!notificationId) return;

  // Optimistic update in memory hub for instant UI feedback
  if (userId) {
    const hub = userNotificationHubs.get(userId);
    if (hub) {
      hub.cache = hub.cache.map((item) =>
        item.id === notificationId ? { ...item, unread: false, readAt: new Date() } : item
      );
      hub.callbacks.forEach((cb) => {
        try {
          cb(hub.cache);
        } catch (e) {}
      });
    }
  }

  const ref = doc(db, 'notifications', notificationId);
  await updateDoc(ref, { unread: false, readAt: serverTimestamp() });
};

/**
 * Marks all unread notifications as read for a given user.
 */
export const markAllNotificationsAsRead = async (userId) => {
  if (!userId) return;

  // Optimistic update
  const hub = userNotificationHubs.get(userId);
  if (hub) {
    hub.cache = hub.cache.map((item) => ({ ...item, unread: false, readAt: new Date() }));
    hub.callbacks.forEach((cb) => {
      try {
        cb(hub.cache);
      } catch (e) {}
    });
  }

  const unreadSnap = await getDocs(
    query(notificationsRef, where('userId', '==', userId), where('unread', '==', true))
  );

  if (unreadSnap.empty) return;

  for (let start = 0; start < unreadSnap.docs.length; start += 450) {
    const batch = writeBatch(db);
    unreadSnap.docs.slice(start, start + 450).forEach((item) => {
      batch.update(item.ref, { unread: false, readAt: serverTimestamp() });
    });
    await batch.commit();
  }
};

/**
 * Clears all notifications for a given user.
 */
export const clearAllNotifications = async (userId) => {
  if (!userId) return;

  // Optimistic update
  const hub = userNotificationHubs.get(userId);
  if (hub) {
    hub.cache = [];
    hub.callbacks.forEach((cb) => {
      try {
        cb([]);
      } catch (e) {}
    });
  }

  const snapshot = await getDocs(query(notificationsRef, where('userId', '==', userId)));
  for (let start = 0; start < snapshot.docs.length; start += 450) {
    const batch = writeBatch(db);
    snapshot.docs.slice(start, start + 450).forEach((item) => batch.delete(item.ref));
    await batch.commit();
  }
};
