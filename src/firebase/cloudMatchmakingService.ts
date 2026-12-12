
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebaseConfig';

export interface MatchmakingRequest {
  id: string;
  status: 'searching' | 'matched';
  createdAt: number;
}

export const createMatchmakingRequest = async (
  id: string,
  playerId: string
) => {
  const docRef = doc(db, 'matchmaking', id);
  await setDoc(docRef, {
    id,
    playerId,
    status: 'searching',
    createdAt: Date.now(),
  });
};

export const updateMatchmakingStatus = async (
  id: string,
  status: 'searching' | 'matched'
) => {
  const docRef = doc(db, 'matchmaking', id);
  await updateDoc(docRef, { status });
};

export const deleteCloudMatchmakingDoc = async (id: string) => {
  const docRef = doc(db, 'matchmaking', id);
  await updateDoc(docRef, { status: 'cancelled' });
};

export const fetchCloudMatchSnapshot = async (id: string) => {
  const docRef = doc(db, 'matchmaking', id);
  const docSnap = await getDoc(docRef);
  return docSnap.exists()
    ? (docSnap.data() as MatchmakingRequest)
    : null;
};
