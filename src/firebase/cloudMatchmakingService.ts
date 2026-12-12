import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  collection,
  where,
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

export const subscribeCloudWatch = (
  id: string,
  onData: (data: MatchmakingRequest | null) => void
) => {
  const docRef = doc(db, 'matchmaking', id);
  return onSnapshot(docRef, (docSnap) => {
    onData(docSnap.exists() ? (docSnap.data() as MatchmakingRequest) : null);
  });
};

export const subscribeCloudPublicMatches = (
  onData: (matches: MatchmakingRequest[]) => void
) => {
  const q = query(
    collection(db, 'matchmaking'),
    where('status', '==', 'searching')
  );
  return onSnapshot(q, (snapshot) => {
    const matches: MatchmakingRequest[] = [];
    snapshot.forEach((docSnap) => {
      matches.push(docSnap.data() as MatchmakingRequest);
    });
    onData(matches);
  });
};

export const subscribeCloudQueue = (
  playerId: string,
  onData: (matches: MatchmakingRequest[]) => void
) => {
  const q = query(
    collection(db, 'matchmaking'),
    where('playerId', '==', playerId)
  );
  return onSnapshot(q, (snapshot) => {
    const matches: MatchmakingRequest[] = [];
    snapshot.forEach((docSnap) => {
      matches.push(docSnap.data() as MatchmakingRequest);
    });
    onData(matches);
  });
};
