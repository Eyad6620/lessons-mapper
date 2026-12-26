import { initializeApp } from 'firebase/app';
import { FacebookAuthProvider, GoogleAuthProvider, getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { LessonPackage } from './types/lesson';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope('email');
facebookProvider.addScope('public_profile');
facebookProvider.setCustomParameters({ display: 'popup' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}-${Date.now()}`;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function sanitizeLessonForFirestore(lesson: LessonPackage, ownerId: string) {
  const safeTitle = String(lesson.title || '').trim().slice(0, 300) || 'درس تعليمي';
  const safeSubject = String(lesson.subject || '').trim().slice(0, 120) || 'مادة دراسية';
  const safeStage = String(lesson.stage || '').trim().slice(0, 80) || 'المرحلة الثانوية';
  const safeGrade = String(lesson.grade || '').trim().slice(0, 80) || 'الصف الأول';
  const safeTerm = String(lesson.term || '').trim().slice(0, 60) || 'الترم الأول';
  const safeCountry = typeof lesson.country === 'string' ? lesson.country.trim().slice(0, 80) : '';
  const safeLanguage = typeof lesson.language === 'string' ? lesson.language.trim().slice(0, 60) : '';

  return stripUndefined({
    id: sanitizeId(lesson.id, 'lesson'),
    ownerId: sanitizeId(ownerId, 'user'),
    title: safeTitle,
    subject: safeSubject,
    ...(safeCountry ? { country: safeCountry } : {}),
    ...(safeLanguage ? { language: safeLanguage } : {}),
    stage: safeStage,
    grade: safeGrade,
    term: safeTerm,
    overview: String(lesson.overview || '').slice(0, 5000),
    learningObjectives: Array.isArray(lesson.learningObjectives)
      ? lesson.learningObjectives.slice(0, 20).map((item) => String(item ?? '').slice(0, 500))
      : [],
    summarySections: Array.isArray(lesson.summarySections)
      ? lesson.summarySections.filter((s) => s && typeof s === 'object').slice(0, 20)
      : [],
    keyTerms: Array.isArray(lesson.keyTerms)
      ? lesson.keyTerms.filter((k) => k && typeof k === 'object').slice(0, 30)
      : [],
    commonMistakes: Array.isArray(lesson.commonMistakes)
      ? lesson.commonMistakes.slice(0, 20).map((item) => String(item ?? '').slice(0, 500))
      : [],
    mindMap:
      lesson.mindMap && typeof lesson.mindMap === 'object'
        ? lesson.mindMap
        : { id: 'root', label: safeTitle, summary: '', children: [] },
    quiz: Array.isArray(lesson.quiz)
      ? lesson.quiz.filter((q) => q && typeof q === 'object').slice(0, 25)
      : [],
    videos: Array.isArray(lesson.videos)
      ? lesson.videos.filter((v) => v && typeof v === 'object').slice(0, 25)
      : [],
    googleSources: Array.isArray(lesson.googleSources)
      ? lesson.googleSources.filter((s) => s && typeof s === 'object').slice(0, 30)
      : [],
    usedSearchFallback: Boolean(lesson.usedSearchFallback),
  });
}
