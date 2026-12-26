import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  OperationType,
  db,
  handleFirestoreError,
  sanitizeId,
  sanitizeLessonForFirestore,
} from '../firebase';
import type { LessonPackage, QuizQuestion, YouTubeVideoItem } from '../types/lesson';

export function resolveAccountName(user: User | null): string {
  if (!user) return '';
  const display = user.displayName?.trim();
  if (display) return display;
  const emailName = user.email?.split('@')[0]?.trim();
  if (emailName) return emailName;
  return 'صديقي';
}

export function resolvePrimaryProvider(
  user: User
): 'password' | 'google.com' | 'facebook.com' {
  const providerIds = user.providerData.map((p) => p.providerId);
  if (providerIds.includes('google.com')) return 'google.com';
  if (providerIds.includes('facebook.com')) return 'facebook.com';
  return 'password';
}

export async function syncUserProfileToFirestore(
  user: User,
  preferredDisplayName?: string
): Promise<void> {
  if (!user.emailVerified) return;

  const uid = sanitizeId(user.uid, 'user');
  const path = `users/${uid}`;
  const docRef = doc(db, 'users', uid);

  const displayName = (preferredDisplayName?.trim() || resolveAccountName(user)).slice(0, 120);
  const photoUrl = (user.photoURL || '').slice(0, 1000);
  const provider = resolvePrimaryProvider(user);

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        uid,
        displayName,
        ...(photoUrl ? { photoUrl } : {}),
        provider,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = existingSnap.data();
      const shouldUpdate =
        existingData.displayName !== displayName ||
        (photoUrl && existingData.photoUrl !== photoUrl) ||
        existingData.provider !== provider;

      if (shouldUpdate) {
        await updateDoc(docRef, {
          displayName,
          ...(photoUrl ? { photoUrl } : {}),
          provider,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserLessonsFromFirestore(uid: string): Promise<LessonPackage[]> {
  const safeUid = sanitizeId(uid, 'user');
  const path = `users/${safeUid}/lessons`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'lessons'),
      where('ownerId', '==', safeUid),
      limit(25)
    );
    const snap = await getDocs(q);
    const items: LessonPackage[] = snap.docs.map((d) => {
      const raw = d.data();
      const createdAtIso =
        raw.createdAt && typeof raw.createdAt.toDate === 'function'
          ? raw.createdAt.toDate().toISOString()
          : new Date().toISOString();
      return {
        id: String(raw.id || d.id),
        createdAt: createdAtIso,
        title: String(raw.title || ''),
        subject: String(raw.subject || ''),
        ...(typeof raw.country === 'string' && raw.country.trim()
          ? { country: raw.country.trim() }
          : {}),
        ...(typeof raw.language === 'string' && raw.language.trim()
          ? { language: raw.language.trim() }
          : {}),
        stage: raw.stage,
        grade: String(raw.grade || ''),
        term: raw.term,
        overview: String(raw.overview || ''),
        learningObjectives: Array.isArray(raw.learningObjectives) ? raw.learningObjectives : [],
        summarySections: Array.isArray(raw.summarySections) ? raw.summarySections : [],
        keyTerms: Array.isArray(raw.keyTerms) ? raw.keyTerms : [],
        commonMistakes: Array.isArray(raw.commonMistakes) ? raw.commonMistakes : [],
        mindMap: raw.mindMap,
        quiz: Array.isArray(raw.quiz) ? raw.quiz : [],
        videos: Array.isArray(raw.videos) ? raw.videos : [],
        googleSources: Array.isArray(raw.googleSources) ? raw.googleSources : [],
        usedSearchFallback: Boolean(raw.usedSearchFallback),
      } as LessonPackage;
    });

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserLessonToFirestore(
  user: User,
  lesson: LessonPackage
): Promise<void> {
  if (!user.emailVerified) return;

  const safeUid = sanitizeId(user.uid, 'user');
  const sanitized = sanitizeLessonForFirestore(lesson, safeUid);
  const path = `users/${safeUid}/lessons/${sanitized.id}`;

  await syncUserProfileToFirestore(user);

  try {
    await setDoc(doc(db, 'users', safeUid, 'lessons', sanitized.id), {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserLessonInFirestore(
  user: User,
  lessonId: string,
  updates: { quiz?: QuizQuestion[]; videos?: YouTubeVideoItem[] },
  fallbackLesson?: LessonPackage
): Promise<void> {
  if (!user.emailVerified) return;

  const safeUid = sanitizeId(user.uid, 'user');
  const safeLessonId = sanitizeId(lessonId, 'lesson');
  const path = `users/${safeUid}/lessons/${safeLessonId}`;
  const docRef = doc(db, 'users', safeUid, 'lessons', safeLessonId);

  let existsInCloud = false;
  try {
    const snap = await getDoc(docRef);
    existsInCloud = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existsInCloud) {
    if (fallbackLesson) {
      await saveUserLessonToFirestore(user, {
        ...fallbackLesson,
        ...(updates.quiz ? { quiz: updates.quiz } : {}),
        ...(updates.videos ? { videos: updates.videos } : {}),
      });
    }
    return;
  }

  const sanitizedFallback = fallbackLesson
    ? sanitizeLessonForFirestore(
        {
          ...fallbackLesson,
          ...(updates.quiz ? { quiz: updates.quiz } : {}),
          ...(updates.videos ? { videos: updates.videos } : {}),
        },
        safeUid
      )
    : null;

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.quiz) {
    payload.quiz = sanitizedFallback ? sanitizedFallback.quiz : updates.quiz.slice(0, 25);
  }
  if (updates.videos) {
    payload.videos = sanitizedFallback ? sanitizedFallback.videos : updates.videos.slice(0, 25);
  }

  try {
    await updateDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserLessonFromFirestore(
  user: User,
  lessonId: string
): Promise<void> {
  if (!user.emailVerified) return;

  const safeUid = sanitizeId(user.uid, 'user');
  const safeLessonId = sanitizeId(lessonId, 'lesson');
  const path = `users/${safeUid}/lessons/${safeLessonId}`;

  try {
    await deleteDoc(doc(db, 'users', safeUid, 'lessons', safeLessonId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
