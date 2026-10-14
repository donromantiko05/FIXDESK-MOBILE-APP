// Ticket storage and helpers with Firestore support, deduplication, and offline fallback.
import {
  collection,
  addDoc,
  getDocs,
  doc,
  getDoc,
  serverTimestamp,
  query,
  orderBy,
  where,
  limit,
  onSnapshot,
  updateDoc,
  arrayUnion,
  runTransaction,
  deleteDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './config';

// In-memory cache for fast local access
let localTickets = [];
const listeners = new Map();

const filterTicketsFor = (tickets, scope = {}) => {
  if (scope.role === 'admin') return [...tickets];
  if (!scope.userId) return [];
  if (scope.role === 'technician') {
    return tickets.filter((ticket) =>
      ticket.assignedTo === scope.userId || ['evaluating', 'unassigned'].includes(ticket.status)
    );
  }
  return tickets.filter((ticket) => ticket.reporterId === scope.userId);
};

const notifyListeners = () => {
  listeners.forEach((scope, listener) => {
    try {
      listener(filterTicketsFor(localTickets, scope));
    } catch (e) {}
  });
};

const ticketsQueries = (scope) => {
  const ticketCollection = collection(db, 'tickets');
  if (scope?.role === 'admin') return [query(ticketCollection)];
  if (scope?.role === 'technician') {
    return [
      query(ticketCollection, where('assignedTo', '==', scope.userId)),
      query(ticketCollection, where('status', 'in', ['evaluating', 'unassigned'])),
    ];
  }
  return [query(ticketCollection, where('reporterId', '==', scope?.userId))];
};

export const subscribeTickets = (callback, onError = () => {}, scope = {}) => {
  listeners.set(callback, scope);
  callback(filterTicketsFor(localTickets, scope));
  if (!scope.userId && scope.role !== 'admin') return () => listeners.delete(callback);

  const snapshots = new Map();
  const publish = () => {
    const uniqueMap = new Map();
    for (const ticket of [...snapshots.values()].flat()) {
      if (ticket && ticket.id && !uniqueMap.has(ticket.id)) {
        uniqueMap.set(ticket.id, ticket);
      }
    }
    const remote = Array.from(uniqueMap.values());
    localTickets = remote;

    callback(
      remote.sort((a, b) => {
        const timeA = a.createdAt?.toMillis?.() || a.createdAt?.seconds * 1000 || 0;
        const timeB = b.createdAt?.toMillis?.() || b.createdAt?.seconds * 1000 || 0;
        return timeB - timeA;
      })
    );
  };

  const firestoreUnsubscribes = ticketsQueries(scope).map((ticketQuery, index) =>
    onSnapshot(
      ticketQuery,
      (snapshot) => {
        snapshots.set(
          index,
          snapshot.docs.map((item) => ({ ...item.data(), id: item.id }))
        );
        publish();
      },
      onError
    )
  );

  return () => {
    listeners.delete(callback);
    firestoreUnsubscribes.forEach((unsubscribe) => unsubscribe());
  };
};

export const getTickets = async (scope = {}) => {
  if (!scope.userId && scope.role !== 'admin') return [];
  try {
    const snapshots = await Promise.all(
      ticketsQueries(scope).map((ticketQuery) => getDocs(ticketQuery))
    );
    const uniqueMap = new Map();
    for (const snapshot of snapshots) {
      for (const item of snapshot.docs) {
        uniqueMap.set(item.id, { ...item.data(), id: item.id });
      }
    }
    const remote = Array.from(uniqueMap.values());
    localTickets = remote;
    notifyListeners();
    return remote.sort(
      (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
    );
  } catch (e) {
    if (__DEV__) console.warn('getTickets failed, returning local cache:', e?.message);
  }
  return filterTicketsFor(localTickets, scope);
};

export const createTicket = async (ticketData) => {
  const currentUid = auth.currentUser?.uid || ticketData.reporterId;
  if (!currentUid) {
    throw new Error('You must be signed in to submit a ticket.');
  }

  const now = new Date();
  const code = `TCK-${now.getTime()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const dateStr = now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  const priorityLabel = (ticketData.priority || 'medium').toUpperCase();

  const firestorePayload = {
    code,
    title: ticketData.title || `${ticketData.category || 'General'} Issue`,
    fullTitle:
      ticketData.fullTitle ||
      `${ticketData.title || ticketData.category || 'Issue'} — ${ticketData.location || 'Location'}`,
    category: ticketData.category || 'Other',
    location: ticketData.location || 'General Area',
    description: ticketData.description || '',
    priority: ticketData.priority || 'medium',
    status: ticketData.status || 'unassigned',
    slaTarget: ticketData.slaTarget || '24 hrs',
    reporter: ticketData.reporter || auth.currentUser?.displayName || 'Employee',
    reporterId: currentUid,
    equipmentId: ticketData.equipmentId || null,
    equipmentName: ticketData.equipmentName || null,
    filedDate: dateStr,
    photos: ticketData.photos || [],
    priorityScore: ticketData.priorityScore ?? 50,
    priorityFactors: ticketData.priorityFactors || [],
    timeline: [
      { title: 'Reported', time: `${dateStr} ${timeStr}`, done: true },
      {
        title: 'Priority Evaluated',
        subtitle: `Priority set to ${priorityLabel} (SLA target: ${ticketData.slaTarget || '24 hrs'})`,
        time: `${dateStr} ${timeStr} (Auto)`,
        done: true,
      },
    ],
    createdAt: serverTimestamp(),
  };

  let docRef;
  try {
    docRef = await addDoc(collection(db, 'tickets'), firestorePayload);
  } catch (err) {
    if (
      (err?.code === 'permission-denied' || String(err?.message || '').toLowerCase().includes('permission')) &&
      firestorePayload.status !== 'evaluating'
    ) {
      firestorePayload.status = 'evaluating';
      docRef = await addDoc(collection(db, 'tickets'), firestorePayload);
    } else {
      throw err;
    }
  }

  const newTicket = { id: docRef.id, ...firestorePayload };

  // Update local memory without duplicate keys
  localTickets = [newTicket, ...localTickets.filter((t) => t.id !== newTicket.id && t.code !== code)];
  notifyListeners();

  return newTicket;
};

export const updateTicket = async (idOrCode, changes = {}) => {
  let ticketRef = doc(db, 'tickets', String(idOrCode));
  let ticketSnap = await getDoc(ticketRef);

  if (!ticketSnap.exists()) {
    const match = await getDocs(
      query(collection(db, 'tickets'), where('code', '==', String(idOrCode)), limit(1))
    );
    if (match.empty) throw new Error('Ticket not found.');
    ticketSnap = match.docs[0];
    ticketRef = ticketSnap.ref;
  }

  const prior = ticketSnap.data();

  // Guard: Lock completed tickets against ordinary status changes or reassignment
  const isCurrentlyCompleted = ['completed', 'resolved'].includes(String(prior.status || '').toLowerCase());
  if (isCurrentlyCompleted) {
    if (changes.status && changes.status !== prior.status) {
      throw new Error('This ticket has already been marked as Completed and is locked against status changes.');
    }
    if (changes.assignedTo && changes.assignedTo !== prior.assignedTo) {
      throw new Error('Completed tickets cannot be reassigned.');
    }
  }

  const { timelineEntry, ...fields } = changes;
  const update = { ...fields, updatedAt: serverTimestamp() };
  if (timelineEntry) update.timeline = arrayUnion(timelineEntry);
  await updateDoc(ticketRef, update);

  const updatedTicket = {
    ...prior,
    id: ticketSnap.id,
    ...fields,
    timeline: timelineEntry ? [...(prior.timeline || []), timelineEntry] : prior.timeline || [],
  };

  localTickets = localTickets.map((ticket) =>
    ticket.id === ticketSnap.id || ticket.code === prior.code ? updatedTicket : ticket
  );
  notifyListeners();
  return updatedTicket;
};

export const deleteTicket = async (idOrCode) => {
  let ticketRef = doc(db, 'tickets', String(idOrCode));
  let ticketSnap = await getDoc(ticketRef);
  if (!ticketSnap.exists()) {
    const match = await getDocs(
      query(collection(db, 'tickets'), where('code', '==', String(idOrCode)), limit(1))
    );
    if (match.empty) throw new Error('Ticket not found.');
    ticketSnap = match.docs[0];
    ticketRef = ticketSnap.ref;
  }

  await deleteDoc(ticketRef);
  const targetId = ticketSnap.id;
  const targetCode = ticketSnap.data()?.code;
  localTickets = localTickets.filter((t) => t.id !== targetId && t.code !== targetCode);
  notifyListeners();
  return true;
};

export const deleteCompletedTickets = async (ticketIds = []) => {
  if (!Array.isArray(ticketIds) || !ticketIds.length) return 0;

  let totalDeleted = 0;
  for (let i = 0; i < ticketIds.length; i += 450) {
    const chunk = ticketIds.slice(i, i + 450);
    const batch = writeBatch(db);
    chunk.forEach((id) => {
      batch.delete(doc(db, 'tickets', String(id)));
    });
    await batch.commit();
    totalDeleted += chunk.length;
  }

  const idSet = new Set(ticketIds.map(String));
  localTickets = localTickets.filter((t) => !idSet.has(String(t.id)) && !idSet.has(String(t.code)));
  notifyListeners();
  return totalDeleted;
};

const ACTIVE_WORKLOAD_STATUSES = ['assigned', 'accepted', 'in_progress', 'parts_ordered', 'on_hold'];

/**
 * Intelligent technician matching algorithm:
 * 1. Filter out unavailable, off-duty, or busy technicians.
 * 2. Check specialization match against ticket category.
 * 3. Calculate current active workload.
 * 4. Rank by: (a) Specialization match (descending), (b) Workload (ascending).
 */
export const findBestTechnician = (ticket, technicians = [], allTickets = []) => {
  const eligible = technicians.filter((tech) => {
    if (tech.active === false) return false;
    const avail = String(tech.availability || 'Available').toLowerCase();
    return !['busy', 'off duty', 'unavailable', 'inactive'].includes(avail);
  });

  if (!eligible.length) return null;

  const scored = eligible.map((tech) => {
    const specialties = Array.isArray(tech.specialties)
      ? tech.specialties
      : String(tech.specialty || '').split(/[,/&]/).map((v) => v.trim());

    const specialtyMatch = specialties.some(
      (s) => String(s).toLowerCase() === String(ticket?.category || '').toLowerCase()
    );

    const workload = allTickets.filter(
      (item) => item.assignedTo === tech.id && ACTIVE_WORKLOAD_STATUSES.includes(item.status)
    ).length;

    return { tech, specialtyMatch, workload };
  });

  scored.sort((a, b) => {
    if (b.specialtyMatch !== a.specialtyMatch) {
      return Number(b.specialtyMatch) - Number(a.specialtyMatch);
    }
    return a.workload - b.workload;
  });

  return scored[0]?.tech || null;
};

export const autoAssignTicket = async (ticketId, technicianId, technicianName) => {
  const ticketRef = doc(db, 'tickets', String(ticketId));
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ticketRef);
    if (!snapshot.exists()) return null;
    const current = snapshot.data();
    if (current.assignedTo || !['evaluating', 'unassigned'].includes(current.status)) {
      return null;
    }

    const timelineEntry = {
      title: 'Technician Assigned',
      subtitle: technicianName + ' automatically assigned',
      time: new Date().toLocaleString(),
      done: true,
    };

    transaction.update(ticketRef, {
      status: 'assigned',
      assignedTo: technicianId,
      assignedTechnician: technicianName,
      assignedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      timeline: arrayUnion(timelineEntry),
    });

    const result = {
      ...current,
      id: snapshot.id,
      status: 'assigned',
      assignedTo: technicianId,
      assignedTechnician: technicianName,
      timeline: [...(current.timeline || []), timelineEntry],
    };

    localTickets = localTickets.map((t) => (t.id === snapshot.id ? result : t));
    return result;
  });
};

export const getTicketById = (idOrCode) => {
  return (
    localTickets.find((t) => t.id === idOrCode || t.code === idOrCode) || null
  );
};

export const fetchTicketById = async (idOrCode) => {
  if (!idOrCode) return null;
  const directRef = doc(db, 'tickets', String(idOrCode));
  const direct = await getDoc(directRef);
  if (direct.exists()) return { ...direct.data(), id: direct.id };

  const match = await getDocs(
    query(collection(db, 'tickets'), where('code', '==', String(idOrCode)), limit(1))
  );
  return match.empty ? null : { ...match.docs[0].data(), id: match.docs[0].id };
};

export const subscribeTicket = (idOrCode, callback, onError = () => {}) => {
  if (!idOrCode) {
    callback(null);
    return () => {};
  }

  const directRef = doc(db, 'tickets', String(idOrCode));
  let unsubQuery = null;
  let unsubDoc = null;
  let isDirectFound = false;

  unsubDoc = onSnapshot(
    directRef,
    (snap) => {
      if (snap.exists()) {
        isDirectFound = true;
        const item = { ...snap.data(), id: snap.id };
        localTickets = localTickets.map((t) => (t.id === item.id ? item : t));
        callback(item);
      } else if (!isDirectFound) {
        if (!unsubQuery) {
          const q = query(
            collection(db, 'tickets'),
            where('code', '==', String(idOrCode)),
            limit(1)
          );
          unsubQuery = onSnapshot(
            q,
            (qSnap) => {
              if (!qSnap.empty) {
                const item = { ...qSnap.docs[0].data(), id: qSnap.docs[0].id };
                localTickets = localTickets.map((t) => (t.id === item.id ? item : t));
                callback(item);
              } else {
                callback(null);
              }
            },
            onError
          );
        }
      }
    },
    (err) => {
      if (!isDirectFound && !unsubQuery) {
        const q = query(
          collection(db, 'tickets'),
          where('code', '==', String(idOrCode)),
          limit(1)
        );
        unsubQuery = onSnapshot(
          q,
          (qSnap) => {
            if (!qSnap.empty) {
              const item = { ...qSnap.docs[0].data(), id: qSnap.docs[0].id };
              callback(item);
            } else {
              callback(null);
            }
          },
          onError
        );
      } else {
        onError(err);
      }
    }
  );

  return () => {
    if (unsubDoc) unsubDoc();
    if (unsubQuery) unsubQuery();
  };
};
