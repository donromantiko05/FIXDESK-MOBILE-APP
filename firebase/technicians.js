import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './config';

export const SAMPLE_TECHNICIANS = [
  {
    id: 'tech_james_cruz',
    fullName: 'James Cruz',
    email: 'james.cruz@company.com',
    role: 'technician',
    department: 'Facilities Maintenance',
    specialty: 'HVAC',
    specialties: ['HVAC', 'Electrical'],
    availability: 'Available',
    active: true,
  },
  {
    id: 'tech_sarah_lopez',
    fullName: 'Sarah Lopez',
    email: 'sarah.lopez@company.com',
    role: 'technician',
    department: 'Electrical Engineering',
    specialty: 'Electrical',
    specialties: ['Electrical', 'IT Equipment'],
    availability: 'Available',
    active: true,
  },
  {
    id: 'tech_mark_tan',
    fullName: 'Mark Tan',
    email: 'mark.tan@company.com',
    role: 'technician',
    department: 'Plumbing & Mechanical',
    specialty: 'Plumbing',
    specialties: ['Plumbing', 'HVAC'],
    availability: 'Available',
    active: true,
  },
  {
    id: 'tech_alex_ramos',
    fullName: 'Alex Ramos',
    email: 'alex.ramos@company.com',
    role: 'technician',
    department: 'General Maintenance',
    specialty: 'Furniture',
    specialties: ['Furniture', 'General', 'Other'],
    availability: 'Available',
    active: true,
  },
];

export const subscribeTechnicians = (callback, onError = () => {}) =>
  onSnapshot(
    query(collection(db, 'users'), where('role', '==', 'technician')),
    (snapshot) =>
      callback(
        snapshot.docs.map((item) => ({ ...item.data(), id: item.id }))
      ),
    onError
  );

export const getTechnicians = async () => {
  const snapshot = await getDocs(
    query(collection(db, 'users'), where('role', '==', 'technician'))
  );
  return snapshot.docs.map((item) => ({ ...item.data(), id: item.id }));
};

export const updateTechnician = async (uid, changes) => {
  if (!uid) throw new Error('Missing technician ID.');
  await updateDoc(doc(db, 'users', uid), { ...changes, updatedAt: serverTimestamp() });
};

export const seedSampleTechnicians = async () => {
  const seeded = [];
  for (const tech of SAMPLE_TECHNICIANS) {
    const userRef = doc(db, 'users', tech.id);
    await setDoc(userRef, {
      ...tech,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }, { merge: true });
    seeded.push(tech);
  }
  return seeded;
};
