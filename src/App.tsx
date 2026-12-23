import React, { useState, useEffect, useMemo, useRef, ChangeEvent } from 'react';
import { QUESTION_BANK } from './questions';
import { Question, ExamQuestion, QuizMode, UserAnswers } from './types';
import { IS_GATEWAY_ENABLED } from './gateway-config';
import { QuizCard } from './components/QuizCard';
import { db } from './firebase';
import { collection, doc, setDoc, getDoc, getDocs, onSnapshot, query, orderBy, writeBatch, serverTimestamp, deleteDoc, increment } from 'firebase/firestore';
import { QuizReview } from './components/QuizReview';
import logoImg from './Logo.png';
import logo2Img from './Logo2.png';
import { 
  Award, 
  Clock, 
  HelpCircle, 
  Play, 
  BookOpen, 
  CheckCircle2, 
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  BookMarked,
  Layers,
  Sparkles,
  Info,
  Menu,
  X,
  Plus,
  AlertCircle,
  Trash2,
  Calendar,
  User,
  LogOut,
  Eye,
  EyeOff,
  ChevronDown,
  GripVertical,
  Download,
  Sun,
  Moon,
  ExternalLink,
  UserPlus,
  Users,
  ShieldCheck,
  Pencil,
  Check,
  FileSpreadsheet,
  XCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

const INITIAL_ALLOWED_USERS: string[] = [
  '1_Huỳnh Công Đầy',
  '2_Nguyễn Hồng Phúc',
  '3_Ngô Tấn Hoàng',
  '4_Trần Trúc Việt',
  '5_Trần Văn Đoàn',
  '6_Nguyễn Hữu Nghĩa',
  '7_Nguyễn Văn Trọng',
  '8_Lê Hoàng Minh',
  '9_Lê Hữu Tâm',
  '10_Lê Thanh Tâm',
  '11_Đặng Văn Lắm',
  '12_Đặng An Khang',
  '14_Văng Viết Minh',
  '15_Lê Thanh Dũng',
  '16_Huỳnh Nguyễn Huy Phúc',
  '17_Vũ Anh Quân',
  '18_Lại Thị Lan Hương',
  '19_Lê Văn Mạnh',
  '20_Đỗ Minh Hiển',
  '21_Trần Trí Dũng',
  '22_Phạm Trần Hoàng Chương',
  '23_Nguyễn Văn Mại',
  '24_Nguyễn Minh Hiếu',
  'Admin-AMT',
  'TPĐĐ',
  'A010666',
  'A000394',
  'B963400',
  'C007818'
];

// Fisher-Yates shuffle algorithm
function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const formatSubmitDateTime = (date: Date): string => {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yy = String(date.getFullYear()).slice(-2);
  const HH = String(date.getHours()).padStart(2, '0');
  const MM = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yy} ${HH}:${MM}`;
};

const formatDuration = (secs: number | undefined): string => {
  if (secs === undefined || isNaN(secs)) return '--:--';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

interface HistoryRecord {
  id?: string;
  name: string;
  examTitle: string;
  time: string;
  score: string;
  duration?: number;
  mode?: string;
  rawTimestamp?: number;
}

const parseHistoryTimeStr = (timeStr: string): number => {
  if (!timeStr) return 0;
  const parts = timeStr.trim().split(' ');
  if (parts.length >= 1) {
    const dateParts = parts[0].split('/');
    if (dateParts.length === 3) {
      const day = parseInt(dateParts[0], 10);
      const month = parseInt(dateParts[1], 10) - 1;
      let year = parseInt(dateParts[2], 10);
      if (year < 100) year += 2000;
      let hour = 0;
      let minute = 0;
      if (parts[1]) {
        const timeParts = parts[1].split(':');
        if (timeParts.length >= 2) {
          hour = parseInt(timeParts[0], 10) || 0;
          minute = parseInt(timeParts[1], 10) || 0;
        }
      }
      const d = new Date(year, month, day, hour, minute);
      if (!isNaN(d.getTime())) return d.getTime();
    }
  }
  return 0;
};

const getRecordTimestamp = (h: HistoryRecord): number => {
  if (typeof h.rawTimestamp === 'number' && !isNaN(h.rawTimestamp) && h.rawTimestamp > 0) {
    return h.rawTimestamp;
  }
  return parseHistoryTimeStr(h.time);
};

const getDaysInMonth = (year: number, month: number): number => {
  return new Date(year, month, 0).getDate();
};

// Robust custom exam plain text parser
function parseCustomExamText(text: string): Question[] {
  let questionsPart = '';
  let answersPart = '';

  const dapAnIndex = text.toLowerCase().indexOf('đáp án:');
  if (dapAnIndex !== -1) {
    questionsPart = text.substring(0, dapAnIndex);
    answersPart = text.substring(dapAnIndex + 8);
  } else {
    questionsPart = text;
  }

  const lines = questionsPart.split('\n').map(l => l.trim()).filter(Boolean);
  
  let currentQuestionText = '';
  let optionsMap: Record<string, string> = {};
  const tempQuestionsList: { question: string; options: Record<string, string> }[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const optionMatch = line.match(/^([A-D])\s*[:\.]\s*(.*)/i);

    if (optionMatch) {
      const optionKey = optionMatch[1].toUpperCase();
      const optionText = optionMatch[2].trim();
      optionsMap[optionKey] = optionText;
    } else {
      // If we see a non-option line but already have some options saved, 
      // the previous question block is deemed complete.
      if (Object.keys(optionsMap).length > 0 && currentQuestionText) {
        tempQuestionsList.push({
          question: currentQuestionText,
          options: { ...optionsMap }
        });
        currentQuestionText = '';
        optionsMap = {};
      }

      let cleanLine = line;
      const matchesPrefix = line.match(/^(?:Câu\s*\d+\s*[:\.]|Câu\s*hỏi\s*\d*\s*[:\.]|Câu\s*\d+|^\d+[\.\):])\s*/i);
      if (matchesPrefix) {
        cleanLine = line.substring(matchesPrefix[0].length).trim();
      }
      
      if (currentQuestionText) {
        currentQuestionText += ' ' + cleanLine;
      } else {
        currentQuestionText = cleanLine;
      }
    }
  }

  if (currentQuestionText && Object.keys(optionsMap).length > 0) {
    tempQuestionsList.push({
      question: currentQuestionText,
      options: { ...optionsMap }
    });
  }

  // Parse answers map: e.g. "1A", "2B", "3C", "Câu 4: D", "5: B", etc.
  const answersMap: Record<number, 'A' | 'B' | 'C' | 'D'> = {};
  const answerLines = answersPart.split('\n').map(l => l.trim()).filter(Boolean);
  
  for (const line of answerLines) {
    const matches = line.matchAll(/(\d+)\s*[\.\):-]?\s*([A-D])/gi);
    for (const match of matches) {
      const qNum = parseInt(match[1], 10);
      const ansVal = match[2].toUpperCase() as 'A' | 'B' | 'C' | 'D';
      answersMap[qNum] = ansVal;
    }
  }

  const finalQuestions: Question[] = tempQuestionsList.map((item, index) => {
    const qNum = index + 1;
    const answer = answersMap[qNum] || 'A';
    return {
      id: qNum,
      question: item.question,
      options: {
        A: item.options['A'] || '',
        B: item.options['B'] || '',
        C: item.options['C'] || '',
        D: item.options['D'] || '',
      },
      answer
    };
  }).filter(q => q.question && (q.options.A || q.options.B || q.options.C || q.options.D));

  return finalQuestions;
}

export default function App() {
  // User Profile States & Authorized Users Whitelist
  const [userName, setUserName] = useState<string>('');
  const [tempName, setTempName] = useState<string>('');
  const [nameSubmitted, setNameSubmitted] = useState<boolean>(false);
  const [allowedUsers, setAllowedUsers] = useState<string[]>(() => {
    const local = localStorage.getItem('allowed_users');
    if (local) {
      try {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {}
    }
    return INITIAL_ALLOWED_USERS;
  });
  const [nameError, setNameError] = useState<string>('');
  const [showAddUserModal, setShowAddUserModal] = useState<boolean>(false);
  const [newUserAccount, setNewUserAccount] = useState<string>('');
  const [addUserError, setAddUserError] = useState<string>('');
  const [userFilterText, setUserFilterText] = useState<string>('');
  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editUserValue, setEditUserValue] = useState<string>('');
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });
  const [requireUserValidation, setRequireUserValidation] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('require_user_validation');
      if (stored !== null) return stored === 'true';
    } catch {}
    return true; // Mặc định bật kiểm duyệt
  });

  // Redirection Gate State
  const [gatewayUnlocked, setGatewayUnlocked] = useState<boolean>(() => {
    if (!IS_GATEWAY_ENABLED) {
      return true;
    }
    try {
      return localStorage.getItem('gateway_unlocked') === 'true';
    } catch {
      return false;
    }
  });
  const [gatewayCode, setGatewayCode] = useState<string>('');

  // Custom Exam States
  const [exams, setExams] = useState<any[]>(() => {
    const sysExam = {
      id: 'default',
      title: 'Sát hạch ĐĐV và Trưởng kíp TTĐK',
      creator: 'Hệ thống',
      createdAt: 'Mặc định',
      questions: QUESTION_BANK
    };
    try {
      const stored = localStorage.getItem('custom_exams');
      if (stored) {
        return [sysExam, ...JSON.parse(stored)];
      }
    } catch (e) {}
    return [sysExam];
  });
  const [selectedExamId, setSelectedExamId] = useState<string>('default');
  const [examsOrder, setExamsOrder] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('exams_order') || '[]');
    } catch {
      return [];
    }
  });
  const [dropdownOpen, setDropdownOpen] = useState<boolean>(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(true);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Excel Export Date Range Modal State
  const todayInit = new Date();
  const [showExportModal, setShowExportModal] = useState<boolean>(false);
  const [exportStartDay, setExportStartDay] = useState<number>(todayInit.getDate());
  const [exportStartMonth, setExportStartMonth] = useState<number>(todayInit.getMonth() + 1);
  const [exportStartYear, setExportStartYear] = useState<number>(todayInit.getFullYear());
  const [exportEndDay, setExportEndDay] = useState<number>(todayInit.getDate());
  const [exportEndMonth, setExportEndMonth] = useState<number>(todayInit.getMonth() + 1);
  const [exportEndYear, setExportEndYear] = useState<number>(todayInit.getFullYear());

  // Creation Modals & Inputs
  const [showAddExamModal, setShowAddExamModal] = useState<boolean>(false);
  const [showExamNamingStep, setShowExamNamingStep] = useState<boolean>(false);
  const [pasteText, setPasteText] = useState<string>('');
  const [customExamTitle, setCustomExamTitle] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [parsedQuestions, setParsedQuestions] = useState<Question[]>([]);

  // History state
  const [history, setHistory] = useState<HistoryRecord[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('quiz_history') || '[]');
    } catch {
      return [];
    }
  });

  // App Phase: 'intro' | 'quiz' | 'result'
  const [phase, setPhase] = useState<'intro' | 'quiz' | 'result'>('intro');
  const [logo2Error, setLogo2Error] = useState(false);
  const [showLogoModal, setShowLogoModal] = useState<boolean>(false);
  
  // Game Configuration Parameters
  const [targetCount, setTargetCount] = useState<number>(10);
  const [isCustomTarget, setIsCustomTarget] = useState<boolean>(false);
  const [customInputText, setCustomInputText] = useState<string>('');
  const [quizMode, setQuizMode] = useState<QuizMode>('exam');
  const [shuffleOptionsRule, setShuffleOptionsRule] = useState<boolean>(true);
  const [shuffleQuestionsRule, setShuffleQuestionsRule] = useState<boolean>(true);

  // Core Quiz State
  const [examQuestions, setExamQuestions] = useState<ExamQuestion[]>([]);
  const [userAnswers, setUserAnswers] = useState<UserAnswers>({});
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  
  // Sidebar visibility on mobile
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  // Timer States
  const [timeSpent, setTimeSpent] = useState<number>(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Visitor Counter State
  const [visitorCount, setVisitorCount] = useState<number | null>(null);
  const hasIncrementedRef = useRef<boolean>(false);

  useEffect(() => {
    if (hasIncrementedRef.current) return;
    hasIncrementedRef.current = true;

    const fetchAndIncrementCounter = async () => {
      try {
        const counterRef = doc(db, 'settings', 'visitor_counter');
        const sfDocCheck = await getDoc(counterRef);
        
        if (sfDocCheck.exists()) {
          // Atomically increment the count
          await setDoc(counterRef, { count: increment(1) }, { merge: true });
          // Fetch the fresh updated count
          const sfDocFresh = await getDoc(counterRef);
          if (sfDocFresh.exists()) {
            setVisitorCount(sfDocFresh.data().count || 1003);
          }
        } else {
          // Document does not exist, initialize it with a starting count
          let initialCount = 1003; // Seed starting from the current error's latest number to continue seamlessly
          try {
            const stored = localStorage.getItem('visitor_count');
            if (stored) {
              const parsed = parseInt(stored, 10);
              if (!isNaN(parsed) && parsed > initialCount) {
                initialCount = parsed;
              }
            }
          } catch (e) {}
          await setDoc(counterRef, { count: initialCount + 1 });
          setVisitorCount(initialCount + 1);
        }
      } catch (error) {
        console.error("Error updating visitor count in Firestore:", error);
        // Fallback to reading setting directly or default
        try {
          const stored = localStorage.getItem('visitor_count');
          if (stored) {
            const count = parseInt(stored, 10);
            if (!isNaN(count)) {
              setVisitorCount(count + 1);
              return;
            }
          }
        } catch (e) {}
        setVisitorCount(1003);
      }
    };

    fetchAndIncrementCounter();
  }, []);

  // Set page title once
  useEffect(() => {
    document.title = "Trắc Nghiệm Quy Trình Hệ Thống Điện";
  }, []);

  // Sync allowed users live from Firebase Firestore collection 'user'
  useEffect(() => {
    // Real-time listener for collection 'user'
    const unsubUserCol = onSnapshot(collection(db, 'user'), (snapshot) => {
      if (snapshot.empty) {
        return;
      }

      const individualDocs = snapshot.docs.filter((d) => d.id !== 'list');
      const listDoc = snapshot.docs.find((d) => d.id === 'list');

      let names: string[] = [];

      if (individualDocs.length > 0) {
        individualDocs.forEach((docSnap) => {
          const data = docSnap.data();
          const nameVal = (data.name || data.username || docSnap.id || '').trim();
          if (nameVal && nameVal !== 'list') {
            names.push(nameVal);
          }
        });
      } else if (listDoc && listDoc.exists()) {
        const data = listDoc.data();
        if (Array.isArray(data.list)) {
          data.list.forEach((item: any) => {
            if (typeof item === 'string' && item.trim() && item.trim() !== 'list') {
              names.push(item.trim());
            }
          });
        }
      }

      const uniqueNames = Array.from(new Set(names));

      if (uniqueNames.length > 0) {
        setAllowedUsers(uniqueNames);
        localStorage.setItem('allowed_users', JSON.stringify(uniqueNames));
      }
    }, (err) => {
      console.warn("Firestore subscription warning:", err);
      const local = localStorage.getItem('allowed_users');
      if (local) {
        try {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed) && parsed.length > 0) setAllowedUsers(parsed);
        } catch (e) {}
      }
    });

    return () => unsubUserCol();
  }, []);

  // Listen and sync user validation toggle live from Firebase Firestore
  useEffect(() => {
    const unsubAuthConfig = onSnapshot(doc(db, 'settings', 'auth_config'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (typeof data.requireUserValidation === 'boolean') {
          setRequireUserValidation(data.requireUserValidation);
          localStorage.setItem('require_user_validation', String(data.requireUserValidation));
        }
      }
    }, () => {});

    return () => unsubAuthConfig();
  }, []);

  // Listen and sync custom exams live from Firebase Firestore
  useEffect(() => {
    // Listen to real-time custom order
    const unsubOrder = onSnapshot(doc(db, 'settings', 'exam_order'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (Array.isArray(data.order)) {
          setExamsOrder(data.order);
          localStorage.setItem('exams_order', JSON.stringify(data.order));
        }
      }
    }, (error) => {
      console.error('Error fetching exams order from Firestore:', error);
    });

    const unsubscribe = onSnapshot(collection(db, 'exams'), (snapshot) => {
      const fbExams: any[] = [];
      let defaultMetadata: { title?: string; isHidden?: boolean } | null = null;
      
      snapshot.forEach((docRef) => {
        const data = docRef.data();
        if (docRef.id === 'default') {
          defaultMetadata = data;
        } else {
          fbExams.push({
            ...data,
            id: docRef.id
          });
        }
      });

      // Update titles dictionary live
      setCustomExamTitles((prev) => {
        const next = { ...prev };
        snapshot.forEach((docRef) => {
          const data = docRef.data();
          if (data.title) {
            next[docRef.id] = data.title;
          }
        });
        localStorage.setItem('custom_exam_titles', JSON.stringify(next));
        return next;
      });

      const baseSysExam = {
        id: 'default',
        title: defaultMetadata?.title || 'Sát hạch ĐĐV và Trưởng kíp TTĐK',
        creator: 'Hệ thống',
        createdAt: 'Mặc định',
        questions: QUESTION_BANK,
        isHidden: defaultMetadata?.isHidden ?? false
      };

      setExams([baseSysExam, ...fbExams]);
    }, (error) => {
      console.error('Error fetching exams from Firestore:', error);
    });

    return () => {
      unsubOrder();
      unsubscribe();
    };
  }, []);

  // Listen and sync submission history live from Firebase Firestore
  useEffect(() => {
    const q = query(collection(db, 'history'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fbHistory: HistoryRecord[] = [];
      snapshot.forEach((docRef) => {
        const data = docRef.data();
        let formattedTime = data.time || '';
        let rawTimestamp = 0;
        if (data.createdAt) {
          try {
            const createdDate = typeof data.createdAt.toDate === 'function'
              ? data.createdAt.toDate()
              : new Date(data.createdAt);
            if (!isNaN(createdDate.getTime())) {
              formattedTime = formatSubmitDateTime(createdDate);
              rawTimestamp = createdDate.getTime();
            }
          } catch (e) {
            console.error('Error parsing createdAt Date:', e);
          }
        }
        if (!rawTimestamp && formattedTime) {
          rawTimestamp = parseHistoryTimeStr(formattedTime);
        }
        fbHistory.push({
          id: docRef.id,
          name: data.name || 'Học viên',
          examTitle: data.examTitle || 'Đề thi',
          time: formattedTime,
          score: data.score || '',
          duration: data.duration !== undefined ? Number(data.duration) : undefined,
          mode: data.mode || 'Thi thử',
          rawTimestamp
        });
      });
      setHistory(fbHistory);
      localStorage.setItem('quiz_history', JSON.stringify(fbHistory));
    }, (error) => {
      console.error('Error fetching history:', error);
    });
    return () => unsubscribe();
  }, []);

  // User custom modifications (Rename)
  const [customExamTitles, setCustomExamTitles] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem('custom_exam_titles') || '{}');
    } catch {
      return {};
    }
  });

  const enrichedExams = useMemo(() => {
    const sorted = exams.map((ex) => ({
      ...ex,
      questions: ex.questions || [],
      title: customExamTitles[ex.id] || ex.title,
      isHidden: !!ex.isHidden,
    }));

    if (examsOrder && examsOrder.length > 0) {
      sorted.sort((a, b) => {
        const indexA = examsOrder.indexOf(a.id);
        const indexB = examsOrder.indexOf(b.id);
        if (indexA !== -1 && indexB !== -1) return indexA - indexB;
        if (indexA !== -1) return -1;
        if (indexB !== -1) return 1;
        return 0;
      });
    }
    return sorted;
  }, [exams, customExamTitles, examsOrder]);

  const getPracticeRanges = () => {
    const total = activeQuestionsCount;
    if (total <= 0) {
      return { r1: '1-1', r2: '1-1', r3: '1-1', s1: 1, e1: 1, s2: 1, e2: 1, s3: 1, e3: 1 };
    }
    
    let end1 = Math.round((total / 3) / 10) * 10;
    if (end1 < 10) end1 = Math.min(10, total);
    if (end1 >= total) end1 = Math.max(1, total - 2);

    let end2 = Math.round((2 * total / 3) / 10) * 10;
    if (end2 <= end1) end2 = Math.min(end1 + 10, total);
    if (end2 >= total) end2 = Math.max(end1 + 1, total - 1);

    const start1 = 1;
    const start2 = Math.min(end1 + 1, total);
    const start3 = Math.min(end2 + 1, total);
    const end3 = total;

    return {
      r1: `${start1}-${end1}`,
      r2: `${start2}-${end2}`,
      r3: `${start3}-${end3}`,
      s1: start1,
      e1: end1,
      s2: start2,
      e2: end2,
      s3: start3,
      e3: end3
    };
  };

  const isRangeSelected = (rStr: string) => {
    if (!isCustomTarget || !customInputText) return false;
    
    const partsCurrent = customInputText.split('-').map(p => parseInt(p.trim(), 10));
    const partsRange = rStr.split('-').map(p => parseInt(p, 10));
    
    if (partsCurrent.length === 2 && partsRange.length === 2) {
      return partsCurrent[0] === partsRange[0] && partsCurrent[1] === partsRange[1];
    }
    return false;
  };

  const visibleExams = useMemo(() => {
    if (userName === 'Admin-AMT') return enrichedExams;
    return enrichedExams.filter((e) => !e.isHidden);
  }, [enrichedExams, userName]);

  const activeExam = useMemo(() => {
    const current = enrichedExams.find((e) => e.id === selectedExamId);
    if (current && (userName === 'Admin-AMT' || !current.isHidden)) {
      return current;
    }
    const defaultVisible = enrichedExams.find((e) => !e.isHidden) || enrichedExams[0];
    return defaultVisible || { id: 'default', title: 'Sát hạch ĐĐV và Trưởng kíp TTĐK', questions: [], isHidden: false };
  }, [enrichedExams, selectedExamId, userName]);

  const [editingExamTitle, setEditingExamTitle] = useState<string>('');

  // Pre-select the top-most exam whenever the user logs in
  const hasSelectedOnLogin = useRef<boolean>(false);

  useEffect(() => {
    if (!nameSubmitted) {
      hasSelectedOnLogin.current = false;
      return;
    }

    if (nameSubmitted && !hasSelectedOnLogin.current && visibleExams.length > 0) {
      setSelectedExamId(visibleExams[0].id);
      hasSelectedOnLogin.current = true;
    }
  }, [nameSubmitted, visibleExams]);

  useEffect(() => {
    if (activeExam) {
      setEditingExamTitle(activeExam.title);
    }
  }, [activeExam]);

  const handleRenameExam = async (newTitle: string) => {
    if (!newTitle.trim()) return;
    const updatedTitles = {
      ...customExamTitles,
      [selectedExamId]: newTitle.trim(),
    };
    setCustomExamTitles(updatedTitles);
    localStorage.setItem('custom_exam_titles', JSON.stringify(updatedTitles));

    // Update in Firestore
    try {
      await setDoc(doc(db, 'exams', selectedExamId), {
        id: selectedExamId,
        title: newTitle.trim()
      }, { merge: true });
    } catch (err) {
      console.error('Error renaming exam in Firestore:', err);
    }
  };

  const handleToggleHideExam = async () => {
    const targetExam = exams.find((e) => e.id === selectedExamId);
    const isCurrentlyHidden = targetExam ? !!targetExam.isHidden : false;

    // Update in Firestore
    try {
      await setDoc(doc(db, 'exams', selectedExamId), {
        id: selectedExamId,
        isHidden: !isCurrentlyHidden
      }, { merge: true });
    } catch (err) {
      console.error('Error toggling hide exam in Firestore:', err);
    }
  };

  const handleDeleteExam = async () => {
    if (selectedExamId === 'default') {
      alert('Không thể xóa kỳ thi mặc định của hệ thống.');
      return;
    }
    if (window.confirm(`Bạn có chắc chắn muốn xóa vĩnh viễn kỳ thi "${activeExam.title}" trên cơ sở dữ liệu đám mây?`)) {
      try {
        await deleteDoc(doc(db, 'exams', selectedExamId));

        const storedExams = localStorage.getItem('custom_exams');
        let customExamsList = [];
        if (storedExams) {
          try {
            customExamsList = JSON.parse(storedExams);
          } catch (e) {}
        }
        const updatedCustomExams = customExamsList.filter((e: any) => e.id !== selectedExamId);
        localStorage.setItem('custom_exams', JSON.stringify(updatedCustomExams));

        // Sync exam order after deleting
        const nextOrder = examsOrder.filter(id => id !== selectedExamId);
        await handleUpdateExamsOrder(nextOrder);

        setSelectedExamId('default');
      } catch (err) {
        console.error('Error deleting exam from Firestore:', err);
        alert('Lỗi khi xóa kỳ thi: ' + (err instanceof Error ? err.message : String(err)));
      }
    }
  };

  const handleUpdateExamsOrder = async (newOrder: string[]) => {
    setExamsOrder(newOrder);
    localStorage.setItem('exams_order', JSON.stringify(newOrder));
    try {
      await setDoc(doc(db, 'settings', 'exam_order'), { order: newOrder }, { merge: true });
    } catch (err) {
      console.error('Error saving exams order to Firestore:', err);
    }
  };

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    e.dataTransfer.setData('text/plain', String(index));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
    
    const reordered = [...visibleExams];
    const draggedItem = reordered[draggedIndex];
    reordered.splice(draggedIndex, 1);
    reordered.splice(index, 0, draggedItem);
    
    setDraggedIndex(index);
    const orderIds = reordered.map((ex) => ex.id);
    setExamsOrder(orderIds);
  };

  const handleDragEnd = async () => {
    setDraggedIndex(null);
    const orderIds = visibleExams.map((ex) => ex.id);
    await handleUpdateExamsOrder(orderIds);
  };

  const activeQuestionsCount = activeExam?.questions?.length || 0;

  // Adjust targetCount if it exceeds available count
  useEffect(() => {
    if (targetCount > activeQuestionsCount) {
      setTargetCount(activeQuestionsCount);
    }
  }, [activeQuestionsCount, targetCount]);

  // When switching to practice mode or switching exams, default to custom range input and leave it empty
  useEffect(() => {
    if (quizMode === 'practice') {
      setCustomInputText('');
      setIsCustomTarget(true);
    }
  }, [quizMode, selectedExamId]);

  // Timer effect
  useEffect(() => {
    if (phase === 'quiz') {
      timerRef.current = setInterval(() => {
        setTimeSpent((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [phase]);

  // Helper to trigger confirmation modal dialog
  const askConfirmation = (title: string, message: string, action: () => void) => {
    setConfirmModal({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        action();
      }
    });
  };

  // Admin toggle for account moderation mode with confirmation dialog
  const handleToggleUserValidation = (newValue: boolean) => {
    const statusText = newValue ? 'BẬT' : 'TẮT';
    askConfirmation(
      "Xác nhận thay đổi chế độ kiểm duyệt",
      `Bạn có chắc chắn muốn ${statusText} chế độ kiểm duyệt tài khoản không? ${
        newValue 
          ? 'Khi BẬT: Chỉ những user có tên trong danh sách mới được phép truy cập làm bài.' 
          : 'Khi TẮT: Tất cả mọi người có thể tự do nhập tên và làm bài.'
      }`,
      async () => {
        setRequireUserValidation(newValue);
        localStorage.setItem('require_user_validation', String(newValue));
        try {
          await setDoc(doc(db, 'settings', 'auth_config'), { requireUserValidation: newValue }, { merge: true });
        } catch (err) {
          console.warn('Error saving requireUserValidation to Firestore:', err);
        }
      }
    );
  };

  // Name entry submission handler with verification against Firestore allowed users list
  const handleNameSubmit = () => {
    const trimmed = tempName.trim();
    if (!trimmed) {
      return;
    }

    if (requireUserValidation) {
      // BẬT kiểm duyệt: Chỉ những user có tên trong danh sách mới được phép vào
      const matchedUser = allowedUsers.find(
        (u) => u.trim().toLowerCase() === trimmed.toLowerCase()
      );

      if (!matchedUser) {
        setNameError('');
        return; // Màn hình giữ nguyên ("đứng yên màn hình", không xuất hiện thông báo lỗi)
      }

      setNameError('');
      setUserName(matchedUser);
      setNameSubmitted(true);
    } else {
      // TẮT kiểm duyệt: Cho phép tất cả mọi người tự do truy cập làm bài
      setNameError('');
      setUserName(trimmed);
      setNameSubmitted(true);
    }
  };

  // Admin function to add a new authorized account to Firestore with confirmation dialog
  const handleAddUserAccount = () => {
    const trimmed = newUserAccount.trim();
    if (!trimmed) {
      setAddUserError('Vui lòng nhập tên / mã tài khoản mới!');
      return;
    }

    const alreadyExists = allowedUsers.some(
      (u) => u.trim().toLowerCase() === trimmed.toLowerCase()
    );

    if (alreadyExists) {
      setAddUserError(`Tài khoản "${trimmed}" đã tồn tại trong danh sách!`);
      return;
    }

    askConfirmation(
      "Xác nhận thêm tài khoản",
      `Bạn có chắc chắn muốn thêm tài khoản "${trimmed}" vào danh sách được phép làm bài không?`,
      async () => {
        try {
          const updatedList = Array.from(new Set([...allowedUsers, trimmed]));
          // Save document into collection 'user'
          await setDoc(doc(db, 'user', trimmed), {
            name: trimmed,
            createdAt: new Date().toISOString()
          }, { merge: true });

          // Also update list summary document in collection 'user'
          await setDoc(doc(db, 'user', 'list'), { list: updatedList }, { merge: true });

          setAllowedUsers(updatedList);
          localStorage.setItem('allowed_users', JSON.stringify(updatedList));
          setNewUserAccount('');
          setAddUserError('');
        } catch (err) {
          console.warn('Lỗi khi lưu Firestore:', err);
          const updatedList = Array.from(new Set([...allowedUsers, trimmed]));
          setAllowedUsers(updatedList);
          localStorage.setItem('allowed_users', JSON.stringify(updatedList));
          setNewUserAccount('');
          setAddUserError('');
        }
      }
    );
  };

  // Admin function to delete an authorized account from Firestore with confirmation dialog
  const handleDeleteUser = (userToDelete: string) => {
    if (userToDelete === 'Admin-AMT') {
      alert('Không thể xóa tài khoản Quản trị viên hệ thống (Admin-AMT)!');
      return;
    }

    askConfirmation(
      "Xác nhận xóa tài khoản",
      `Bạn có chắc chắn muốn xóa tài khoản "${userToDelete}" khỏi danh sách được phép làm bài? Thay đổi này sẽ được đồng bộ ngay lập tức và không bị quay lại cái cũ.`,
      async () => {
        try {
          // Delete individual doc from Firestore
          await deleteDoc(doc(db, 'user', userToDelete));

          const updatedList = allowedUsers.filter((u) => u !== userToDelete);

          // Also update list summary document in collection 'user'
          await setDoc(doc(db, 'user', 'list'), { list: updatedList }, { merge: true });

          setAllowedUsers(updatedList);
          localStorage.setItem('allowed_users', JSON.stringify(updatedList));
        } catch (err) {
          console.warn('Lỗi khi xóa khỏi Firestore:', err);
          const updatedList = allowedUsers.filter((u) => u !== userToDelete);
          setAllowedUsers(updatedList);
          localStorage.setItem('allowed_users', JSON.stringify(updatedList));
        }
      }
    );
  };

  // Admin function to rename/edit an authorized account in Firestore with confirmation dialog
  const handleSaveEditUser = (oldName: string) => {
    const trimmed = editUserValue.trim();
    if (!trimmed) {
      alert('Tên tài khoản mới không được để trống!');
      return;
    }
    if (trimmed === oldName) {
      setEditingUser(null);
      return;
    }

    const alreadyExists = allowedUsers.some(
      (u) => u.toLowerCase() === trimmed.toLowerCase() && u !== oldName
    );
    if (alreadyExists) {
      alert(`Tài khoản "${trimmed}" đã tồn tại trong hệ thống!`);
      return;
    }

    askConfirmation(
      "Xác nhận thay đổi tên tài khoản",
      `Bạn có chắc chắn muốn đổi tên tài khoản "${oldName}" thành "${trimmed}" không? Mọi thay đổi sẽ được cập nhật đồng bộ vĩnh viễn trên Firebase.`,
      async () => {
        try {
          // Delete old doc
          await deleteDoc(doc(db, 'user', oldName));
          // Create new doc
          await setDoc(doc(db, 'user', trimmed), {
            name: trimmed,
            updatedAt: new Date().toISOString()
          }, { merge: true });

          const updatedList = allowedUsers.map((u) => (u === oldName ? trimmed : u));
          await setDoc(doc(db, 'user', 'list'), { list: updatedList }, { merge: true });

          setAllowedUsers(updatedList);
          localStorage.setItem('allowed_users', JSON.stringify(updatedList));
          setEditingUser(null);
          setEditUserValue('');
        } catch (err) {
          console.warn('Lỗi khi cập nhật Firestore:', err);
          const updatedList = allowedUsers.map((u) => (u === oldName ? trimmed : u));
          setAllowedUsers(updatedList);
          localStorage.setItem('allowed_users', JSON.stringify(updatedList));
          setEditingUser(null);
          setEditUserValue('');
        }
      }
    );
  };

  // Custom exam creation handler functions
  const handleParseAndPromptExamName = () => {
    if (!pasteText.trim()) {
      setErrorMsg('Vui lòng dán dữ liệu đề thi vào trước.');
      return;
    }

    const qs = parseCustomExamText(pasteText);
    if (qs.length === 0) {
      setErrorMsg('Không tìm thấy câu hỏi hợp lệ nào trong dữ liệu dán vào. Vui lòng dán theo đúng dạng đề yêu cầu.');
      return;
    }

    setParsedQuestions(qs);
    setErrorMsg('');
    setCustomExamTitle('');
    setShowExamNamingStep(true);
  };

  const handleFinalCreateExam = async () => {
    if (!customExamTitle.trim() || parsedQuestions.length === 0) return;

    const now = new Date();
    const dateTimeStr = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;

    const newExam = {
      id: 'exam_' + Date.now(),
      title: customExamTitle.trim(),
      creator: userName || 'Admin-AMT',
      createdAt: dateTimeStr,
      questions: parsedQuestions,
      isHidden: false
    };

    // Save to Firestore
    try {
      await setDoc(doc(db, 'exams', newExam.id), {
        id: newExam.id,
        title: newExam.title,
        creator: newExam.creator,
        createdAt: newExam.createdAt,
        questions: newExam.questions,
        isHidden: false
      });
    } catch (err) {
      console.error('Error saving exam to Firestore:', err);
    }

    // Update synchronized exam order so the new exam appears at the top
    const nextOrder = [newExam.id, ...examsOrder.filter(id => id !== newExam.id)];
    handleUpdateExamsOrder(nextOrder);

    const storedExams = localStorage.getItem('custom_exams');
    let customExamsList = [];
    try {
      if (storedExams) {
        customExamsList = JSON.parse(storedExams);
      }
    } catch (e) {}

    const updatedCustomExams = [newExam, ...customExamsList];
    localStorage.setItem('custom_exams', JSON.stringify(updatedCustomExams));

    const defaultExam = {
      id: 'default',
      title: 'Sát hạch ĐĐV và Trưởng kíp TTĐK',
      creator: 'Hệ thống',
      createdAt: 'Mặc định',
      questions: QUESTION_BANK,
      isHidden: false
    };

    setExams([defaultExam, ...updatedCustomExams]);
    setSelectedExamId(newExam.id);

    // Reset modals
    setShowExamNamingStep(false);
    setShowAddExamModal(false);
    setPasteText('');
    setCustomExamTitle('');
    setParsedQuestions([]);
    setErrorMsg('');
  };

  // Start the Exam Session
  const handleStartQuiz = () => {
    const activeExam = enrichedExams.find((e) => e.id === selectedExamId) || enrichedExams[0] || { id: 'default', title: '', questions: [] };
    const sourceQuestions: Question[] = activeExam.questions || [];

    if (quizMode === 'practice' && isCustomTarget) {
      if (!customInputText.trim()) {
        alert("Vui lòng nhập khoảng câu hỏi muốn ôn tập (ví dụ: 25-50) hoặc chọn một phần có sẵn bên dưới.");
        return;
      }
      if (!customInputText.includes('-')) {
        alert("Vui lòng nhập khoảng câu hỏi theo định dạng 'Bắt đầu - Kết thúc' (ví dụ: 25-50).");
        return;
      }
      const parts = customInputText.split('-');
      if (parts.length !== 2) {
        alert("Vui lòng nhập khoảng câu hỏi theo định dạng 'Bắt đầu - Kết thúc' (ví dụ: 25-50).");
        return;
      }
      const startVal = parseInt(parts[0].trim(), 10);
      const endVal = parseInt(parts[1].trim(), 10);
      if (isNaN(startVal) || isNaN(endVal) || startVal < 1 || endVal < 1) {
        alert("Khoảng câu hỏi phải là các số nguyên dương (ví dụ: 25-50).");
        return;
      }
      if (startVal > sourceQuestions.length || endVal > sourceQuestions.length) {
        alert(`Số câu hỏi vượt quá tổng số câu trong bộ đề (${sourceQuestions.length} câu). Vui lòng nhập lại.`);
        return;
      }
    }

    // 1. Filter and choose questions from current exam
    let selectedQuestions: Question[] = [];
    if (quizMode === 'practice' && isCustomTarget && customInputText.includes('-')) {
      const parts = customInputText.split('-');
      let startIdx = 0;
      let endIdx = sourceQuestions.length - 1;

      if (parts.length === 2) {
        const startVal = parseInt(parts[0].trim(), 10);
        const endVal = parseInt(parts[1].trim(), 10);

        if (!isNaN(startVal) && startVal >= 1) {
          startIdx = Math.min(startVal - 1, sourceQuestions.length - 1);
        }
        if (!isNaN(endVal) && endVal >= 1) {
          endIdx = Math.min(endVal - 1, sourceQuestions.length - 1);
        }
      }

      // Ensure startIdx <= endIdx
      if (startIdx > endIdx) {
        const temp = startIdx;
        startIdx = endIdx;
        endIdx = temp;
      }

      const slicedOriginal = sourceQuestions.slice(startIdx, endIdx + 1);

      if (shuffleQuestionsRule) {
        selectedQuestions = shuffleArray(slicedOriginal);
      } else {
        selectedQuestions = slicedOriginal;
      }
    } else {
      // Adjust target count dynamically to prevent exceeding available size
      let countNum = sourceQuestions.length;
      if (isCustomTarget) {
        const parsedVal = parseInt(customInputText, 10);
        if (!isNaN(parsedVal) && parsedVal > 0) {
          countNum = Math.min(parsedVal, sourceQuestions.length);
        } else {
          countNum = sourceQuestions.length;
        }
      } else {
        countNum = Math.min(targetCount, sourceQuestions.length);
      }

      if (shuffleQuestionsRule) {
        selectedQuestions = shuffleArray(sourceQuestions).slice(0, countNum);
      } else {
        selectedQuestions = [...sourceQuestions].slice(0, countNum);
      }
    }

    // 2. Wrap into ExamQuestion, shuffling choices if configured
    const prepared: ExamQuestion[] = selectedQuestions.map((q) => {
      const originalOpts = [
        { text: q.options.A, originalKey: 'A' },
        { text: q.options.B, originalKey: 'B' },
        { text: q.options.C, originalKey: 'C' },
        { text: q.options.D, originalKey: 'D' },
      ];

      // Check if the question contains options like "Cả ...", "đều đúng", "đều sai", "đáp án trên", etc., or combinations of A, B, C, D (e.g., A và B, B & C)
      const hasSpecialAnswers = [q.options.A, q.options.B, q.options.C, q.options.D].some((text) => {
        if (!text) return false;
        const lower = text.toLowerCase().trim();
        // Check for specific Vietnamese keywords indicating combinations or reference to other options
        const hasKeywords = (
          lower.startsWith('cả') ||
          lower.includes(' cả ') ||
          lower.includes('đều đúng') ||
          lower.includes('đều sai') ||
          lower.includes('đáp án trên') ||
          lower.includes('phương án trên') ||
          lower.includes('câu trên') ||
          (lower.includes('tất cả') && (lower.includes('đúng') || lower.includes('sai')))
        );

        // Regex to match combinations like "A và B", "A hoặc B", "A & B", "A, B, C", "A,B,C" (case-insensitive)
        const combinationRegex = /\b[A-D]\b\s*(?:và|hoặc|&|,)\s*\b[A-D]\b/i;
        const hasCombinations = combinationRegex.test(text);

        return hasKeywords || hasCombinations;
      });

      const shouldShuffle = shuffleOptionsRule && !hasSpecialAnswers;
      const shuffledOpts = shouldShuffle ? shuffleArray(originalOpts) : originalOpts;

      return {
        ...q,
        shuffledOptions: shuffledOpts,
      } as ExamQuestion;
    });

    setExamQuestions(prepared);
    setUserAnswers({});
    setCurrentIndex(0);
    setTimeSpent(0);
    setPhase('quiz');
    setSidebarOpen(false);
  };

  // Answer selection callback
  const handleSelectAnswer = (optionKey: 'A' | 'B' | 'C' | 'D') => {
    setUserAnswers((prev) => {
      const updated = { ...prev, [currentIndex]: optionKey };
      
      // In practice mode, don't auto-advance immediately to let user digest explanation.
      // In exam/thi-thử mode, we can optionally auto-advance to next question if it is not the last one
      if (quizMode === 'exam' && currentIndex < examQuestions.length - 1) {
        setTimeout(() => {
          setCurrentIndex((idx) => Math.min(idx + 1, examQuestions.length - 1));
        }, 300);
      }
      
      return updated;
    });
  };

  // Skip / Navigation functions
  const handlePrevious = () => {
    setCurrentIndex((prev) => Math.max(prev - 1, 0));
  };

  const handleNext = () => {
    setCurrentIndex((prev) => Math.min(prev + 1, examQuestions.length - 1));
  };

  // Submit and open results screen
  const handleSubmitQuiz = async () => {
    // Confirm logic
    const unansweredCount = examQuestions.length - Object.keys(userAnswers).filter(k => userAnswers[Number(k)] !== null).length;
    
    if (unansweredCount > 0) {
      const confirmSubmit = window.confirm(`Bạn còn ${unansweredCount} câu chưa trả lời. Bạn có chắc muốn nộp bài?`);
      if (!confirmSubmit) return;
    }

    // Save submission records immediately
    let correctCount = 0;
    examQuestions.forEach((q, index) => {
      const ans = userAnswers[index];
      if (ans === q.answer) {
        correctCount++;
      }
    });

    const activeExam = enrichedExams.find((e) => e.id === selectedExamId) || enrichedExams[0];
    const now = new Date();
    const formattedTime = formatSubmitDateTime(now);
    
    const newRecord: HistoryRecord = {
      name: userName || 'Học viên',
      examTitle: activeExam.title,
      time: formattedTime,
      score: `${correctCount}/${examQuestions.length}`,
      duration: timeSpent,
      mode: quizMode === 'exam' ? 'Thi thử' : 'Ôn tập',
      rawTimestamp: now.getTime()
    };

    // Save to Firestore history collection
    try {
      const historyRef = doc(collection(db, 'history'));
      await setDoc(historyRef, {
        name: userName || 'Học viên',
        examTitle: activeExam.title,
        time: formattedTime,
        score: `${correctCount}/${examQuestions.length}`,
        duration: timeSpent,
        mode: quizMode === 'exam' ? 'Thi thử' : 'Ôn tập',
        createdAt: serverTimestamp()
      });
    } catch (err) {
      console.error('Error saving history record to Firestore:', err);
    }

    const savedHistory = JSON.parse(localStorage.getItem('quiz_history') || '[]');
    const updatedHistory = [newRecord, ...savedHistory];
    localStorage.setItem('quiz_history', JSON.stringify(updatedHistory));
    setHistory(updatedHistory);

    setPhase('result');
  };

  const exportYearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years = new Set<number>([currentYear - 1, currentYear, currentYear + 1]);
    history.forEach((h) => {
      const ts = getRecordTimestamp(h);
      if (ts > 0) {
        years.add(new Date(ts).getFullYear());
      }
    });
    return Array.from(years).sort((a, b) => a - b);
  }, [history]);

  const setExportRangeFromDates = (start: Date, end: Date) => {
    setExportStartDay(start.getDate());
    setExportStartMonth(start.getMonth() + 1);
    setExportStartYear(start.getFullYear());
    setExportEndDay(end.getDate());
    setExportEndMonth(end.getMonth() + 1);
    setExportEndYear(end.getFullYear());
  };

  const handleOpenExportModal = () => {
    const timestamps = history.map(getRecordTimestamp).filter((ts) => ts > 0);
    if (timestamps.length > 0) {
      const minDate = new Date(Math.min(...timestamps));
      const maxDate = new Date(Math.max(...timestamps));
      setExportRangeFromDates(minDate, maxDate);
    } else {
      const now = new Date();
      setExportRangeFromDates(now, now);
    }
    setShowExportModal(true);
  };

  const applyExportPreset = (preset: 'all' | 'today' | '7days' | '30days' | 'thisMonth') => {
    const now = new Date();
    if (preset === 'all') {
      const timestamps = history.map(getRecordTimestamp).filter((ts) => ts > 0);
      if (timestamps.length > 0) {
        setExportRangeFromDates(new Date(Math.min(...timestamps)), new Date(Math.max(...timestamps)));
      } else {
        setExportRangeFromDates(now, now);
      }
    } else if (preset === 'today') {
      setExportRangeFromDates(now, now);
    } else if (preset === '7days') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      setExportRangeFromDates(start, now);
    } else if (preset === '30days') {
      const start = new Date(now);
      start.setDate(now.getDate() - 29);
      setExportRangeFromDates(start, now);
    } else if (preset === 'thisMonth') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setExportRangeFromDates(start, now);
    }
  };

  const exportRangeInfo = useMemo(() => {
    const clampedStartDay = Math.min(exportStartDay, getDaysInMonth(exportStartYear, exportStartMonth));
    const clampedEndDay = Math.min(exportEndDay, getDaysInMonth(exportEndYear, exportEndMonth));
    const startTs = new Date(exportStartYear, exportStartMonth - 1, clampedStartDay, 0, 0, 0, 0).getTime();
    const endTs = new Date(exportEndYear, exportEndMonth - 1, clampedEndDay, 23, 59, 59, 999).getTime();
    const isInvalidRange = startTs > endTs;
    const filtered = isInvalidRange
      ? []
      : history.filter((h) => {
          const ts = getRecordTimestamp(h);
          return ts >= startTs && ts <= endTs;
        });

    const pad2 = (n: number) => String(n).padStart(2, '0');
    const startLabel = `${pad2(clampedStartDay)}/${pad2(exportStartMonth)}/${exportStartYear}`;
    const endLabel = `${pad2(clampedEndDay)}/${pad2(exportEndMonth)}/${exportEndYear}`;
    const startFile = `${pad2(clampedStartDay)}-${pad2(exportStartMonth)}-${exportStartYear}`;
    const endFile = `${pad2(clampedEndDay)}-${pad2(exportEndMonth)}-${exportEndYear}`;

    return {
      clampedStartDay,
      clampedEndDay,
      startTs,
      endTs,
      isInvalidRange,
      filtered,
      startLabel,
      endLabel,
      startFile,
      endFile
    };
  }, [history, exportStartDay, exportStartMonth, exportStartYear, exportEndDay, exportEndMonth, exportEndYear]);

  const handleConfirmExportExcel = () => {
    if (exportRangeInfo.isInvalidRange || exportRangeInfo.filtered.length === 0) return;

    const sortedHistory = [...exportRangeInfo.filtered].sort((a, b) => {
      return getRecordTimestamp(a) - getRecordTimestamp(b);
    });

    const headers = [
      'Tên học viên',
      'Kỳ thi đã thi',
      'Chế độ làm bài',
      'Ngày giờ nộp bài',
      'Thời gian làm bài',
      'Kết quả',
      'Điểm (%)',
      'Đánh giá'
    ];

    const rows = sortedHistory.map(h => {
      let percentStr = '00';
      let evaluation = 'KHÔNG ĐẠT';
      if (h.score) {
        const parts = h.score.split('/');
        if (parts.length === 2 && parts[1]) {
          const correct = parseInt(parts[0], 10);
          const total = parseInt(parts[1], 10);
          if (!isNaN(correct) && !isNaN(total) && total > 0) {
            const pct = Math.round((correct / total) * 100);
            percentStr = String(pct);
            evaluation = pct >= 80 ? 'ĐẠT' : 'KHÔNG ĐẠT';
          }
        }
      }

      let durStr = '';
      if (h.duration !== undefined && !isNaN(h.duration)) {
        const hr = Math.floor(h.duration / 3600);
        const mn = Math.floor((h.duration % 3600) / 60);
        const sc = h.duration % 60;
        if (hr > 0) {
          durStr = `${hr} giờ ${mn} phút ${sc} giây`;
        } else {
          durStr = `${mn} phút ${sc} giây`;
        }
      } else {
        durStr = '--';
      }
      const scoreValue = h.score && h.score.includes('/') ? `="${h.score}"` : h.score;

      return [
        h.name,
        h.examTitle,
        h.mode || 'Thi thử',
        h.time,
        durStr,
        scoreValue,
        percentStr,
        evaluation
      ];
    });

    const csvContent = [
      headers.join(','),
      ...rows.map(r => r.map(val => `"${String(val).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Lich_su_nop_bai_${exportRangeInfo.startFile}_den_${exportRangeInfo.endFile}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setShowExportModal(false);
  };

  // Format second state counter to readable presentation
  const formatTimerLabel = (secs: number) => {
    const mm = Math.floor(secs / 60);
    const ss = secs % 60;
    return `${mm < 10 ? '0' : ''}${mm}:${ss < 10 ? '0' : ''}${ss}`;
  };

  // Score count during quiz
  const answeredCount = Object.keys(userAnswers).length;

  const containerStyle = isDarkMode ? {
    background: `radial-gradient(ellipse 80% 50% at 15% 0%, rgba(56, 189, 248, 0.14), transparent 55%),
                 radial-gradient(ellipse 70% 50% at 85% 20%, rgba(99, 102, 241, 0.14), transparent 50%),
                 radial-gradient(ellipse 60% 45% at 50% 100%, rgba(16, 185, 129, 0.08), transparent 55%),
                 #060b14`,
    color: 'white'
  } : {
    background: `radial-gradient(ellipse 80% 45% at 15% 0%, rgba(79, 70, 229, 0.08), transparent 55%),
                 radial-gradient(ellipse 70% 45% at 85% 15%, rgba(14, 165, 233, 0.08), transparent 50%),
                 #f4f7fb`,
    color: '#0f172a'
  };

  return (
    <div
      id="quiz-root-wrapper"
      className={`min-h-screen flex flex-col font-sans relative overflow-x-hidden transition-colors duration-300 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}
      style={containerStyle}
    >
      {/* Subtle architectural grid & ambient glow */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute inset-0 app-grid-pattern opacity-80" />
        {isDarkMode && (
          <>
            <div className="absolute -top-40 left-[12%] h-[32rem] w-[32rem] rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.14),transparent_68%)] blur-3xl" />
            <div className="absolute top-[25%] right-[-6%] h-[28rem] w-[28rem] rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.13),transparent_70%)] blur-3xl" />
            <div className="absolute -bottom-32 left-[35%] h-[28rem] w-[34rem] rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.09),transparent_70%)] blur-3xl" />
          </>
        )}
      </div>

      {/* Upper Navigation Bar */}
      <header
        id="app-global-header"
        className={`sticky top-0 z-40 shrink-0 h-[68px] flex items-center transition-colors duration-300 border-b ${
          isDarkMode
            ? 'bg-[#060b14]/80 border-white/[0.08] backdrop-blur-xl shadow-[0_4px_24px_-8px_rgba(0,0,0,0.6)]'
            : 'bg-white/85 border-slate-200/80 backdrop-blur-xl shadow-[0_2px_16px_-8px_rgba(15,23,42,0.08)]'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            {!logo2Error ? (
              <div className={`w-10 h-10 rounded-xl overflow-hidden border flex items-center justify-center transition-colors duration-300 shadow-xs ${
                isDarkMode ? 'border-white/15 bg-white/10' : 'border-slate-200 bg-white'
              }`}>
                <img
                  src={logo2Img}
                  alt="Logo 2"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  onError={() => setLogo2Error(true)}
                />
              </div>
            ) : (
              <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-xl text-white flex items-center justify-center font-extrabold text-sm tracking-tight shadow-sm">
                E
              </div>
            )}
            <div className="flex flex-col items-center justify-center text-center font-serif">
              <p className={`text-[10.5px] sm:text-[12.5px] font-medium uppercase tracking-wide leading-tight transition-colors duration-300 ${
                isDarkMode ? 'text-slate-300' : 'text-slate-700'
              }`}>
                CÔNG TY ĐIỆN LỰC AN GIANG
              </p>
              <p className={`text-[11.5px] sm:text-[13.5px] font-bold uppercase tracking-wide leading-tight mt-0.5 transition-colors duration-300 ${
                isDarkMode ? 'text-white' : 'text-slate-900'
              }`}>
                PHÒNG ĐIỀU ĐỘ
              </p>
              <div className={`w-14 h-[1.5px] mt-1 rounded-full transition-colors duration-300 ${
                isDarkMode ? 'bg-gradient-to-r from-transparent via-sky-400 to-transparent' : 'bg-gradient-to-r from-transparent via-indigo-600 to-transparent'
              }`} />
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-5">
            {phase === 'quiz' && (
              <>
                {/* Progress bar in navbar */}
                <div className="hidden md:flex flex-col items-end">
                  <span className={`text-[10px] uppercase tracking-wider font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Tiến độ hoàn thành
                  </span>
                  <div className="flex items-center gap-3 mt-0.5">
                    <span className={`text-xs font-semibold tabular-nums whitespace-nowrap ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                      Câu {currentIndex + 1} / {examQuestions.length}
                    </span>
                    <div className={`w-36 h-2 rounded-full overflow-hidden ${isDarkMode ? 'bg-white/10' : 'bg-slate-200/80'}`}>
                      <div
                        className="bg-gradient-to-r from-indigo-500 to-sky-400 h-full rounded-full transition-all duration-300"
                        style={{ width: `${((currentIndex + 1) / examQuestions.length) * 100}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className={`h-8 w-px hidden md:block ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`} />

                {/* Timer Clock display */}
                <div id="exam-dashboard-timer" className="flex flex-col items-end">
                  <span className={`hidden sm:block text-[10px] uppercase tracking-wider font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Thời gian
                  </span>
                  <span className={`text-base sm:text-lg font-mono font-bold tabular-nums leading-tight ${isDarkMode ? 'text-sky-300' : 'text-indigo-700'}`}>
                    {formatTimerLabel(timeSpent)}
                  </span>
                </div>

                {/* Mobile sidebar toggle button */}
                <button
                  onClick={() => setSidebarOpen(!sidebarOpen)}
                  className={`lg:hidden p-2 rounded-xl border transition-colors cursor-pointer ${
                    isDarkMode
                      ? 'bg-white/5 border-white/10 text-white hover:bg-white/10'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                  aria-label="Mở sơ đồ câu hỏi"
                >
                  <Menu className="w-5 h-5" />
                </button>
              </>
            )}

            {/* Dark/Light mode Toggle Switch */}
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold uppercase tracking-wider transition-all duration-200 cursor-pointer border whitespace-nowrap shrink-0 ${
                isDarkMode
                  ? 'bg-white/[0.06] hover:bg-white/[0.12] text-amber-300 border-white/10 hover:border-white/20'
                  : 'bg-slate-100 hover:bg-indigo-50 text-indigo-700 border-slate-200 hover:border-indigo-200'
              }`}
              title={isDarkMode ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
            >
              {isDarkMode ? (
                <>
                  <Moon className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden sm:inline">Tối</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 fill-current text-amber-500" />
                  <span className="hidden sm:inline">Sáng</span>
                </>
              )}
            </button>

            {userName && (
              <div className="flex items-center gap-2 shrink-0">
                {userName === 'Admin-AMT' && (
                  <button
                    onClick={() => {
                      setShowAddUserModal(true);
                      setAddUserError('');
                      setNewUserAccount('');
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition shadow-xs cursor-pointer whitespace-nowrap border ${
                      isDarkMode
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    }`}
                    title="Thêm tài khoản được phép làm bài"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Thêm tài khoản</span>
                  </button>
                )}
                <div className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
                  isDarkMode
                    ? 'bg-indigo-500/12 border-indigo-400/25 text-indigo-200'
                    : 'bg-indigo-50/90 border-indigo-200/80 text-indigo-800'
                }`}>
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <span className="truncate max-w-[110px] sm:max-w-[150px]">{(userName === 'Admin-AMT' || userName === 'TPĐĐ') ? '\u00A0' : userName}</span>
                  {userName === 'Admin-AMT' && (
                    <span className="rainbow-pill rounded-md text-[9px] px-2 py-0.5 font-extrabold uppercase tracking-widest flex items-center justify-center shrink-0">Admin</span>
                  )}
                  <button
                    onClick={() => {
                      setUserName('');
                      setNameSubmitted(false);
                    }}
                    className={`p-1 rounded-lg transition cursor-pointer ${
                      isDarkMode ? 'hover:bg-white/10 text-slate-400 hover:text-rose-400' : 'hover:bg-indigo-100 text-slate-500 hover:text-rose-600'
                    }`}
                    title="Đổi tên đăng nhập"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Arena */}
      <main className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8 flex flex-col justify-start">
        <AnimatePresence mode="wait">

          {/* Phase 1: Welcome & Intro configuration panel */}
          {phase === 'intro' && (
            <div className={`w-full flex flex-col items-center ${!nameSubmitted && gatewayUnlocked ? 'pt-6 sm:pt-10 md:pt-14 pb-10 gap-8' : 'gap-8 pb-12'}`}>
              {!gatewayUnlocked ? (
                /* Redirection Interstitial Gate */
                <motion.div
                  key="gateway-screen"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -16 }}
                  id="gateway-container"
                  className={`relative max-w-xl mx-auto w-full rounded-3xl p-8 sm:p-12 text-center transition-all duration-300 ${
                    isDarkMode ? 'glass-panel-dark text-white' : 'glass-panel-light text-slate-900'
                  } my-auto min-h-[320px] flex flex-col items-center justify-center`}
                >
                  {/* Top-right subtle capsule input */}
                  <div className="absolute top-4 right-4">
                    <input
                      type="text"
                      value={gatewayCode}
                      onChange={(e) => {
                        const val = e.target.value;
                        setGatewayCode(val);
                        if (val === '9630anh') {
                          setGatewayUnlocked(true);
                          try {
                            localStorage.setItem('gateway_unlocked', 'true');
                          } catch (err) {}
                        }
                      }}
                      className={`w-24 h-7 text-center font-mono text-xs rounded-full border outline-none transition-all ${
                        isDarkMode
                          ? 'bg-white/5 border-white/10 text-white focus:border-indigo-400/80 focus:ring-2 focus:ring-indigo-500/20'
                          : 'bg-slate-50 border-slate-200 text-slate-800 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100'
                      }`}
                      style={{ borderRadius: '9999px' }}
                    />
                  </div>

                  {/* Icon / Interstitial Header */}
                  <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-6 border transition-colors duration-300 ${
                    isDarkMode ? 'bg-indigo-500/15 border-indigo-400/25 text-indigo-300' : 'bg-indigo-50 border-indigo-200 text-indigo-600'
                  }`}>
                    <ExternalLink className="w-7 h-7" />
                  </div>

                  <h2 className={`text-xl sm:text-2xl font-extrabold tracking-tight mb-4 transition-colors duration-300 ${
                    isDarkMode ? 'text-white' : 'text-slate-900'
                  }`}>
                    Thông Báo Di Chuyển Trang Web
                  </h2>

                  <p className={`text-sm sm:text-base leading-relaxed mb-6 transition-colors duration-300 ${
                    isDarkMode ? 'text-slate-300' : 'text-slate-600'
                  }`}>
                    Trang web đã được chuyển sang link mới --&gt;{' '}
                    <a
                      href="https://tracnghiem-dta.vercel.app/"
                      className="inline-block font-extrabold text-sky-400 hover:text-sky-300 underline underline-offset-4 transition-all duration-200 break-all"
                    >
                      https://tracnghiem-dta.vercel.app/
                    </a>
                  </p>

                  <p className={`text-xs font-medium leading-normal max-w-sm ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Vui lòng nhấn vào liên kết phía trên để tự động chuyển hướng đến hệ thống mới.
                  </p>
                </motion.div>
              ) : (
                <>
                  <motion.div
                    key="intro-screen"
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                    id="intro-container"
                    className={`mx-auto w-full ${!nameSubmitted ? 'max-w-2xl space-y-8' : 'max-w-4xl space-y-7'}`}
                  >
              {/* Refined Hero Title Section */}
              <div className="text-center space-y-2.5 px-2">
                <span className={`text-xs sm:text-sm font-bold uppercase tracking-[0.26em] block transition-colors duration-300 ${
                  isDarkMode ? 'text-sky-300/80' : 'text-indigo-600/80'
                }`}>
                  CHƯƠNG TRÌNH
                </span>
                <h1 className={`text-2xl min-[380px]:text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight leading-[1.4] pt-3 pb-1 mx-auto text-balance transition-all duration-300 ${
                  isDarkMode
                    ? 'bg-gradient-to-r from-white via-sky-200 to-indigo-300 bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(99,102,241,0.28)]'
                    : 'bg-gradient-to-r from-slate-900 via-indigo-800 to-blue-700 bg-clip-text text-transparent'
                }`}>
                  ÔN LUYỆN TRẮC NGHIỆM
                </h1>
                <div className="flex items-center justify-center pt-1">
                  <div className={`h-[2px] w-20 rounded-full ${
                    isDarkMode ? 'bg-gradient-to-r from-transparent via-indigo-400 to-transparent' : 'bg-gradient-to-r from-transparent via-indigo-500 to-transparent'
                  }`} />
                </div>
              </div>

              {!nameSubmitted ? (
                /* Name collection view */
                <div className={`relative rounded-3xl p-6 sm:p-8 space-y-5 text-center transition-all duration-300 max-w-md mx-auto overflow-hidden ${
                  isDarkMode ? 'glass-panel-dark text-white' : 'glass-panel-light text-slate-900'
                }`}>
                  <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-400 via-indigo-500 to-emerald-400" />
                  <div className="flex flex-col items-center gap-3 pt-1">
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center border ${
                      isDarkMode
                        ? 'bg-indigo-500/15 border-indigo-400/30 text-indigo-300'
                        : 'bg-indigo-50 border-indigo-200/80 text-indigo-600'
                    }`}>
                      <User className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className={`text-lg font-extrabold tracking-wide uppercase transition-colors duration-300 ${
                        isDarkMode ? 'text-white' : 'text-slate-900'
                      }`}>
                        Nhập tên thí sinh
                      </h3>
                      <p className={`text-xs mt-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                        Sử dụng tài khoản được cấp để vào chương trình
                      </p>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <input
                      type="text"
                      value={tempName}
                      onChange={(e) => {
                        setTempName(e.target.value);
                        if (nameError) setNameError('');
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleNameSubmit(); }}
                      placeholder="Nhập User của bạn"
                      className={`w-full px-4 py-4 rounded-2xl text-base font-bold transition-all text-center focus:outline-none placeholder:font-medium ${
                        nameError
                          ? 'bg-rose-500/10 border-2 border-rose-500 text-rose-300'
                          : isDarkMode
                            ? 'bg-white/[0.05] border border-white/15 hover:border-indigo-400/60 focus:border-sky-400 focus:ring-4 focus:ring-sky-500/15 text-white placeholder:text-slate-500'
                            : 'bg-slate-50 border border-slate-200 hover:border-indigo-400 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 text-slate-900 placeholder:text-slate-400'
                      }`}
                      autoFocus
                    />
                    {nameError && (
                      <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-bold flex items-center justify-center gap-2 text-center">
                        <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                        <span>{nameError}</span>
                      </div>
                    )}
                    <button
                      onClick={handleNameSubmit}
                      className={`btn-shine w-full py-3.5 font-extrabold rounded-2xl transition-all cursor-pointer flex items-center justify-center gap-2 text-sm tracking-wide text-white ${
                        isDarkMode
                          ? 'bg-gradient-to-r from-indigo-500 via-blue-500 to-sky-500 hover:from-indigo-400 hover:to-sky-400 shadow-[0_12px_30px_-10px_rgba(56,189,248,0.55)]'
                          : 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 shadow-[0_12px_28px_-10px_rgba(79,70,229,0.5)]'
                      }`}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      VÀO ÔN LUYỆN
                    </button>
                  </div>
                </div>
              ) : (
                /* Normal configurations widget after name supplied */
                <>
                  <div className={`relative rounded-3xl p-5 sm:p-7 md:p-8 space-y-6 transition-all duration-300 ${
                    isDarkMode ? 'glass-panel-dark text-white' : 'glass-panel-light text-slate-900'
                  }`}>

                    {/* Header with Selector & Admin plus */}
                    <div className={`border-b pb-5 space-y-3 transition-colors duration-300 ${
                      isDarkMode ? 'border-white/10' : 'border-slate-200/80'
                    }`}>
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        {/* Left Side: Icon + Orange 'Chọn Bộ đề:' label with wave ripple + Doubled width dropdown */}
                        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
                          <div className={`p-2 rounded-xl border shrink-0 transition-colors ${
                            isDarkMode
                              ? 'bg-indigo-500/15 border-indigo-400/25 text-indigo-300'
                              : 'bg-indigo-50 border-indigo-200/80 text-indigo-600'
                          }`}>
                            <Layers className="w-4.5 h-4.5" />
                          </div>

                          <span className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-extrabold text-xs sm:text-sm orange-ripple-badge uppercase tracking-wider shrink-0 border ${
                            isDarkMode
                              ? 'text-amber-300 bg-amber-500/15 border-amber-400/40'
                              : 'text-amber-700 bg-amber-50 border-amber-400/60'
                          }`}>
                            <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping shrink-0" />
                            Chọn Bộ đề:
                          </span>

                          <div className="relative inline-block text-left flex-1 min-w-[240px] sm:min-w-[360px] max-w-[520px]">
                            <button
                              onClick={() => setDropdownOpen(!dropdownOpen)}
                              className={`w-full border text-xs sm:text-sm font-bold rounded-xl px-4 py-2.5 focus:outline-none cursor-pointer flex items-center justify-between gap-2 transition-all ${
                                isDarkMode
                                  ? 'bg-white/[0.05] hover:bg-white/[0.09] border-white/15 text-slate-100 focus:ring-2 focus:ring-sky-400/50'
                                  : 'bg-slate-50 hover:bg-white border-slate-200 text-slate-800 focus:ring-2 focus:ring-indigo-500/40 shadow-xs'
                              }`}
                              title="Nhấp vào để chọn hoặc sắp xếp kì thi"
                            >
                              <span className="truncate flex-1 text-left">{activeExam.title}</span>
                              <ChevronDown className={`w-4 h-4 shrink-0 transition-transform duration-200 ${dropdownOpen ? 'rotate-180' : ''} ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`} />
                            </button>

                            {dropdownOpen && (
                              <>
                                <div className="fixed inset-0 z-40" onClick={() => setDropdownOpen(false)} />
                                <div className={`absolute left-0 mt-2 z-50 min-w-[280px] w-full sm:w-[480px] max-w-[92vw] rounded-2xl shadow-2xl p-2.5 overflow-hidden border transition-all duration-200 ${
                                  isDarkMode
                                    ? 'bg-[#0d1526] border-white/15 text-white shadow-[0_20px_50px_rgba(0,0,0,0.65)]'
                                    : 'bg-white border-slate-200 text-slate-900 shadow-[0_20px_48px_-10px_rgba(15,23,42,0.18)]'
                                }`}>
                                  <div className={`text-[11px] font-bold px-3 py-2 border-b mb-1.5 flex items-center justify-between ${
                                    isDarkMode ? 'text-slate-400 border-white/10' : 'text-slate-500 border-slate-100'
                                  }`}>
                                    <span>Danh sách Bộ đề</span>
                                    {userName === 'Admin-AMT' && (
                                      <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold ${
                                        isDarkMode ? 'text-indigo-300 bg-indigo-500/15' : 'text-indigo-700 bg-indigo-50'
                                      }`}>kéo &amp; thả để sắp xếp</span>
                                    )}
                                  </div>
                                  <div className="max-h-64 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                                    {visibleExams.map((ex, index) => {
                                      const isActive = ex.id === selectedExamId;
                                      return (
                                        <div
                                          key={ex.id}
                                          draggable={userName === 'Admin-AMT'}
                                          onDragStart={(e) => handleDragStart(e, index)}
                                          onDragOver={(e) => handleDragOver(e, index)}
                                          onDragEnd={handleDragEnd}
                                          onDrop={(e) => e.preventDefault()}
                                          onClick={() => {
                                            setSelectedExamId(ex.id);
                                            setDropdownOpen(false);
                                          }}
                                          className={`group px-3 py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-between text-xs sm:text-[13px] gap-2 border select-none ${
                                            isActive
                                              ? isDarkMode
                                                ? 'bg-gradient-to-r from-indigo-500 to-blue-600 border-indigo-400/50 text-white font-bold shadow-md'
                                                : 'bg-indigo-600 border-indigo-600 text-white font-bold shadow-sm'
                                              : isDarkMode
                                                ? 'bg-transparent hover:bg-white/[0.06] border-transparent text-slate-300 hover:text-white font-medium'
                                                : 'bg-white hover:bg-slate-50 border-transparent text-slate-700 hover:text-slate-900 font-medium'
                                          } ${draggedIndex === index ? (isDarkMode ? 'opacity-40 scale-95 border-dashed border-indigo-400' : 'opacity-40 scale-95 border-dashed border-indigo-400') : ''}`}
                                        >
                                          <div className="flex items-center gap-2 min-w-0 flex-1">
                                            {userName === 'Admin-AMT' && (
                                              <div
                                                className={`cursor-grab active:cursor-grabbing shrink-0 p-1 rounded-md transition-colors ${
                                                  isActive
                                                    ? 'text-indigo-100 hover:text-white hover:bg-white/15'
                                                    : isDarkMode
                                                      ? 'text-slate-500 hover:text-indigo-300 hover:bg-white/10'
                                                      : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-100'
                                                }`}
                                                title="Nắm và kéo để sắp xếp"
                                                onClick={(e) => e.stopPropagation()}
                                              >
                                                <GripVertical className="w-3.5 h-3.5" />
                                              </div>
                                            )}
                                            <span className="truncate flex-1">{ex.title}</span>
                                          </div>

                                          <div className="flex items-center gap-1.5 shrink-0">
                                            {ex.isHidden && (
                                              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-0.5 leading-none ${
                                                isActive
                                                  ? 'bg-white/20 text-white'
                                                  : isDarkMode
                                                    ? 'bg-rose-500/15 text-rose-300 border border-rose-500/25'
                                                    : 'bg-rose-50 text-rose-600 border border-rose-200'
                                              }`} title="Kỳ thi đang ẩn với học viên">
                                                <EyeOff className="w-2.5 h-2.5" />
                                                Ẩn
                                              </span>
                                            )}
                                            <span className={`text-[11px] font-mono tabular-nums whitespace-nowrap px-2 py-0.5 rounded-md ${
                                              isActive
                                                ? 'bg-white/20 text-white'
                                                : isDarkMode
                                                  ? 'bg-white/[0.06] text-slate-400'
                                                  : 'bg-slate-100 text-slate-600'
                                            }`}>
                                              {(ex.questions || []).length} câu
                                            </span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              </>
                            )}
                          </div>

                          {userName === 'Admin-AMT' && (
                            <button
                              onClick={() => setShowAddExamModal(true)}
                              className={`p-2.5 rounded-xl shadow-sm cursor-pointer flex items-center justify-center transition-all shrink-0 text-white ${
                                isDarkMode
                                  ? 'bg-indigo-500 hover:bg-indigo-400 shadow-indigo-500/25'
                                  : 'bg-indigo-600 hover:bg-indigo-700'
                              }`}
                              title="Tải lên/Tạo kỳ thi mới"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Admin controls for renaming / hiding/showing selected exam */}
                      {userName === 'Admin-AMT' && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          className={`flex flex-col sm:flex-row gap-2.5 mt-2 p-3.5 rounded-2xl border transition-colors duration-300 ${
                            isDarkMode
                              ? 'bg-amber-500/[0.08] border-amber-500/25 text-amber-200'
                              : 'bg-amber-50/80 border-amber-200/80 text-amber-900'
                          }`}
                        >
                          <div className="flex-1 flex gap-2 items-center">
                            <span className={`text-[11px] font-bold uppercase shrink-0 ${isDarkMode ? 'text-amber-300' : 'text-amber-800'}`}>
                              Chỉnh sửa:
                            </span>
                            <input
                              type="text"
                              value={editingExamTitle}
                              onChange={(e) => setEditingExamTitle(e.target.value)}
                              placeholder="Đổi tên kỳ thi..."
                              className={`flex-1 min-w-[140px] px-3 py-1.5 rounded-lg text-xs font-semibold focus:outline-none transition-colors border ${
                                isDarkMode
                                  ? 'bg-black/25 border-white/15 text-white focus:border-amber-400'
                                  : 'bg-white border-amber-200 text-slate-900 focus:border-amber-500'
                              }`}
                            />
                            <button
                              onClick={() => handleRenameExam(editingExamTitle)}
                              className="px-3 py-1.5 text-white font-bold text-[11px] rounded-lg cursor-pointer transition uppercase shrink-0 bg-amber-600 hover:bg-amber-500 whitespace-nowrap"
                            >
                              Lưu tên
                            </button>
                          </div>

                          <div className="flex items-center gap-2 justify-end flex-wrap">
                            <button
                              onClick={handleToggleHideExam}
                              className={`px-3 py-1.5 font-bold text-[11px] rounded-lg cursor-pointer transition flex items-center gap-1.5 text-white uppercase whitespace-nowrap ${
                                activeExam.isHidden
                                  ? 'bg-rose-600 hover:bg-rose-500'
                                  : 'bg-emerald-600 hover:bg-emerald-500'
                              }`}
                            >
                              {activeExam.isHidden ? (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  Kỳ thi đang Ẩn (Hiện)
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  Kỳ thi đang Hiện (Ẩn)
                                </>
                              )}
                            </button>

                            {selectedExamId !== 'default' && (
                              <button
                                onClick={handleDeleteExam}
                                className="px-3 py-1.5 font-bold text-[11px] rounded-lg cursor-pointer transition flex items-center gap-1.5 text-white uppercase bg-rose-600 hover:bg-rose-500 whitespace-nowrap"
                                title="Xóa kỳ thi vĩnh viễn"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Xóa kỳ thi
                              </button>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                      {/* Mode Option Selection */}
                      <div className="flex flex-col justify-between h-full space-y-2.5">
                        <label className={`block text-xs font-extrabold uppercase tracking-wider ${
                          isDarkMode ? 'text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.28)]' : 'text-emerald-600'
                        }`}>
                          Chế độ làm bài
                        </label>
                        <div className="grid grid-cols-2 gap-3 flex-grow">
                          <button
                            onClick={() => {
                              setQuizMode('exam');
                              setIsCustomTarget(false);
                              setTargetCount(10);
                              setShuffleQuestionsRule(true);
                              setShuffleOptionsRule(true);
                            }}
                            className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col items-center justify-center gap-2 h-full min-h-[104px] ${
                              quizMode === 'exam'
                                ? isDarkMode
                                  ? 'bg-gradient-to-br from-indigo-500 to-blue-600 border-indigo-400 text-white shadow-[0_12px_28px_-10px_rgba(99,102,241,0.65)] ring-2 ring-indigo-400/30'
                                  : 'bg-gradient-to-br from-indigo-600 to-blue-600 border-indigo-600 text-white shadow-[0_10px_24px_-10px_rgba(79,70,229,0.55)] ring-2 ring-indigo-200'
                                : isDarkMode
                                  ? 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-indigo-400/60 hover:bg-white/[0.07]'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-400 hover:bg-white'
                            }`}
                          >
                            <Award className={`w-6 h-6 shrink-0 transition-colors ${quizMode === 'exam' ? 'text-amber-300' : 'text-amber-500'}`} />
                            <span className="text-sm sm:text-base font-extrabold tracking-wide">Thi Thử</span>
                            <span className={`text-[11px] font-medium ${quizMode === 'exam' ? 'text-indigo-100' : isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                              Chấm điểm cuối bài
                            </span>
                          </button>

                          <button
                            onClick={() => {
                              setQuizMode('practice');
                              setIsCustomTarget(true);
                              setShuffleQuestionsRule(false);
                              setShuffleOptionsRule(false);
                            }}
                            className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col items-center justify-center gap-2 h-full min-h-[104px] ${
                              quizMode === 'practice'
                                ? isDarkMode
                                  ? 'bg-gradient-to-br from-indigo-500 to-blue-600 border-indigo-400 text-white shadow-[0_12px_28px_-10px_rgba(99,102,241,0.65)] ring-2 ring-indigo-400/30'
                                  : 'bg-gradient-to-br from-indigo-600 to-blue-600 border-indigo-600 text-white shadow-[0_10px_24px_-10px_rgba(79,70,229,0.55)] ring-2 ring-indigo-200'
                                : isDarkMode
                                  ? 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-indigo-400/60 hover:bg-white/[0.07]'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-400 hover:bg-white'
                            }`}
                          >
                            <BookOpen className={`w-6 h-6 shrink-0 transition-colors ${quizMode === 'practice' ? 'text-sky-200' : 'text-sky-500'}`} />
                            <span className="text-sm sm:text-base font-extrabold tracking-wide">Ôn Tập</span>
                            <span className={`text-[11px] font-medium ${quizMode === 'practice' ? 'text-indigo-100' : isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                              Xem đáp án ngay
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Limits Parameter */}
                      <div className="flex flex-col justify-between h-full space-y-2.5">
                        <label className={`block text-xs font-extrabold uppercase tracking-wider ${
                          isDarkMode ? 'text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.28)]' : 'text-emerald-600'
                        }`}>
                          Số lượng câu hỏi
                        </label>
                        <div className="grid grid-cols-2 gap-3 flex-grow">
                          {quizMode === 'practice' ? (
                            (() => {
                              const ranges = getPracticeRanges();
                              const pad = (n: number) => String(n).padStart(2, '0');
                              const is1Active = isRangeSelected(ranges.r1);
                              const is2Active = isRangeSelected(ranges.r2);
                              const is3Active = isRangeSelected(ranges.r3);

                              const rangeBtnClass = (active: boolean) =>
                                `p-3 rounded-2xl border flex flex-col items-center justify-center font-bold text-xs sm:text-sm transition-all cursor-pointer h-full tabular-nums ${
                                  active
                                    ? isDarkMode
                                      ? 'bg-gradient-to-br from-indigo-500 to-blue-600 border-indigo-400 text-white shadow-md ring-2 ring-indigo-400/30'
                                      : 'bg-indigo-600 border-indigo-600 text-white shadow-md ring-2 ring-indigo-200'
                                    : isDarkMode
                                      ? 'bg-white/[0.03] border-white/10 text-slate-200 hover:border-indigo-400/60 hover:bg-white/[0.07]'
                                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-400 hover:bg-white'
                                }`;

                              return (
                                <>
                                  <button
                                    onClick={() => {
                                      setIsCustomTarget(true);
                                      setCustomInputText(ranges.r1);
                                    }}
                                    className={rangeBtnClass(is1Active)}
                                  >
                                    <span className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${is1Active ? 'text-indigo-100' : isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>Phần 1/3</span>
                                    <span>Câu {pad(ranges.s1)} &rarr; {pad(ranges.e1)}</span>
                                  </button>

                                  <button
                                    onClick={() => {
                                      setIsCustomTarget(true);
                                      setCustomInputText(ranges.r2);
                                    }}
                                    className={rangeBtnClass(is2Active)}
                                  >
                                    <span className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${is2Active ? 'text-indigo-100' : isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>Phần 2/3</span>
                                    <span>Câu {pad(ranges.s2)} &rarr; {pad(ranges.e2)}</span>
                                  </button>

                                  <button
                                    onClick={() => {
                                      setIsCustomTarget(true);
                                      setCustomInputText(ranges.r3);
                                    }}
                                    className={rangeBtnClass(is3Active)}
                                  >
                                    <span className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${is3Active ? 'text-indigo-100' : isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>Phần 3/3</span>
                                    <span>Câu {pad(ranges.s3)} &rarr; {pad(ranges.e3)}</span>
                                  </button>
                                </>
                              );
                            })()
                          ) : (
                            <>
                              {[
                                {
                                  label: `${Math.min(10, activeQuestionsCount)} câu`,
                                  sub: '',
                                  active: !isCustomTarget && targetCount === Math.min(10, activeQuestionsCount),
                                  onClick: () => {
                                    setTargetCount(Math.min(10, activeQuestionsCount));
                                    setIsCustomTarget(false);
                                  }
                                },
                                {
                                  label: `${Math.min(50, activeQuestionsCount)} câu`,
                                  sub: '',
                                  active: !isCustomTarget && targetCount === Math.min(50, activeQuestionsCount) && Math.min(50, activeQuestionsCount) !== Math.min(10, activeQuestionsCount),
                                  onClick: () => {
                                    setTargetCount(Math.min(50, activeQuestionsCount));
                                    setIsCustomTarget(false);
                                  }
                                },
                                {
                                  label: 'Tất cả',
                                  sub: `(${activeQuestionsCount} câu)`,
                                  active: !isCustomTarget && (targetCount === activeQuestionsCount || targetCount === 0),
                                  onClick: () => {
                                    setTargetCount(activeQuestionsCount);
                                    setIsCustomTarget(false);
                                  }
                                }
                              ].map((opt, idx) => (
                                <button
                                  key={idx}
                                  onClick={opt.onClick}
                                  className={`p-3 rounded-2xl border flex flex-col items-center justify-center font-bold text-xs sm:text-sm transition-all cursor-pointer h-full tabular-nums ${
                                    opt.active
                                      ? isDarkMode
                                        ? 'bg-gradient-to-br from-indigo-500 to-blue-600 border-indigo-400 text-white shadow-md ring-2 ring-indigo-400/30'
                                        : 'bg-indigo-600 border-indigo-600 text-white shadow-md ring-2 ring-indigo-200'
                                      : isDarkMode
                                        ? 'bg-white/[0.03] border-white/10 text-slate-200 hover:border-indigo-400/60 hover:bg-white/[0.07]'
                                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-400 hover:bg-white'
                                  }`}
                                >
                                  <span>{opt.label}</span>
                                  {opt.sub && (
                                    <span className={`text-[11px] font-medium mt-0.5 ${opt.active ? 'text-indigo-100' : isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                                      {opt.sub}
                                    </span>
                                  )}
                                </button>
                              ))}
                            </>
                          )}

                          {/* Số câu tùy chọn / Từ câu...đến câu... */}
                          {(() => {
                            let isCustomActive = isCustomTarget;
                            if (quizMode === 'practice') {
                              const ranges = getPracticeRanges();
                              const is1Active = isRangeSelected(ranges.r1);
                              const is2Active = isRangeSelected(ranges.r2);
                              const is3Active = isRangeSelected(ranges.r3);
                              isCustomActive = isCustomTarget && !is1Active && !is2Active && !is3Active;
                            }
                            return (
                              <div
                                onClick={() => setIsCustomTarget(true)}
                                className={`p-2.5 rounded-2xl border flex flex-col items-center justify-center h-full transition-all cursor-pointer ${
                                  isCustomActive
                                    ? isDarkMode
                                      ? 'bg-gradient-to-br from-indigo-500 to-blue-600 border-indigo-400 text-white shadow-md ring-2 ring-indigo-400/30'
                                      : 'bg-indigo-600 border-indigo-600 text-white shadow-md ring-2 ring-indigo-200'
                                    : isDarkMode
                                      ? 'bg-white/[0.03] border-white/10 text-slate-200 hover:border-indigo-400/60 hover:bg-white/[0.07]'
                                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-400 hover:bg-white'
                                }`}
                              >
                                <span className={`text-[10px] uppercase tracking-wider font-extrabold mb-1 text-center ${
                                  isCustomActive ? 'text-indigo-100' : isDarkMode ? 'text-slate-400' : 'text-slate-500'
                                }`}>
                                  {quizMode === 'practice' ? 'Từ câu...đến câu...' : 'Số câu tùy chọn'}
                                </span>
                                <input
                                  type="text"
                                  value={customInputText}
                                  onChange={(e) => {
                                    setIsCustomTarget(true);
                                    const val = e.target.value;
                                    if (quizMode === 'practice') {
                                      const filtered = val.replace(/[^0-9\-\s]/g, '');
                                      setCustomInputText(filtered);
                                    } else {
                                      if (val === '') {
                                        setCustomInputText('');
                                      } else {
                                        const digits = val.replace(/[^0-9]/g, '');
                                        const parsed = parseInt(digits, 10);
                                        if (!isNaN(parsed)) {
                                          setCustomInputText(String(Math.min(parsed, activeQuestionsCount)));
                                        } else {
                                          setCustomInputText('');
                                        }
                                      }
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleStartQuiz();
                                    }
                                  }}
                                  placeholder={
                                    quizMode === 'practice'
                                      ? 'Ví dụ: 25-50'
                                      : `Tối đa: ${activeQuestionsCount}`
                                  }
                                  className={`w-full font-bold font-mono tabular-nums text-center text-xs py-1.5 px-2 rounded-lg focus:outline-none transition-colors ${
                                    isCustomActive
                                      ? 'bg-white text-indigo-950 focus:ring-2 focus:ring-white/60'
                                      : isDarkMode
                                        ? 'bg-black/25 text-white placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-400'
                                        : 'bg-white border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500'
                                  }`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setIsCustomTarget(true);
                                  }}
                                />
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    </div>

                    {/* Extra detailed Toggles */}
                    <div className={`space-y-3 pt-5 border-t ${isDarkMode ? 'border-white/10' : 'border-slate-200/80'}`}>
                      <h4 className={`text-xs uppercase tracking-wider font-extrabold ${
                        isDarkMode ? 'text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.35)]' : 'text-slate-800'
                      }`}>
                        Tùy chọn xáo trộn nâng cao
                      </h4>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <label className={`relative overflow-hidden flex items-center gap-3.5 p-3.5 rounded-2xl border cursor-pointer transition-all duration-300 ${
                          shuffleQuestionsRule
                            ? isDarkMode
                              ? 'bg-indigo-500/20 border-indigo-400 text-white shadow-lg shadow-indigo-500/15 shuffle-box-active ring-1 ring-indigo-400/50'
                              : 'bg-indigo-50 border-indigo-600 text-indigo-950 shadow-md shadow-indigo-500/10 shuffle-box-active ring-1 ring-indigo-400'
                            : isDarkMode
                              ? 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-indigo-400/50 hover:bg-white/[0.06]'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white hover:border-indigo-400'
                        }`}>
                          {shuffleQuestionsRule && (
                            <div className="absolute inset-0 bg-gradient-to-r from-indigo-500/20 via-sky-500/10 to-transparent pointer-events-none shuffle-wave-bg" />
                          )}
                          <input
                            type="checkbox"
                            checked={shuffleQuestionsRule}
                            onChange={(e) => setShuffleQuestionsRule(e.target.checked)}
                            className="relative z-10 w-4.5 h-4.5 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer accent-indigo-600 shrink-0"
                          />
                          <div className="relative z-10 min-w-0 flex-1">
                            <span className={`text-xs sm:text-sm font-bold block leading-snug ${
                              shuffleQuestionsRule
                                ? isDarkMode ? 'text-indigo-100' : 'text-indigo-950'
                                : isDarkMode ? 'text-slate-200' : 'text-slate-800'
                            }`}>
                              Xáo trộn thứ tự các câu hỏi
                            </span>
                            <p className={`text-[11px] font-medium leading-tight mt-0.5 ${
                              shuffleQuestionsRule
                                ? isDarkMode ? 'text-indigo-200/80' : 'text-indigo-700/80'
                                : isDarkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}>
                              Chọn ngẫu nhiên câu hỏi từ ngân hàng đề
                            </p>
                          </div>
                        </label>

                        <label className={`relative overflow-hidden flex items-center gap-3.5 p-3.5 rounded-2xl border cursor-pointer transition-all duration-300 ${
                          shuffleOptionsRule
                            ? isDarkMode
                              ? 'bg-indigo-500/20 border-indigo-400 text-white shadow-lg shadow-indigo-500/15 shuffle-box-active ring-1 ring-indigo-400/50'
                              : 'bg-indigo-50 border-indigo-600 text-indigo-950 shadow-md shadow-indigo-500/10 shuffle-box-active ring-1 ring-indigo-400'
                            : isDarkMode
                              ? 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-indigo-400/50 hover:bg-white/[0.06]'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white hover:border-indigo-400'
                        }`}>
                          {shuffleOptionsRule && (
                            <div className="absolute inset-0 bg-gradient-to-r from-indigo-500/20 via-sky-500/10 to-transparent pointer-events-none shuffle-wave-bg" />
                          )}
                          <input
                            type="checkbox"
                            checked={shuffleOptionsRule}
                            onChange={(e) => setShuffleOptionsRule(e.target.checked)}
                            className="relative z-10 w-4.5 h-4.5 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer accent-indigo-600 shrink-0"
                          />
                          <div className="relative z-10 min-w-0 flex-1">
                            <span className={`text-xs sm:text-sm font-bold block leading-snug ${
                              shuffleOptionsRule
                                ? isDarkMode ? 'text-indigo-100' : 'text-indigo-950'
                                : isDarkMode ? 'text-slate-200' : 'text-slate-800'
                            }`}>
                              Xáo trộn 4 đáp án lựa chọn
                            </span>
                            <p className={`text-[11px] font-medium leading-tight mt-0.5 ${
                              shuffleOptionsRule
                                ? isDarkMode ? 'text-indigo-200/80' : 'text-indigo-700/80'
                                : isDarkMode ? 'text-slate-400' : 'text-slate-500'
                            }`}>
                              Thứ tự A, B, C, D thay đổi ngẫu nhiên
                            </p>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* Confirm Action Button */}
                    <div className="pt-2">
                      <motion.button
                        onClick={handleStartQuiz}
                        whileHover={{ scale: 1.008 }}
                        whileTap={{ scale: 0.992 }}
                        id="btn-start-quiz"
                        className={`btn-shine w-full py-4 font-extrabold text-sm sm:text-base tracking-wide rounded-2xl transition-all flex items-center justify-center gap-2.5 cursor-pointer text-white ${
                          isDarkMode
                            ? 'bg-gradient-to-r from-indigo-500 via-blue-500 to-sky-500 hover:from-indigo-400 hover:to-sky-400 shadow-[0_14px_34px_-10px_rgba(56,189,248,0.5)]'
                            : 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 shadow-[0_14px_30px_-10px_rgba(79,70,229,0.5)]'
                        }`}
                      >
                        <Play className="w-5 h-5 fill-current" />
                        BẮT ĐẦU LÀM BÀI NGAY
                      </motion.button>
                    </div>
                  </div>
                </>
              )}
            </motion.div>

            {/* Submission history for Admin and TPĐĐ (OUTSIDE intro-container for landscape view) */}
            {nameSubmitted && (userName === 'Admin-AMT' || userName === 'TPĐĐ') && (
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                className={`relative overflow-hidden rounded-3xl p-5 sm:p-8 w-full max-w-7xl space-y-5 transition-colors duration-300 ${
                  isDarkMode ? 'glass-panel-dark text-white' : 'glass-panel-light text-slate-900'
                }`}
              >
                {/* Top subtle gradient accent */}
                <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500 opacity-85" />

                {/* Header Row: Title + horizontally aligned Excel Export & Clear History buttons */}
                <div className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b pb-4 ${
                  isDarkMode ? 'border-white/10' : 'border-slate-200/80'
                }`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                      isDarkMode
                        ? 'bg-indigo-500/15 border-indigo-400/30 text-indigo-300'
                        : 'bg-indigo-50 border-indigo-200/70 text-indigo-600'
                    }`}>
                      <FileSpreadsheet className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className={`text-base sm:text-lg font-extrabold tracking-tight ${
                        isDarkMode ? 'text-white' : 'text-slate-900'
                      }`}>
                        Lịch sử nộp bài học viên
                      </h3>
                      <p className={`text-xs font-medium tabular-nums ${
                        isDarkMode ? 'text-slate-400' : 'text-slate-500'
                      }`}>
                        Tổng cộng <span className={`font-mono font-bold ${isDarkMode ? 'text-sky-300' : 'text-indigo-600'}`}>{history.length}</span> lượt nộp được ghi nhận
                      </p>
                    </div>
                  </div>

                  {history.length > 0 && (
                    <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
                      <button
                        type="button"
                        onClick={handleOpenExportModal}
                        className="btn-shine inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white font-bold text-xs rounded-xl shadow-md shadow-emerald-600/20 transition cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-4 h-4" />
                        <span>Xuất dữ liệu Excel</span>
                      </button>

                      {userName === 'Admin-AMT' && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (window.confirm('Xác nhận xóa sạch toàn bộ lịch sử nộp bài của học viên trên cơ sở dữ liệu đám mây?')) {
                              try {
                                const snapshot = await getDocs(collection(db, 'history'));
                                const batch = writeBatch(db);
                                snapshot.docs.forEach((docRef) => {
                                  batch.delete(docRef.ref);
                                });
                                await batch.commit();
                                localStorage.removeItem('quiz_history');
                                setHistory([]);
                              } catch (err) {
                                console.error('Error clearing history:', err);
                              }
                            }
                          }}
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 font-bold text-xs rounded-xl border transition cursor-pointer whitespace-nowrap active:scale-[0.98] ${
                            isDarkMode
                              ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30'
                              : 'bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Xóa lịch sử</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {history.length === 0 ? (
                  <div className={`rounded-2xl border border-dashed py-10 px-4 text-center space-y-2 ${
                    isDarkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200 bg-slate-50/70'
                  }`}>
                    <FileSpreadsheet className={`w-8 h-8 mx-auto ${isDarkMode ? 'text-slate-600' : 'text-slate-300'}`} />
                    <p className={`text-xs font-medium italic ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Chưa có lượt nộp bài nào được ghi nhận.
                    </p>
                  </div>
                ) : (
                  <div className={`overflow-x-auto custom-scrollbar rounded-2xl border ${
                    isDarkMode ? 'border-white/10 bg-slate-950/30' : 'border-slate-200/80 bg-white/80'
                  }`}>
                    <table className={`min-w-full divide-y text-left text-xs font-medium ${
                      isDarkMode ? 'divide-white/10 text-slate-300' : 'divide-slate-200/70 text-slate-600'
                    }`}>
                      <thead className={`text-[11px] uppercase tracking-wider font-extrabold ${
                        isDarkMode ? 'bg-white/[0.04] text-slate-400' : 'bg-slate-50 text-slate-500'
                      }`}>
                        <tr>
                          <th className="px-3 py-3.5 min-w-[125px]">Tên học viên</th>
                          <th className="px-3 py-3.5 min-w-[180px]">Kỳ thi đã thi</th>
                          <th className="px-2.5 py-3.5 whitespace-nowrap">Chế độ làm bài</th>
                          <th className="px-2.5 py-3.5 whitespace-nowrap">Ngày giờ nộp bài</th>
                          <th className="px-1.5 py-3.5 w-[84px] text-center leading-tight tracking-normal">Thời gian làm bài</th>
                          <th className="px-1.5 py-3.5 w-[66px] text-center whitespace-nowrap tracking-normal">Kết quả</th>
                          <th className="px-2 py-3.5 text-center w-[58px] whitespace-nowrap">Điểm</th>
                          <th className="px-2 py-3.5 text-center w-[98px] whitespace-nowrap">Đánh giá</th>
                          {userName === 'Admin-AMT' && (
                            <th className="w-10 px-1.5 py-3.5 text-center"></th>
                          )}
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${
                        isDarkMode ? 'divide-white/5 text-slate-200' : 'divide-slate-100 text-slate-700'
                      }`}>
                        {history.map((h, i) => {
                          let percentStr = '00';
                          let isPassed = false;
                          if (h.score) {
                            const parts = h.score.split('/');
                            if (parts.length === 2 && parts[1]) {
                              const correct = parseInt(parts[0], 10);
                              const total = parseInt(parts[1], 10);
                              if (!isNaN(correct) && !isNaN(total) && total > 0) {
                                const pct = Math.round((correct / total) * 100);
                                percentStr = String(pct).padStart(2, '0');
                                isPassed = pct >= 80;
                              }
                            }
                          }
                          const isPracticeMode = (h.mode || '').toLowerCase().includes('ôn');
                          return (
                            <tr
                              key={h.id || i}
                              className={`transition-colors group ${
                                isDarkMode ? 'hover:bg-white/[0.04]' : 'hover:bg-indigo-50/40'
                              }`}
                            >
                              <td className={`px-3 py-3 font-bold whitespace-nowrap ${
                                isDarkMode ? 'text-white' : 'text-slate-900'
                              }`}>
                                {h.name}
                              </td>
                              <td className="px-3 py-3 truncate max-w-[240px]" title={h.examTitle}>
                                {h.examTitle}
                              </td>
                              <td className="px-2.5 py-3 whitespace-nowrap">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                  isPracticeMode
                                    ? isDarkMode
                                      ? 'bg-sky-500/10 text-sky-300 border-sky-400/25'
                                      : 'bg-sky-50 text-sky-700 border-sky-200'
                                    : isDarkMode
                                      ? 'bg-indigo-500/10 text-indigo-300 border-indigo-400/25'
                                      : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                }`}>
                                  {h.mode || 'Thi thử'}
                                </span>
                              </td>
                              <td className={`px-2.5 py-3 font-mono tabular-nums whitespace-nowrap ${
                                isDarkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}>
                                {h.time}
                              </td>
                              <td className={`px-1.5 py-3 w-[84px] text-center font-mono tabular-nums whitespace-nowrap ${
                                isDarkMode ? 'text-slate-400' : 'text-slate-500'
                              }`}>
                                {formatDuration(h.duration)}
                              </td>
                              <td className={`px-1.5 py-3 w-[66px] font-mono tabular-nums text-center font-semibold whitespace-nowrap ${
                                isDarkMode ? 'text-slate-300' : 'text-slate-600'
                              }`}>
                                {h.score}
                              </td>
                              <td className={`px-2 py-3 w-[58px] font-mono tabular-nums text-center font-extrabold whitespace-nowrap ${
                                isPassed
                                  ? isDarkMode ? 'text-emerald-400' : 'text-emerald-600'
                                  : isDarkMode ? 'text-rose-400' : 'text-rose-600'
                              }`}>
                                {percentStr}%
                              </td>
                              <td className="px-2 py-3 w-[98px] text-center whitespace-nowrap">
                                {isPassed ? (
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                                    isDarkMode
                                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  }`}>
                                    <CheckCircle2 className="w-3 h-3" />
                                    ĐẠT
                                  </span>
                                ) : (
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                                    isDarkMode
                                      ? 'bg-rose-500/15 text-rose-300 border-rose-400/30'
                                      : 'bg-rose-50 text-rose-700 border-rose-200'
                                  }`}>
                                    <XCircle className="w-3 h-3" />
                                    KHÔNG ĐẠT
                                  </span>
                                )}
                              </td>
                              {userName === 'Admin-AMT' && (
                                <td className="px-1.5 py-3 text-center whitespace-nowrap w-10">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (window.confirm(`Xác nhận xóa kết quả của học viên "${h.name}"?`)) {
                                        try {
                                          if (h.id) {
                                            await deleteDoc(doc(db, 'history', h.id));
                                          }
                                        } catch (err) {
                                          console.error('Error deleting submission record:', err);
                                          alert('Lỗi khi xóa: ' + (err instanceof Error ? err.message : String(err)));
                                        }
                                      }
                                    }}
                                    className={`opacity-75 hover:opacity-100 p-1.5 rounded-lg transition duration-150 cursor-pointer inline-flex items-center justify-center align-middle ${
                                      isDarkMode
                                        ? 'text-rose-400 hover:text-rose-300 hover:bg-rose-500/20'
                                        : 'text-rose-500 hover:text-rose-700 hover:bg-rose-50'
                                    }`}
                                    title="Xóa dòng này"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </motion.div>
            )}
          </>
        )}
      </div>
    )}

          {/* Phase 2: Active testing experience */}
          {phase === 'quiz' && (
            <motion.div
              key="quiz-screen"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="w-full flex-grow flex flex-col lg:flex-row gap-6 lg:gap-7 items-start"
            >
              {/* Question container card (Left Side) */}
              <div className={`relative overflow-hidden flex-1 w-full rounded-3xl p-4 sm:p-6 lg:p-8 transition-colors duration-300 ${
                isDarkMode
                  ? 'glass-panel-dark text-white'
                  : 'glass-panel-light text-slate-800'
              }`}>
                {/* Top animated progress rail */}
                <div className={`absolute inset-x-0 top-0 h-1 ${
                  isDarkMode ? 'bg-white/10' : 'bg-slate-200/70'
                }`}>
                  <motion.div
                    className="h-full bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-400"
                    id="exam-progress-bar-fill"
                    initial={{ width: 0 }}
                    animate={{ width: `${examQuestions.length > 0 ? (answeredCount / examQuestions.length) * 100 : 0}%` }}
                    transition={{ duration: 0.35 }}
                  />
                </div>

                {/* Compact mobile info strip */}
                <div className={`flex md:hidden items-center justify-between text-xs mb-4 pb-3 border-b tabular-nums ${
                  isDarkMode ? 'border-white/10 text-slate-300' : 'border-slate-200/70 text-slate-600'
                }`}>
                  <span className="font-bold">
                    Câu <span className={`font-mono ${isDarkMode ? 'text-indigo-300' : 'text-indigo-600'}`}>{currentIndex + 1}</span>/{examQuestions.length}
                  </span>
                  <span className="font-semibold">
                    Đã làm <span className={`font-mono font-bold ${isDarkMode ? 'text-emerald-400' : 'text-emerald-600'}`}>{answeredCount}</span>/{examQuestions.length}
                  </span>
                </div>

                <QuizCard
                  question={examQuestions[currentIndex]}
                  currentIndex={currentIndex}
                  totalQuestions={examQuestions.length}
                  selectedAnswer={userAnswers[currentIndex] ?? null}
                  onSelectAnswer={handleSelectAnswer}
                  mode={quizMode}
                  isDarkMode={isDarkMode}
                />

                {/* Sub Navigation Panel */}
                <div className={`flex flex-wrap items-center justify-between border-t pt-5 mt-6 gap-3 transition-colors ${
                  isDarkMode ? 'border-white/10' : 'border-slate-200/80'
                }`}>
                  <button
                    type="button"
                    onClick={handleSubmitQuiz}
                    className="btn-shine px-5 py-2.5 sm:px-6 sm:py-3 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-bold rounded-xl transition shadow-md shadow-rose-600/20 flex items-center justify-center gap-2 cursor-pointer text-sm active:scale-[0.98]"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Nộp bài</span>
                  </button>

                  <div className={`hidden sm:flex items-center gap-2 text-xs font-medium tabular-nums ${
                    isDarkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}>
                    <span>Đã hoàn thành</span>
                    <span className={`font-mono font-extrabold px-2 py-0.5 rounded-md border ${
                      isDarkMode
                        ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-300'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }`}>
                      {answeredCount}/{examQuestions.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handlePrevious}
                      disabled={currentIndex === 0}
                      className={`px-4 py-2.5 sm:px-5 sm:py-3 font-bold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer text-sm border disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98] ${
                        isDarkMode
                          ? 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
                          : 'bg-slate-100 hover:bg-slate-200/80 border-slate-200 text-slate-700'
                      }`}
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Câu trước</span>
                    </button>

                    {currentIndex < examQuestions.length - 1 && (
                      <button
                        type="button"
                        onClick={handleNext}
                        className="btn-shine px-5 py-2.5 sm:px-6 sm:py-3 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-bold rounded-xl transition shadow-md shadow-indigo-600/25 flex items-center justify-center gap-1.5 cursor-pointer text-sm active:scale-[0.98]"
                      >
                        <span>Kế tiếp</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Sidebar Quick Jump - Question Grid Mapping (Right Side on desktop, mobile slide-over) */}
              <div
                id="sidebar-jump-panel"
                className={`fixed lg:sticky lg:top-24 top-0 right-0 h-full lg:h-auto z-50 lg:z-0 w-80 lg:w-76 border-l lg:border-l-0 p-5 lg:p-0 flex flex-col gap-5 transition-transform duration-300 shadow-2xl lg:shadow-none ${
                  isDarkMode
                    ? 'bg-slate-950/95 lg:bg-transparent border-white/10 backdrop-blur-xl lg:backdrop-blur-none'
                    : 'bg-white/95 lg:bg-transparent border-slate-200 backdrop-blur-xl lg:backdrop-blur-none'
                } ${
                  sidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
                }`}
              >
                {/* Mobile sidebar header */}
                <div className={`flex lg:hidden items-center justify-between border-b pb-4 ${
                  isDarkMode ? 'border-white/10' : 'border-slate-200'
                }`}>
                  <h3 className={`font-extrabold text-sm uppercase tracking-wide ${isDarkMode ? 'text-slate-100' : 'text-slate-800'}`}>
                    Sơ đồ làm bài
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(false)}
                    className={`p-1.5 rounded-lg border cursor-pointer transition ${
                      isDarkMode
                        ? 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                        : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Grid Navigation container */}
                <div className={`rounded-3xl p-4 sm:p-5 space-y-4 transition-colors duration-300 ${
                  isDarkMode ? 'glass-panel-dark text-white' : 'glass-panel-light text-slate-800'
                }`}>
                  <div className={`flex items-center justify-between border-b pb-3 ${
                    isDarkMode ? 'border-white/10' : 'border-slate-200/80'
                  }`}>
                    <h4 className={`text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 ${
                      isDarkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}>
                      <BookMarked className={`w-4 h-4 ${isDarkMode ? 'text-sky-400' : 'text-indigo-600'}`} />
                      Danh sách {examQuestions.length} câu
                    </h4>
                    <span className={`text-xs font-extrabold font-mono tabular-nums px-2.5 py-0.5 rounded-md border ${
                      isDarkMode
                        ? 'text-indigo-300 bg-indigo-500/15 border-indigo-400/30'
                        : 'text-indigo-700 bg-indigo-50 border-indigo-200'
                    }`}>
                      {answeredCount}/{examQuestions.length}
                    </span>
                  </div>

                  {/* Quick legend */}
                  <div className={`flex items-center justify-between text-[10px] font-semibold px-0.5 ${
                    isDarkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 inline-block" />
                      Đang chọn
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className={`w-2.5 h-2.5 rounded-sm border inline-block ${
                        isDarkMode ? 'bg-emerald-500/30 border-emerald-400/60' : 'bg-emerald-100 border-emerald-400'
                      }`} />
                      Đã làm
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className={`w-2.5 h-2.5 rounded-sm border inline-block ${
                        isDarkMode ? 'bg-white/5 border-white/20' : 'bg-white border-slate-300'
                      }`} />
                      Chưa làm
                    </span>
                  </div>

                  <div className="grid grid-cols-5 gap-2 max-h-[22rem] overflow-y-auto custom-scrollbar pr-1">
                    {examQuestions.map((_, index) => {
                      const isOptionSelected = userAnswers[index] !== undefined && userAnswers[index] !== null;
                      const isCurrent = currentIndex === index;

                      let cellClass = 'w-full aspect-square rounded-xl flex items-center justify-center font-bold text-xs transition border cursor-pointer font-mono tabular-nums ';
                      if (isCurrent) {
                        cellClass += isDarkMode
                          ? 'bg-gradient-to-br from-indigo-500 to-blue-600 border-indigo-400 text-white ring-2 ring-indigo-400/40 shadow-md shadow-indigo-500/25 '
                          : 'bg-gradient-to-br from-indigo-600 to-blue-600 border-indigo-600 text-white ring-2 ring-indigo-200 shadow-md shadow-indigo-500/20 ';
                      } else if (isOptionSelected) {
                        cellClass += isDarkMode
                          ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/25 '
                          : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100/80 ';
                      } else {
                        cellClass += isDarkMode
                          ? 'bg-white/[0.04] border-white/10 text-slate-400 hover:bg-white/10 hover:text-white '
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100 hover:border-slate-300 ';
                      }

                      return (
                        <button
                          key={index}
                          type="button"
                          onClick={() => {
                            setCurrentIndex(index);
                            setSidebarOpen(false);
                          }}
                          className={cellClass}
                        >
                          {index + 1}
                        </button>
                      );
                    })}
                  </div>

                  {/* Submission CTA directly inside the navigations panel */}
                  <div className={`pt-3 border-t ${isDarkMode ? 'border-white/10' : 'border-slate-200/80'}`}>
                    <button
                      type="button"
                      onClick={handleSubmitQuiz}
                      className="btn-shine w-full py-3 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-bold text-xs tracking-wider uppercase rounded-xl transition duration-150 text-center flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-rose-600/20 active:scale-[0.98]"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Nộp bài kết quả</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Backdrop cover overlay on mobile */}
              {phase === 'quiz' && sidebarOpen && (
                <div
                  onClick={() => setSidebarOpen(false)}
                  className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs z-40 lg:hidden"
                />
              )}
            </motion.div>
          )}

          {/* Phase 3: Detailed Score review dashboard */}
          {phase === 'result' && (
            <motion.div
              key="result-screen"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="w-full"
            >
              <QuizReview
                questions={examQuestions}
                userAnswers={userAnswers}
                timeSpent={timeSpent}
                onRestart={() => setPhase('intro')}
                isDarkMode={isDarkMode}
                studentName={userName || 'Học viên'}
                examTitle={activeExam?.title || 'Bộ đề thi'}
              />
            </motion.div>
          )}

        </AnimatePresence>
      </main>

      {/* Excel Export Date Range Modal */}
      {showExportModal && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm"
          onClick={() => setShowExportModal(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className={`relative overflow-hidden w-full max-w-lg rounded-3xl p-6 sm:p-7 shadow-2xl border space-y-5 ${
              isDarkMode
                ? 'bg-slate-900/95 border-white/15 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            {/* Top emerald accent */}
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-sky-500" />

            {/* Modal Header */}
            <div className={`flex items-start justify-between gap-3 pb-4 border-b ${
              isDarkMode ? 'border-white/10' : 'border-slate-200/80'
            }`}>
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                  isDarkMode
                    ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-600'
                }`}>
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold tracking-tight">Xuất dữ liệu Excel</h3>
                  <p className={`text-xs font-medium mt-0.5 ${
                    isDarkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}>
                    Chọn khoảng thời gian cần xuất lịch sử nộp bài
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className={`p-2 rounded-xl transition cursor-pointer ${
                  isDarkMode
                    ? 'text-slate-400 hover:text-white hover:bg-white/10'
                    : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick presets */}
            <div className="space-y-2">
              <span className={`text-[11px] font-extrabold uppercase tracking-wider ${
                isDarkMode ? 'text-slate-400' : 'text-slate-500'
              }`}>
                Chọn nhanh
              </span>
              <div className="flex flex-wrap gap-2">
                {([
                  { id: 'all', label: 'Tất cả' },
                  { id: 'today', label: 'Hôm nay' },
                  { id: '7days', label: '7 ngày qua' },
                  { id: '30days', label: '30 ngày qua' },
                  { id: 'thisMonth', label: 'Tháng này' }
                ] as const).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyExportPreset(preset.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer active:scale-95 ${
                      isDarkMode
                        ? 'bg-white/5 hover:bg-emerald-500/20 border-white/10 hover:border-emerald-400/40 text-slate-200 hover:text-emerald-200'
                        : 'bg-slate-50 hover:bg-emerald-50 border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-emerald-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Explicit Date Pickers: Từ ngày ... tháng ... năm ... đến ngày ... tháng ... năm ... */}
            <div className="space-y-3.5">
              {/* START DATE */}
              <div className={`p-4 rounded-2xl border space-y-2.5 ${
                isDarkMode ? 'bg-white/[0.03] border-white/10' : 'bg-slate-50/80 border-slate-200'
              }`}>
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-500">
                  <Calendar className="w-4 h-4" />
                  <span>Từ ngày</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className={`block text-[10px] font-bold uppercase mb-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Ngày
                    </label>
                    <select
                      value={Math.min(exportStartDay, getDaysInMonth(exportStartYear, exportStartMonth))}
                      onChange={(e) => setExportStartDay(Number(e.target.value))}
                      className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold font-mono border focus:outline-none focus:ring-2 focus:ring-emerald-500/40 cursor-pointer transition ${
                        isDarkMode
                          ? 'bg-slate-950/70 border-white/15 text-white'
                          : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      {Array.from({ length: getDaysInMonth(exportStartYear, exportStartMonth) }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>{String(d).padStart(2, '0')}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={`block text-[10px] font-bold uppercase mb-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Tháng
                    </label>
                    <select
                      value={exportStartMonth}
                      onChange={(e) => {
                        const m = Number(e.target.value);
                        setExportStartMonth(m);
                        const maxD = getDaysInMonth(exportStartYear, m);
                        if (exportStartDay > maxD) setExportStartDay(maxD);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold font-mono border focus:outline-none focus:ring-2 focus:ring-emerald-500/40 cursor-pointer transition ${
                        isDarkMode
                          ? 'bg-slate-950/70 border-white/15 text-white'
                          : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>Tháng {m}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={`block text-[10px] font-bold uppercase mb-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Năm
                    </label>
                    <select
                      value={exportStartYear}
                      onChange={(e) => {
                        const y = Number(e.target.value);
                        setExportStartYear(y);
                        const maxD = getDaysInMonth(y, exportStartMonth);
                        if (exportStartDay > maxD) setExportStartDay(maxD);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold font-mono border focus:outline-none focus:ring-2 focus:ring-emerald-500/40 cursor-pointer transition ${
                        isDarkMode
                          ? 'bg-slate-950/70 border-white/15 text-white'
                          : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      {exportYearOptions.map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* END DATE */}
              <div className={`p-4 rounded-2xl border space-y-2.5 ${
                isDarkMode ? 'bg-white/[0.03] border-white/10' : 'bg-slate-50/80 border-slate-200'
              }`}>
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-sky-500">
                  <Calendar className="w-4 h-4" />
                  <span>Đến ngày</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className={`block text-[10px] font-bold uppercase mb-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Ngày
                    </label>
                    <select
                      value={Math.min(exportEndDay, getDaysInMonth(exportEndYear, exportEndMonth))}
                      onChange={(e) => setExportEndDay(Number(e.target.value))}
                      className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold font-mono border focus:outline-none focus:ring-2 focus:ring-sky-500/40 cursor-pointer transition ${
                        isDarkMode
                          ? 'bg-slate-950/70 border-white/15 text-white'
                          : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      {Array.from({ length: getDaysInMonth(exportEndYear, exportEndMonth) }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>{String(d).padStart(2, '0')}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={`block text-[10px] font-bold uppercase mb-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Tháng
                    </label>
                    <select
                      value={exportEndMonth}
                      onChange={(e) => {
                        const m = Number(e.target.value);
                        setExportEndMonth(m);
                        const maxD = getDaysInMonth(exportEndYear, m);
                        if (exportEndDay > maxD) setExportEndDay(maxD);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold font-mono border focus:outline-none focus:ring-2 focus:ring-sky-500/40 cursor-pointer transition ${
                        isDarkMode
                          ? 'bg-slate-950/70 border-white/15 text-white'
                          : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>Tháng {m}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={`block text-[10px] font-bold uppercase mb-1 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Năm
                    </label>
                    <select
                      value={exportEndYear}
                      onChange={(e) => {
                        const y = Number(e.target.value);
                        setExportEndYear(y);
                        const maxD = getDaysInMonth(y, exportEndMonth);
                        if (exportEndDay > maxD) setExportEndDay(maxD);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl text-sm font-bold font-mono border focus:outline-none focus:ring-2 focus:ring-sky-500/40 cursor-pointer transition ${
                        isDarkMode
                          ? 'bg-slate-950/70 border-white/15 text-white'
                          : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      {exportYearOptions.map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Live matched records summary / validation */}
            {exportRangeInfo.isInvalidRange ? (
              <div className={`flex items-center gap-2.5 p-3.5 rounded-xl border text-xs font-bold ${
                isDarkMode
                  ? 'bg-rose-500/15 border-rose-400/30 text-rose-300'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}>
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Ngày bắt đầu không được lớn hơn ngày kết thúc. Vui lòng chọn lại.</span>
              </div>
            ) : (
              <div className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-xs ${
                exportRangeInfo.filtered.length > 0
                  ? isDarkMode
                    ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : isDarkMode
                    ? 'bg-amber-500/10 border-amber-400/25 text-amber-200'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}>
                <span className="font-medium leading-snug">
                  Từ <strong className="font-mono">{exportRangeInfo.startLabel}</strong> đến{' '}
                  <strong className="font-mono">{exportRangeInfo.endLabel}</strong>
                </span>
                <span className="font-extrabold font-mono tabular-nums whitespace-nowrap shrink-0">
                  {exportRangeInfo.filtered.length} bản ghi
                </span>
              </div>
            )}

            {/* Modal Footer */}
            <div className={`flex items-center justify-end gap-2.5 pt-3 border-t ${
              isDarkMode ? 'border-white/10' : 'border-slate-200/80'
            }`}>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  isDarkMode
                    ? 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-300'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                }`}
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmExportExcel}
                disabled={exportRangeInfo.isInvalidRange || exportRangeInfo.filtered.length === 0}
                className="btn-shine inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-600/25 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98]"
              >
                <Download className="w-4 h-4" />
                <span>Tải file Excel</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Upload/Custom Exam creation modal (Admin-AMT only) */}
      {showAddExamModal && (
        <div className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`relative rounded-3xl p-6 sm:p-8 shadow-2xl max-w-xl w-full border space-y-6 max-h-[90vh] overflow-y-auto custom-scrollbar ${
              isDarkMode
                ? 'bg-slate-900/95 border-white/15 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            {/* Close button */}
            <button
              type="button"
              onClick={() => {
                setShowAddExamModal(false);
                setShowExamNamingStep(false);
                setErrorMsg('');
              }}
              className={`absolute top-4 right-4 p-2 rounded-full transition cursor-pointer ${
                isDarkMode
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              }`}
            >
              <X className="w-5 h-5" />
            </button>

            {!showExamNamingStep ? (
              /* Step 1: Input text dán đề hoặc kéo tệp */
              <>
                <div className="space-y-2 pr-8">
                  <div className={`flex items-center gap-2 ${isDarkMode ? 'text-indigo-400' : 'text-indigo-600'}`}>
                    <Plus className="w-5 h-5" />
                    <h3 className="text-xl font-extrabold font-sans">Tạo kỳ thi tùy chỉnh mới</h3>
                  </div>
                  <p className={`text-xs font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Nhập/Dán nội dung câu hỏi kèm danh sách đáp án tương ứng. Hệ thống sẽ tự động phân tích và tạo bài tập ngay.
                  </p>
                </div>

                {/* Formatted Guide Box */}
                <div className={`border rounded-2xl p-4 text-xs space-y-2 ${
                  isDarkMode
                    ? 'bg-amber-500/10 border-amber-400/25 text-amber-200'
                    : 'bg-amber-50/80 border-amber-200/80 text-amber-900'
                }`}>
                  <span className={`font-extrabold uppercase tracking-wide text-[10px] ${
                    isDarkMode ? 'text-amber-300' : 'text-amber-800'
                  }`}>
                    Quy chuẩn định dạng dữ liệu dán:
                  </span>
                  <pre className={`font-mono text-[10px] leading-relaxed select-all p-2.5 rounded-xl border ${
                    isDarkMode
                      ? 'bg-slate-950/60 border-amber-400/20 text-amber-100'
                      : 'bg-white/80 border-amber-100 text-amber-950'
                  }`}>
{`Câu hỏi 1: Nội dung câu hỏi...
A: Lựa chọn A
B: Lựa chọn B
C: Lựa chọn C
D: Lựa chọn D

... đến câu hỏi cuối cùng

Đáp án:
1A 2B 3C 4D...`}
                  </pre>
                </div>

                {/* Main data input textarea */}
                <div className="space-y-2">
                  <label className={`block text-xs font-bold uppercase tracking-wider ${
                    isDarkMode ? 'text-slate-300' : 'text-slate-700'
                  }`}>
                    Nội dung đề thi hoặc Đáp án
                  </label>
                  <textarea
                    rows={12}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder="Hãy dán nội dung đoạn câu hỏi và phần đáp án phía cuối vào đây..."
                    className={`w-full p-4 border rounded-2xl text-xs font-mono transition resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                      isDarkMode
                        ? 'bg-slate-950/60 border-white/15 text-slate-100 placeholder:text-slate-500'
                        : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                    }`}
                  />
                </div>

                {/* Errors display if any */}
                {errorMsg && (
                  <div className={`flex items-center gap-2 border p-3 rounded-xl text-xs font-medium ${
                    isDarkMode
                      ? 'text-rose-300 bg-rose-500/15 border-rose-400/30'
                      : 'text-rose-600 bg-rose-50 border-rose-200'
                  }`}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Footer submit block */}
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddExamModal(false);
                      setErrorMsg('');
                    }}
                    className={`px-5 py-2.5 border rounded-xl text-xs font-bold cursor-pointer transition ${
                      isDarkMode
                        ? 'border-white/15 text-slate-300 hover:bg-white/10'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="button"
                    onClick={handleParseAndPromptExamName}
                    className="btn-shine px-6 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/20 cursor-pointer transition"
                  >
                    Tiếp tục phân tích đề
                  </button>
                </div>
              </>
            ) : (
              /* Step 2: Đặt tên cho bài kì thi */
              <>
                <div className="space-y-2 pr-8">
                  <div className={`flex items-center gap-2 ${isDarkMode ? 'text-indigo-400' : 'text-indigo-600'}`}>
                    <Sparkles className="w-5 h-5" />
                    <h3 className="text-xl font-extrabold font-sans">Đặt tên bài thi của bạn</h3>
                  </div>
                  <p className={`text-xs font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Hệ thống đã phân tích thành công{' '}
                    <strong className={isDarkMode ? 'text-indigo-300' : 'text-indigo-600'}>
                      {parsedQuestions.length} câu hỏi
                    </strong>
                    . Hãy đặt một tên gợi nhớ cho đề này.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className={`block text-xs font-bold uppercase tracking-wider ${
                      isDarkMode ? 'text-slate-300' : 'text-slate-700'
                    }`}>
                      Tên bài thi / Đề kỳ thi
                    </label>
                    <input
                      type="text"
                      value={customExamTitle}
                      onChange={(e) => setCustomExamTitle(e.target.value)}
                      placeholder="Ví dụ: Đề Ôn Tập Đợt 2 - Quy Trình Điều Độ"
                      className={`w-full px-4 py-3 border rounded-xl text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                        isDarkMode
                          ? 'bg-slate-950/60 border-white/15 text-white placeholder:text-slate-500'
                          : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                      }`}
                      autoFocus
                    />
                  </div>

                  {/* Summary of parsed sample */}
                  <div className={`border rounded-2xl p-4 space-y-2 ${
                    isDarkMode
                      ? 'bg-white/[0.04] border-white/10'
                      : 'bg-slate-50 border-slate-200'
                  }`}>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
                      Xem thử câu hỏi 1:
                    </span>
                    <p className={`text-xs font-bold leading-normal line-clamp-2 ${
                      isDarkMode ? 'text-white' : 'text-slate-800'
                    }`}>
                      {parsedQuestions[0]?.question}
                    </p>
                    <div className={`grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-medium pt-1 ${
                      isDarkMode ? 'text-slate-300' : 'text-slate-600'
                    }`}>
                      <div>A: {parsedQuestions[0]?.options?.A || 'N/A'}</div>
                      <div>B: {parsedQuestions[0]?.options?.B || 'N/A'}</div>
                      <div>C: {parsedQuestions[0]?.options?.C || 'N/A'}</div>
                      <div>D: {parsedQuestions[0]?.options?.D || 'N/A'}</div>
                    </div>
                    <span className={`inline-block mt-1 font-mono text-[10px] px-2 py-0.5 rounded font-extrabold border ${
                      isDarkMode
                        ? 'bg-indigo-500/15 border-indigo-400/30 text-indigo-300'
                        : 'bg-indigo-50 border-indigo-200 text-indigo-700'
                    }`}>
                      Đáp án đúng câu 1: {parsedQuestions[0]?.answer}
                    </span>
                  </div>
                </div>

                {/* Action buttons footer */}
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowExamNamingStep(false)}
                    className={`px-5 py-2.5 border rounded-xl text-xs font-bold cursor-pointer transition ${
                      isDarkMode
                        ? 'border-white/15 text-slate-300 hover:bg-white/10'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Quay lại sửa đề
                  </button>
                  <button
                    type="button"
                    onClick={handleFinalCreateExam}
                    disabled={!customExamTitle.trim()}
                    className="btn-shine px-6 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/20 cursor-pointer transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    TẠO BÀI TẬP
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </div>
      )}

      {/* Footer copyright */}
      <footer id="app-global-footer" className="text-center text-xs text-slate-400 font-medium">
      </footer>

      {/* Visitor Counter Capsule */}
      <div
        className={`fixed z-50 flex items-center select-none backdrop-blur-md border transition-all duration-300 cursor-pointer active:scale-95 ${
          isDarkMode
            ? 'bg-slate-900/80 border-white/15 text-slate-300 hover:bg-slate-900'
            : 'bg-white/90 border-slate-200/90 text-slate-600 hover:bg-white'
        } ${
          phase === 'quiz'
            ? 'bottom-1.5 left-1.5 px-2.5 py-0.5 rounded-lg gap-1.5 scale-90 opacity-65 hover:opacity-100 hover:scale-95 shadow-md'
            : 'bottom-4 left-4 px-3 py-1.5 rounded-full gap-2 shadow-lg scale-[0.78] hover:scale-[0.84] origin-bottom-left'
        }`}
      >
        <Eye className={`${phase === 'quiz' ? 'w-4 h-4' : 'w-5 h-5'} ${isDarkMode ? 'text-sky-400' : 'text-indigo-500'}`} />
        {visitorCount === null ? (
          <div className={`animate-spin rounded-full border-2 border-t-indigo-500 ${
            isDarkMode ? 'border-white/15' : 'border-slate-300'
          } ${phase === 'quiz' ? 'w-3 h-3' : 'w-4 h-4'}`} />
        ) : (
          <span className={`font-bold font-mono tabular-nums ${
            isDarkMode ? 'text-white' : 'text-slate-800'
          } ${phase === 'quiz' ? 'text-xs' : 'text-sm'}`}>
            {visitorCount}
          </span>
        )}
      </div>

      {/* Dev Sticky Badge Capsule */}
      <div
        onClick={() => setShowLogoModal(true)}
        className={`fixed z-50 flex items-center select-none backdrop-blur-md border transition-all duration-300 cursor-pointer active:scale-95 ${
          isDarkMode
            ? 'bg-slate-900/80 border-white/15 text-slate-300 hover:bg-slate-900'
            : 'bg-white/90 border-slate-200/90 text-slate-600 hover:bg-white'
        } ${
          phase === 'quiz'
            ? 'bottom-1.5 right-1.5 px-2 py-0.5 rounded-lg gap-1 scale-90 opacity-65 hover:opacity-100 hover:scale-95 shadow-md'
            : 'bottom-4 right-4 px-3 py-1.5 rounded-full gap-2 shadow-lg scale-[0.78] hover:scale-[0.84] origin-bottom-right'
        }`}
      >
        {phase !== 'quiz' && (
          <span className={`text-[11px] font-semibold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>Dev:</span>
        )}
        <span className={`font-handwritten font-bold tracking-normal leading-none ${
          isDarkMode ? 'text-white' : 'text-slate-800'
        } ${phase === 'quiz' ? 'text-sm mb-0' : 'text-lg mb-0.5'}`}>
          Đoàn Trọng Anh
        </span>
        <div className={`relative rounded-full overflow-hidden border shadow-xs shrink-0 flex items-center justify-center bg-gradient-to-br from-indigo-500 to-sky-500 text-white font-bold text-[8px] ${
          isDarkMode ? 'border-white/20' : 'border-slate-200'
        } ${phase === 'quiz' ? 'w-4 h-4' : 'w-6 h-6 ml-0.5'}`}>
          <span>DA</span>
          <img
            src={logoImg}
            alt="Dev Avatar"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        </div>
      </div>

      {/* Logo Lightbox Modal */}
      {showLogoModal && (
        <div
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-md z-[100] flex items-center justify-center p-4 transition-all duration-300"
          onClick={() => setShowLogoModal(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`relative max-w-sm w-full rounded-3xl p-6 shadow-2xl border flex flex-col items-center gap-4 ${
              isDarkMode
                ? 'bg-slate-900 border-white/15 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setShowLogoModal(false)}
              className={`absolute top-4 right-4 p-2 rounded-full transition-all cursor-pointer ${
                isDarkMode
                  ? 'text-slate-400 hover:text-white bg-white/10 hover:bg-white/20'
                  : 'text-slate-400 hover:text-slate-700 bg-slate-100 hover:bg-slate-200'
              }`}
            >
              <X className="w-4 h-4" />
            </button>

            {/* Logo Image */}
            <div className={`relative w-64 h-64 rounded-2xl overflow-hidden border shadow-md mt-4 flex items-center justify-center bg-gradient-to-br from-indigo-600 to-sky-500 text-white font-extrabold text-5xl ${
              isDarkMode ? 'border-white/15' : 'border-slate-100'
            }`}>
              <span>DA</span>
              <img
                src={logoImg}
                alt="Logo Full"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            </div>

            {/* Caption */}
            <div className="text-center space-y-1">
              <h4 className={`font-handwritten font-bold text-3xl tracking-normal ${
                isDarkMode ? 'text-white' : 'text-slate-800'
              }`}>
                Đoàn Trọng Anh
              </h4>
              <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">
                Creator &amp; Developer
              </p>
            </div>
          </motion.div>
        </div>
      )}

      {/* Admin Add User Modal */}
      {showAddUserModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm"
          onClick={() => setShowAddUserModal(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className={`relative overflow-hidden w-full max-w-lg rounded-3xl p-6 shadow-2xl border ${
              isDarkMode ? 'bg-slate-900/95 border-white/15 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            {/* Top accent bar */}
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-indigo-500" />

            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-4 border-b mb-5 ${
              isDarkMode ? 'border-white/10' : 'border-slate-200/80'
            }`}>
              <div className="flex items-center gap-3">
                <div className={`p-2.5 rounded-xl border ${
                  isDarkMode
                    ? 'bg-emerald-500/15 border-emerald-400/25 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-600'
                }`}>
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold tracking-tight">Quản lý &amp; Kiểm duyệt tài khoản</h3>
                  <p className={`text-xs font-medium ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Cấu hình chế độ truy cập và danh sách User được phép
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  isDarkMode ? 'hover:bg-white/10 text-slate-400 hover:text-white' : 'hover:bg-slate-100 text-slate-400 hover:text-slate-700'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Toggle Control for Account Verification / Moderation */}
            <div className={`p-4 rounded-2xl border mb-5 flex items-center justify-between gap-4 transition-all ${
              isDarkMode ? 'bg-white/[0.04] border-white/10' : 'bg-slate-50 border-slate-200'
            }`}>
              <div className="flex items-center gap-3">
                <div className={`p-2.5 rounded-xl shrink-0 ${
                  requireUserValidation ? 'bg-emerald-500/20 text-emerald-500' : 'bg-amber-500/20 text-amber-500'
                }`}>
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-extrabold flex items-center gap-2 flex-wrap">
                    Kiểm duyệt tài khoản
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold uppercase border ${
                      requireUserValidation
                        ? isDarkMode
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : isDarkMode
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {requireUserValidation ? 'Đang Bật' : 'Đang Tắt'}
                    </span>
                  </h4>
                  <p className={`text-xs mt-0.5 leading-snug ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    {requireUserValidation
                      ? 'BẬT: Chỉ những User có tên trong danh sách mới được phép truy cập vào làm bài.'
                      : 'TẮT: Cho phép tất cả mọi người tự do nhập tên và truy cập vào làm bài.'}
                  </p>
                </div>
              </div>

              {/* Toggle Switch */}
              <button
                type="button"
                onClick={() => handleToggleUserValidation(!requireUserValidation)}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  requireUserValidation ? 'bg-emerald-500' : isDarkMode ? 'bg-slate-600' : 'bg-slate-300'
                }`}
                title={requireUserValidation ? 'Bấm để TẮT kiểm duyệt' : 'Bấm để BẬT kiểm duyệt'}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                    requireUserValidation ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Input Area */}
            <div className="space-y-4 mb-6">
              <div>
                <label className={`block text-xs font-bold uppercase tracking-wider mb-1.5 ${
                  isDarkMode ? 'text-slate-400' : 'text-slate-500'
                }`}>
                  Tên / Mã tài khoản mới
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newUserAccount}
                    onChange={(e) => {
                      setNewUserAccount(e.target.value);
                      if (addUserError) setAddUserError('');
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleAddUserAccount(); }}
                    placeholder="Ví dụ: 25_Nguyễn Văn A hoặc A001234"
                    className={`flex-1 px-4 py-3 rounded-xl text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-500/30 border ${
                      isDarkMode
                        ? 'bg-white/5 border-white/15 focus:border-emerald-500 text-white placeholder:text-slate-500'
                        : 'bg-slate-50 border-slate-200 focus:border-emerald-600 text-slate-900 placeholder:text-slate-400'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={handleAddUserAccount}
                    className="btn-shine px-5 py-3 rounded-xl font-bold text-sm bg-emerald-600 hover:bg-emerald-500 text-white shadow-md transition flex items-center gap-2 cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    Thêm
                  </button>
                </div>
                {addUserError && (
                  <p className="mt-2 text-xs font-medium text-rose-500 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {addUserError}
                  </p>
                )}
              </div>

              {/* Whitelist Display */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-xs font-bold uppercase tracking-wider tabular-nums ${
                    isDarkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}>
                    Danh sách hiện tại ({allowedUsers.length} tài khoản)
                  </span>
                </div>
                <input
                  type="text"
                  value={userFilterText}
                  onChange={(e) => setUserFilterText(e.target.value)}
                  placeholder="Tìm kiếm tài khoản..."
                  className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-medium border mb-3 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 ${
                    isDarkMode
                      ? 'bg-white/5 border-white/10 text-white placeholder:text-slate-500'
                      : 'bg-slate-50 border-slate-200 text-slate-800 placeholder:text-slate-400'
                  }`}
                />
                <div className={`max-h-56 overflow-y-auto custom-scrollbar rounded-2xl p-2 border space-y-1 ${
                  isDarkMode ? 'bg-slate-950/40 border-white/10' : 'bg-slate-50 border-slate-200'
                }`}>
                  {allowedUsers
                    .filter(u => u.toLowerCase().includes(userFilterText.toLowerCase()))
                    .map((u, idx) => (
                      <div
                        key={idx}
                        className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 transition ${
                          isDarkMode ? 'bg-white/[0.04] text-slate-200 hover:bg-white/10' : 'bg-white text-slate-800 border border-slate-100 hover:bg-slate-100/80'
                        }`}
                      >
                        {editingUser === u ? (
                          <div className="flex items-center gap-2 flex-1">
                            <input
                              type="text"
                              value={editUserValue}
                              onChange={(e) => setEditUserValue(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') handleSaveEditUser(u); }}
                              className={`flex-1 px-2.5 py-1 rounded-md text-xs font-semibold border focus:outline-none ${
                                isDarkMode ? 'bg-slate-800 border-emerald-500 text-white' : 'bg-white border-emerald-600 text-slate-900'
                              }`}
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEditUser(u)}
                              className="p-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer shrink-0"
                              title="Lưu thay đổi"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEditingUser(null); setEditUserValue(''); }}
                              className={`p-1.5 rounded-md transition cursor-pointer shrink-0 ${
                                isDarkMode ? 'bg-slate-700 hover:bg-slate-600 text-slate-200' : 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                              }`}
                              title="Hủy"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="flex items-center gap-2 truncate min-w-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
                              <span className="truncate">{u}</span>
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {u === 'Admin-AMT' ? (
                                <span className={`text-[10px] px-2 py-0.5 rounded-md uppercase font-extrabold border ${
                                  isDarkMode
                                    ? 'bg-indigo-500/20 text-indigo-300 border-indigo-400/30'
                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                }`}>
                                  Admin
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => { setEditingUser(u); setEditUserValue(u); }}
                                    className="p-1 rounded-md hover:bg-indigo-500/20 text-slate-400 hover:text-indigo-400 transition cursor-pointer"
                                    title="Đổi tên tài khoản"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUser(u)}
                                    className="p-1 rounded-md hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition cursor-pointer"
                                    title="Xóa tài khoản khỏi danh sách"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  {allowedUsers.filter(u => u.toLowerCase().includes(userFilterText.toLowerCase())).length === 0 && (
                    <p className="text-center py-4 text-xs text-slate-400 italic">Không tìm thấy tài khoản nào</p>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className={`flex justify-end pt-3 border-t ${
              isDarkMode ? 'border-white/10' : 'border-slate-200/80'
            }`}>
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                className={`px-5 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  isDarkMode ? 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-200' : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                }`}
              >
                Đóng
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Confirmation Dialog Modal */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className={`w-full max-w-md p-6 rounded-3xl shadow-2xl border ${
              isDarkMode ? 'bg-slate-900 border-white/15 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-start gap-3.5 mb-4">
              <div className={`p-3 rounded-2xl border shrink-0 mt-0.5 ${
                isDarkMode
                  ? 'bg-amber-500/15 border-amber-400/30 text-amber-300'
                  : 'bg-amber-50 border-amber-200 text-amber-600'
              }`}>
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold">{confirmModal.title || 'Xác nhận thực hiện'}</h3>
                <p className={`text-xs font-medium mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  Bạn có chắc chắn muốn thực hiện thay đổi này không?
                </p>
              </div>
            </div>

            <p className={`text-xs sm:text-sm font-medium mb-6 leading-relaxed p-3.5 rounded-2xl border ${
              isDarkMode ? 'bg-white/5 border-white/10 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}>
              {confirmModal.message}
            </p>

            <div className={`flex items-center justify-end gap-3 pt-3 border-t ${
              isDarkMode ? 'border-white/10' : 'border-slate-200/80'
            }`}>
              <button
                type="button"
                onClick={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  isDarkMode ? 'bg-white/10 hover:bg-white/15 border-white/10 text-slate-200' : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                }`}
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="btn-shine px-5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-600/20 transition cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                Đồng ý thay đổi
              </button>
            </div>
          </motion.div>
        </div>
      )}

    </div>
  );
}
