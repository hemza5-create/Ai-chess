import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  FacebookAuthProvider,
  getAuth,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseAppletConfig from '../firebase-applet-config.json';

const firebaseConfig = {
  apiKey: firebaseAppletConfig.apiKey,
  authDomain: firebaseAppletConfig.authDomain,
  projectId: firebaseAppletConfig.projectId,
  storageBucket: firebaseAppletConfig.storageBucket,
  messagingSenderId: firebaseAppletConfig.messagingSenderId,
  appId: firebaseAppletConfig.appId,
};

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(firebaseApp);
export const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope('public_profile');
facebookProvider.addScope('email');

export const signInWithFacebook = (): Promise<User> => {
  return signInWithPopup(auth, facebookProvider)
    .then((result) => {
      const user = result.user;
      return user;
    })
    .catch((error) => {
      console.error('Error during Facebook authentication:', error);
      throw error;
    });
};
