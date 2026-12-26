export type EducationStage =
  | 'المرحلة الابتدائية'
  | 'المرحلة الإعدادية'
  | 'المرحلة الثانوية'
  | 'المرحلة الجامعية';

export const GAMES_ELIGIBLE_STAGES: readonly EducationStage[] = [
  'المرحلة الابتدائية',
  'المرحلة الإعدادية',
];

export function isGamesEligibleStage(stage?: EducationStage | string | null): boolean {
  if (!stage) return false;
  const normalized = stage.trim().replace('الاعدادية', 'الإعدادية');
  return normalized === 'المرحلة الابتدائية' || normalized === 'المرحلة الإعدادية';
}

export type AcademicTerm = 'الترم الأول' | 'الترم الثاني';

export interface MindMapNode {
  id: string;
  label: string;
  summary: string;
  children?: MindMapNode[];
}

export interface SummarySection {
  heading: string;
  content: string;
  keyPoints: string[];
  formulaOrRule?: string;
  solvedExample?: string;
}

export interface KeyTerm {
  term: string;
  definition: string;
}

export interface QuizQuestion {
  id: string;
  type: 'mcq' | 'tf';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 'سهل' | 'متوسط' | 'متقدم';
}

export interface YouTubeVideoItem {
  id: string;
  videoId: string | null;
  title: string;
  channel: string;
  url: string;
  searchQuery?: string;
  isUserAdded?: boolean;
}

export interface GoogleSource {
  title: string;
  url: string;
  domain: string;
}

export interface LessonPackage {
  id: string;
  createdAt: string;
  title: string;
  subject: string;
  country?: string;
  language?: string;
  stage: EducationStage;
  grade: string;
  term: AcademicTerm;
  overview: string;
  learningObjectives: string[];
  summarySections: SummarySection[];
  keyTerms: KeyTerm[];
  commonMistakes?: string[];
  mindMap: MindMapNode;
  quiz: QuizQuestion[];
  videos: YouTubeVideoItem[];
  googleSources: GoogleSource[];
  usedSearchFallback?: boolean;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  sources?: GoogleSource[];
}
