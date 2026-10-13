import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './config';

const collectionRef = collection(db, 'equipment');

export const normalizeAssetId = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return (url.searchParams.get('assetId') || url.searchParams.get('id') ||
      url.pathname.split('/').filter(Boolean).pop() || raw).trim().toUpperCase();
  } catch {
    return raw.replace(/^fixdesk:/i, '').trim().toUpperCase();
  }
};

export const subscribeEquipment = (callback, onError = () => {}) =>
  onSnapshot(
    query(collectionRef, orderBy('name')),
    (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
    onError
  );

export const getEquipmentById = async (input) => {
  const assetId = normalizeAssetId(input);
  if (!assetId) return null;

  // 1. Direct document ID lookup
  try {
    const direct = await getDoc(doc(db, 'equipment', assetId));
    if (direct.exists()) return { id: direct.id, ...direct.data() };
  } catch (e) {
    if (__DEV__) console.warn('Direct equipment lookup failed:', e?.message);
  }

  // 2. Query by assetId field
  try {
    const found = await getDocs(query(collectionRef, where('assetId', '==', assetId), limit(1)));
    if (!found.empty) {
      const item = found.docs[0];
      return { id: item.id, ...item.data() };
    }
  } catch (e) {
    if (__DEV__) console.warn('Query equipment by assetId failed:', e?.message);
  }

  // 3. Fallback scan: case-insensitive match on ID, assetId, or name
  try {
    const allDocs = await getDocs(query(collectionRef, limit(50)));
    const target = assetId.toUpperCase();
    const match = allDocs.docs.find((d) => {
      const data = d.data();
      return (
        d.id.toUpperCase() === target ||
        String(data.assetId || '').toUpperCase() === target ||
        String(data.name || '').toUpperCase().includes(target)
      );
    });
    if (match) return { id: match.id, ...match.data() };
  } catch (e) {
    if (__DEV__) console.warn('Fallback equipment scan failed:', e?.message);
  }

  return null;
};

export const STANDARD_EQUIPMENT = [
  {
    assetId: 'RTU-04',
    name: 'HVAC Rooftop Unit 04',
    location: 'Fl. 3, East Wing Roof',
    installed: 'Mar 2022',
    status: 'medium',
    history: ['Filter replacement - Jan 2026', 'Belt tension adjustment - May 2026'],
  },
  {
    assetId: 'PUMP-01',
    name: 'Water Booster Pump 01',
    location: 'Basement Mechanical Room',
    installed: 'Aug 2021',
    status: 'low',
    history: ['Annual seal inspection - Dec 2025'],
  },
  {
    assetId: 'GEN-02',
    name: 'Emergency Diesel Generator',
    location: 'Ground Floor, Utility Yard',
    installed: 'Nov 2020',
    status: 'low',
    history: ['Load bank test passed - Jun 2026', 'Battery check - Aug 2026'],
  },
  {
    assetId: 'ELEV-01',
    name: 'Main Passenger Elevator',
    location: 'Building Lobby, Shaft A',
    installed: 'Feb 2019',
    status: 'high',
    history: ['Door sensor maintenance - Jul 2026'],
  },
];

export const seedStandardEquipment = async () => {
  const seeded = [];
  for (const item of STANDARD_EQUIPMENT) {
    const docRef = doc(db, 'equipment', item.assetId);
    const existing = await getDoc(docRef);
    if (!existing.exists()) {
      await setDoc(docRef, {
        ...item,
        updatedAt: serverTimestamp(),
        createdBy: auth.currentUser?.uid || null,
      });
      seeded.push(item);
    }
  }
  return seeded;
};

export const createEquipment = async (values) => {
  const assetId = normalizeAssetId(values.assetId);
  if (!assetId) throw new Error('Enter an equipment ID.');
  const data = {
    ...values,
    assetId,
    name: String(values.name || '').trim(),
    location: String(values.location || '').trim(),
    installed: String(values.installed || '').trim(),
    status: values.status || 'low',
    history: Array.isArray(values.history) ? values.history : [],
    updatedAt: serverTimestamp(),
    createdBy: auth.currentUser?.uid || null,
  };
  if (!data.name) throw new Error('Enter an equipment name.');
  await setDoc(doc(db, 'equipment', assetId), data);
  return { id: assetId, ...data };
};

export const updateEquipment = async (assetId, changes) => {
  const id = normalizeAssetId(assetId);
  await updateDoc(doc(db, 'equipment', id), { ...changes, updatedAt: serverTimestamp() });
};
