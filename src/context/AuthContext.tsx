import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { UserInvite, UserProfile } from '../types/procurement';
import { mapFirebaseAuthError, validatePasswordStrength } from '../utils/authErrors';
import { getPortalLabel, LoginPortal, portalForRole, portalMatchesRole } from '../utils/routing';
import { clampStr } from '../utils/validation';

export const BOOTSTRAP_ADMIN_EMAIL = 'sspatil_b23@tx.vjti.ac.in';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserProfile | null;
  authError: string | null;
  authBusy: boolean;
  verificationRequired: boolean;
  verificationNotice: string | null;
  clearAuthError: () => void;
  signInWithEmail: (portal: LoginPortal, email: string, password: string) => Promise<void>;
  activateInvitedAccount: (
    portal: LoginPortal,
    email: string,
    password: string,
    displayName: string
  ) => Promise<{ verificationSent: boolean }>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);

  const loginAttemptPortalRef = useRef<LoginPortal | null>(null);
  const unsubProfileRef = useRef<(() => void) | null>(null);

  const detachProfileListener = useCallback(() => {
    if (unsubProfileRef.current) {
      unsubProfileRef.current();
      unsubProfileRef.current = null;
    }
  }, []);

  const syncOrCreateUserProfile = useCallback(
    async (user: User) => {
      detachProfileListener();

      if (!user.email) {
        setAuthError('An email address is required to access the procurement portal.');
        setUserProfile(null);
        setVerificationRequired(false);
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        setUserProfile(null);
        setVerificationRequired(true);
        setAuthReady(true);
        return;
      }

      setVerificationRequired(false);
      const userRef = doc(db, 'users', user.uid);

      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const emailLower = user.email.trim().toLowerCase();
          const isBootstrap = emailLower === BOOTSTRAP_ADMIN_EMAIL;

          if (isBootstrap) {
            await setDoc(userRef, {
              uid: user.uid,
              email: emailLower,
              displayName: clampStr(user.displayName || 'System Administrator', 120),
              role: 'super_admin',
              status: 'active',
              companyId: '',
              vendorId: '',
              plantIds: [],
              permissions: ['all'],
              phone: '',
              department: 'Procurement Governance',
              inviteId: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: user.uid,
              updatedBy: user.uid,
            });
          } else {
            const inviteQ = query(
              collection(db, 'userInvites'),
              where('email', '==', emailLower),
              where('status', '==', 'pending'),
              limit(1)
            );
            const inviteSnap = await getDocs(inviteQ);
            if (!inviteSnap.empty) {
              const invite = inviteSnap.docs[0].data() as UserInvite;
              const autoActivate = invite.autoActivate !== false;
              const batch = writeBatch(db);
              batch.set(userRef, {
                uid: user.uid,
                email: emailLower,
                displayName: clampStr(user.displayName || invite.displayName || emailLower, 120),
                role: invite.role,
                status: autoActivate ? 'active' : 'pending',
                companyId: invite.companyId || '',
                vendorId: invite.vendorId || '',
                plantIds: invite.plantIds || [],
                permissions: invite.permissions || [],
                phone: '',
                department: '',
                inviteId: invite.id,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                createdBy: user.uid,
                updatedBy: user.uid,
              });
              batch.update(doc(db, 'userInvites', invite.id), {
                status: 'claimed',
                claimedBy: user.uid,
                updatedAt: serverTimestamp(),
                updatedBy: user.uid,
              });
              await batch.commit();
            } else {
              // Uninvited user: locked strictly to pending until Admin assigns role and activates
              await setDoc(userRef, {
                uid: user.uid,
                email: emailLower,
                displayName: clampStr(user.displayName || emailLower, 120),
                role: 'pending',
                status: 'pending',
                companyId: '',
                vendorId: '',
                plantIds: [],
                permissions: [],
                phone: '',
                department: '',
                inviteId: '',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                createdBy: user.uid,
                updatedBy: user.uid,
              });
            }
          }
        }

        unsubProfileRef.current = onSnapshot(
          userRef,
          async (profileSnap) => {
            if (!profileSnap.exists()) {
              setUserProfile(null);
              setAuthReady(true);
              return;
            }
            const profile = profileSnap.data() as UserProfile;
            const attemptedPortal = loginAttemptPortalRef.current;

            if (
              attemptedPortal &&
              profile.status === 'active' &&
              profile.role !== 'pending' &&
              !portalMatchesRole(attemptedPortal, profile.role)
            ) {
              const expectedLabel = getPortalLabel(portalForRole(profile.role));
              const attemptedLabel = getPortalLabel(attemptedPortal);
              loginAttemptPortalRef.current = null;
              detachProfileListener();
              setUserProfile(null);
              setAuthError(
                `Unauthorized portal access: your account does not have ${attemptedLabel} privileges. Please sign in through the ${expectedLabel} login screen.`
              );
              await fbSignOut(auth);
              setAuthReady(true);
              return;
            }

            if (attemptedPortal && profile.status === 'active' && profile.role !== 'pending') {
              loginAttemptPortalRef.current = null;
            }

            setUserProfile(profile);
            setAuthReady(true);
          },
          (err) => {
            handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
          }
        );
      } catch (err) {
        console.error('Auth profile initialization error:', err);
        setAuthError(mapFirebaseAuthError(err));
        setAuthReady(true);
      }
    },
    [detachProfileListener]
  );

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        detachProfileListener();
        setUserProfile(null);
        setVerificationRequired(false);
        setAuthReady(true);
        return;
      }
      await syncOrCreateUserProfile(user);
    });

    return () => {
      unsubAuth();
      detachProfileListener();
    };
  }, [detachProfileListener, syncOrCreateUserProfile]);

  const clearAuthError = () => setAuthError(null);

  const signInWithEmail = async (portal: LoginPortal, email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setAuthError('Email address and password are required.');
      return;
    }

    setAuthBusy(true);
    setAuthError(null);
    setVerificationNotice(null);
    loginAttemptPortalRef.current = portal;

    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      loginAttemptPortalRef.current = null;
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const activateInvitedAccount = async (
    portal: LoginPortal,
    email: string,
    password: string,
    displayName: string
  ): Promise<{ verificationSent: boolean }> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = displayName.trim();
    if (!cleanEmail || !cleanName) {
      const msg = 'Full name and email address are required.';
      setAuthError(msg);
      throw new Error(msg);
    }
    const pwdError = validatePasswordStrength(password);
    if (pwdError) {
      setAuthError(pwdError);
      throw new Error(pwdError);
    }

    setAuthBusy(true);
    setAuthError(null);
    setVerificationNotice(null);
    loginAttemptPortalRef.current = portal;

    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: clampStr(cleanName, 120) });
      await sendEmailVerification(cred.user);
      setVerificationRequired(true);
      setVerificationNotice(
        `Verification link sent to ${cleanEmail}. Verify your email inbox, then click "Check Verification Status" below.`
      );
      return { verificationSent: true };
    } catch (err) {
      loginAttemptPortalRef.current = null;
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const sendPasswordReset = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      const msg = 'Enter your registered email address to receive a password reset link.';
      setAuthError(msg);
      throw new Error(msg);
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthBusy(false);
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setVerificationNotice(`Verification email resent to ${auth.currentUser.email}.`);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const refreshVerificationStatus = async () => {
    if (!auth.currentUser) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const refreshed = auth.currentUser;
      setFirebaseUser(refreshed);
      if (!refreshed.emailVerified) {
        setAuthError('Email is not verified yet. Open the verification link sent to your inbox, then check again.');
        return;
      }
      await syncOrCreateUserProfile(refreshed);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const signOut = async () => {
    loginAttemptPortalRef.current = null;
    detachProfileListener();
    setAuthError(null);
    setVerificationRequired(false);
    setVerificationNotice(null);
    setUserProfile(null);
    await fbSignOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        userProfile,
        authError,
        authBusy,
        verificationRequired,
        verificationNotice,
        clearAuthError,
        signInWithEmail,
        activateInvitedAccount,
        sendPasswordReset,
        resendVerificationEmail,
        refreshVerificationStatus,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
