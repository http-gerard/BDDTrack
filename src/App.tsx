import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BarChart3,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Target,
  TrendingUp,
  Users,
  Clock,
  ShieldCheck,
  ArrowRight,
  Mail,
  Phone,
  Building2,
  User,
  Lock,
  LogOut,
  Table as TableIcon,
  Download,
  Search,
  Settings,
  Plus,
  Trash2,
  Save,
  AlertCircle,
  X
} from 'lucide-react';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell
} from 'recharts';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

// Firebase imports
import { db, auth } from './firebase';
import {
  collection,
  addDoc,
  serverTimestamp,
  query,
  orderBy,
  onSnapshot,
  Timestamp,
  doc,
  getDoc,
  setDoc,
  deleteDoc
} from 'firebase/firestore';
import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  User as FirebaseUser
} from 'firebase/auth';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// --- Types ---

type Step = 'landing' | 'quiz' | 'lead-form' | 'results' | 'admin';

interface Category {
  id: string;
  name: string;
}

interface Question {
  id: number;
  text: string;
  categoryId: string;
  type?: 'choice' | 'open' | 'filter';
  flows?: string[]; // Which flows this question belongs to
  options?: {
    text: string;
    score: number;
    label?: string;
    nextQuestionId?: number;
    flowId?: string; // Which flow this option activates
  }[];
}

interface LeadData {
  name: string;
  email: string;
  company: string;
  phone: string;
  newsletter: boolean;
  privacyAccepted: boolean;
}

interface SavedLead extends LeadData {
  id: string;
  totalScore: number;
  answers: Record<number, number>;
  openAnswer?: string;
  createdAt: Timestamp;
}

// --- Data ---

const DEFAULT_CATEGORIES: Category[] = [
  { id: 'structuur', name: 'Structuur' },
  { id: 'proces', name: 'Proces' },
  { id: 'tools', name: 'Tools' },
  { id: 'people', name: 'People' },
];

const AVAILABLE_FLOWS = [
  { id: 'vragenlijst_1', name: 'Vragenlijst 1' },
  { id: 'vragenlijst_2', name: 'Vragenlijst 2' }
];

const DEFAULT_QUESTIONS: Question[] = [
  // Filter Question
  {
    id: 1,
    categoryId: '',
    type: 'filter',
    text: 'Welke rol omschrijft jouw situatie het best?',
    options: [
      { text: 'Ik ben zaakvoerder en doe zelf de sales', score: 0, nextQuestionId: 10, flowId: 'vragenlijst_1' },
      { text: 'Ik ben zaakvoerder en heb één of meerdere verkopers', score: 0, nextQuestionId: 100, flowId: 'vragenlijst_2' },
      { text: 'Ik ben sales manager', score: 0, nextQuestionId: 100, flowId: 'vragenlijst_2' },
      { text: 'Ik ben business developer', score: 0, nextQuestionId: 10, flowId: 'vragenlijst_1' },
      { text: 'Ik ben HR manager', score: 0, nextQuestionId: 100, flowId: 'vragenlijst_2' },
    ]
  },

  // Vragenlijst 1
  {
    id: 10,
    categoryId: 'structuur',
    flows: ['vragenlijst_1'],
    text: 'Hoe gestructureerd verloopt jouw sales vandaag?',
    options: [
      { text: 'Er is geen structuur.', score: 0, label: 'Slecht' },
      { text: 'De structuur zit vooral in mijn hoofd.', score: 33, label: 'Matig' },
      { text: 'Ik werk met vaste stappen van leadgeneratie tot closing.', score: 67, label: 'Goed' },
      { text: 'De salesstructuur staat duidelijk op papier en is schaalbaar.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 11,
    categoryId: 'structuur',
    flows: ['vragenlijst_1'],
    text: 'Wie is jouw ideale klant?',
    options: [
      { text: 'Geen idee van.', score: 0, label: 'Slecht' },
      { text: 'Iedereen.', score: 33, label: 'Matig' },
      { text: 'Het is duidelijk wie mijn A-klanten zijn, maar zeg tegen anderen ook ja.', score: 67, label: 'Goed' },
      { text: 'Mijn A-klanten benader ik proactief. B-klanten neem ik aan als ze mij benaderen. Tegen de rest zeg ik nee.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 12,
    categoryId: 'proces',
    flows: ['vragenlijst_1'],
    text: 'Hoe pak jij (warme) prospectie aan?',
    options: [
      { text: 'Ik maak geen tijd voor prospectie.', score: 0, label: 'Slecht' },
      { text: 'Ik prospecteer af en toe, maar zonder vaste aanpak of ritme.', score: 33, label: 'Matig' },
      { text: 'Ik maak bewust tijd om te prospecteren.', score: 67, label: 'Goed' },
      { text: 'Ik prospecteer gericht op mijn ideale klant, onder andere via warme introducties.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 13,
    categoryId: 'proces',
    flows: ['vragenlijst_1'],
    text: 'Investeer jij in jouw netwerk?',
    options: [
      { text: 'Ik ben vandaag niet actief bezig met mijn netwerk.', score: 0, label: 'Slecht' },
      { text: 'Ik wacht af tot mensen mij benaderen.', score: 33, label: 'Matig' },
      { text: 'Ik contacteer mijn connecties geregeld voor warme introducties.', score: 67, label: 'Goed' },
      { text: 'Ik onderhoud mijn netwerk bewust door voldoende terug te geven.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 14,
    categoryId: 'people',
    flows: ['vragenlijst_1'],
    text: 'Hoe sterk voel jij je in commerciële gesprekken?',
    options: [
      { text: 'Sales is mijn ding niet.', score: 0, label: 'Slecht' },
      { text: 'Ik verkoop op buikgevoel, maar voel me daarin vaak onzeker.', score: 33, label: 'Matig' },
      { text: 'Ik trek mijn plan, maar heb eigenlijk geen structuur.', score: 67, label: 'Goed' },
      { text: 'Ik heb een duidelijke commerciële aanpak en weet perfect hoe ik deals moet closen.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 15,
    categoryId: 'tools',
    flows: ['vragenlijst_1'],
    text: 'Staan leads, opportuniteiten én dealcycles in een CRM systeem?',
    options: [
      { text: 'Wat is een CRM-systeem?', score: 0, label: 'Slecht' },
      { text: 'Ik houd dit bij in Excel.', score: 33, label: 'Matig' },
      { text: 'Ik heb een CRM-systeem met onze prospecten en klanten in. Buiten registratie doen we hier niets mee.', score: 67, label: 'Goed' },
      { text: 'Ik heb een CRM-systeem en gebruik dit actief om te verkopen.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 16,
    categoryId: 'people',
    flows: ['vragenlijst_1'],
    text: 'Hoeveel ruimte heb jij vandaag om bezig te zijn met sales?',
    options: [
      { text: 'Ik heb er geen tijd voor.', score: 0, label: 'Slecht' },
      { text: 'Ik neem het erbij omdat het moet.', score: 33, label: 'Matig' },
      { text: 'Er is tijd voor, maar bij operationele drukte valt het als eerste weg.', score: 67, label: 'Goed' },
      { text: 'Ik reserveer bewust tijd voor sales en hou me hier ook aan.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 17,
    categoryId: 'proces',
    flows: ['vragenlijst_1'],
    text: 'Weet jij wat jouw salesinspanningen opleveren?',
    options: [
      { text: 'Geen idee.', score: 0, label: 'Slecht' },
      { text: 'Ik weet ongeveer wat werkt, op buikgevoel.', score: 33, label: 'Matig' },
      { text: 'Ik meet het.', score: 67, label: 'Goed' },
      { text: 'Ik weet, meet én stuur bij.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 18,
    categoryId: '',
    flows: ['vragenlijst_1'],
    text: 'Waar wil jij de komende 6 maanden commercieel de grootste stap zetten?',
    type: 'open'
  },

  // Vragenlijst 2
  {
    id: 100,
    categoryId: 'structuur',
    flows: ['vragenlijst_2'],
    text: 'Hoe duidelijk is jouw salesplan?',
    options: [
      { text: 'Er is geen salesplan aanwezig.', score: 0, label: 'Slecht' },
      { text: 'Ik heb een idee van de richting, maar is niet concreet uitgewerkt.', score: 33, label: 'Matig' },
      { text: 'Het plan is duidelijk, de operationele uitrol moet nog volgen.', score: 67, label: 'Goed' },
      { text: 'Er is een duidelijk salesplan dat mijn team houvast geeft in doelen, focus en proactieve acties.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 101,
    categoryId: 'people',
    flows: ['vragenlijst_2'],
    text: 'Hoe proactief is de salesaanpak van jouw team?',
    options: [
      { text: 'Eerder reactief: wat binnenkomt, daar doen we iets mee.', score: 0, label: 'Slecht' },
      { text: 'Na een afspraak sturen we een offerte uit en wachten we op reactie van de klant.', score: 33, label: 'Matig' },
      { text: 'We volgen een vaste kadans voor afspraken en opvolging.', score: 67, label: 'Goed' },
      { text: 'Proactiviteit zit verweven in het volledige salesproces van leadgeneratie tot closing. We zijn echte hunters.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 102,
    categoryId: 'proces',
    flows: ['vragenlijst_2'],
    text: 'Hoe georganiseerd is prospectie binnen jouw team?',
    options: [
      { text: 'We doen geen actieve prospectie.', score: 0, label: 'Slecht' },
      { text: 'Wanneer er geen nieuwe business binnenkomt, schieten we in actie.', score: 33, label: 'Matig' },
      { text: 'Het team werkt met duidelijke prospectie-momenten en doelstellingen.', score: 67, label: 'Goed' },
      { text: 'Warme prospectie is onderdeel van het proces en zorgt voor constante leads.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 103,
    categoryId: 'proces',
    flows: ['vragenlijst_2'],
    text: 'Hoe uniform werkt jouw team vandaag?',
    options: [
      { text: 'Iedereen werkt op zijn of haar eigen manier.', score: 0, label: 'Slecht' },
      { text: 'De aanpak verschilt, er worden wel best practices en kennis gedeeld.', score: 33, label: 'Matig' },
      { text: 'Er is een duidelijk salesproces, op papier.', score: 67, label: 'Goed' },
      { text: 'Het team werkt consequent volgens een helder proces met duidelijke fasen, opvolging en verantwoordelijkheden.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 104,
    categoryId: 'tools',
    flows: ['vragenlijst_2'],
    text: 'Investeert het team in zijn/haar netwerk?',
    options: [
      { text: 'Ons netwerk is niet relevant.', score: 0, label: 'Slecht' },
      { text: 'We vertellen over ons bedrijf in de hoop dat mensen naar ons toe komen.', score: 33, label: 'Matig' },
      { text: 'Het team contacteert zijn of haar connecties geregeld voor warme introducties.', score: 67, label: 'Goed' },
      { text: 'Het team onderhoudt zijn of haar netwerk door voldoende terug te geven.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 105,
    categoryId: 'people',
    flows: ['vragenlijst_2'],
    text: 'In welke mate heeft jouw team vandaag voldoende commerciële slagkracht?',
    options: [
      { text: 'We hebben handen te kort.', score: 0, label: 'Slecht' },
      { text: 'Er zijn voldoende mensen, toch lopen er zaken mis.', score: 33, label: 'Matig' },
      { text: 'We hebben voldoende capaciteit om de belangrijkste opportuniteiten degelijk te behandelen.', score: 67, label: 'Goed' },
      { text: 'Er is voldoende capaciteit waardoor we proactief aan sales kunnen doen.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 106,
    categoryId: 'tools',
    flows: ['vragenlijst_2'],
    text: 'Hoe wordt jullie CRM-systeem gebruikt?',
    options: [
      { text: 'Wat is een CRM-systeem?', score: 0, label: 'Slecht' },
      { text: 'Mijn team registreert niet alles even volledig of correct. Chaos!', score: 33, label: 'Matig' },
      { text: 'Ik heb een duidelijk overzicht en mijn team houdt de meeste info goed bij in het CRM.', score: 67, label: 'Goed' },
      { text: 'Het is de basis voor onze structuur, opvolging en forecasting.', score: 100, label: 'Perfect' },
    ]
  },
  {
    id: 107,
    categoryId: '',
    flows: ['vragenlijst_2'],
    text: 'Waar wil jij de komende 6 maanden commercieel de grootste stap zetten?',
    type: 'open'
  },
];

// --- Components ---

const ProgressBar = ({ current, total }: { current: number; total: number }) => {
  const progress = (current / total) * 100;
  return (
    <div className="w-full h-1 bg-zinc-200 rounded-full overflow-hidden mb-8">
      <motion.div
        className="h-full bg-accent"
        initial={{ width: 0 }}
        animate={{ width: `${progress}%` }}
        transition={{ duration: 0.5 }}
      />
    </div>
  );
};

export default function App() {
  const [step, setStep] = useState<Step>('landing');
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [questionHistory, setQuestionHistory] = useState<number[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [openAnswer, setOpenAnswer] = useState('');
  const [leadData, setLeadData] = useState<LeadData>({
    name: '',
    email: '',
    company: '',
    phone: '',
    newsletter: false,
    privacyAccepted: false
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isAdTraffic, setIsAdTraffic] = useState(false);
  const [showAdminTrigger, setShowAdminTrigger] = useState(false);
  const [clickCount, setClickCount] = useState(0);

  // Admin state
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [leads, setLeads] = useState<SavedLead[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [selectedLead, setSelectedLead] = useState<SavedLead | null>(null);
  const [filterText, setFilterText] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [questions, setQuestions] = useState<Question[]>(DEFAULT_QUESTIONS);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [adminTab, setAdminTab] = useState<'leads' | 'questions' | 'categories'>('leads');
  const [isSavingQuestions, setIsSavingQuestions] = useState(false);
  const [isSavingCategories, setIsSavingCategories] = useState(false);
  const [permissionError, setPermissionError] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [leadToDelete, setLeadToDelete] = useState<string | null>(null);
  const [selectedFlow, setSelectedFlow] = useState<string | null>(null);
  const [showAppointmentModal, setShowAppointmentModal] = useState(false);
  const [appointmentTime, setAppointmentTime] = useState('');
  const [isSubmittingAppointment, setIsSubmittingAppointment] = useState(false);
  const [appointmentSuccess, setAppointmentSuccess] = useState(false);
  const reportRef = React.useRef<HTMLDivElement>(null);

  const totalQuestionsInPath = useMemo(() => {
    if (!selectedFlow) return 11; // Default assumption

    // Count questions that belong to the selected flow + filter questions
    const flowQuestions = questions.filter(q =>
      q.type === 'filter' || (q.flows && q.flows.includes(selectedFlow))
    );
    return flowQuestions.length;
  }, [selectedFlow, questions]);

  const fetchQuestions = async (showError = false) => {
    try {
      const qDocRef = doc(db, 'settings', 'questions');
      const qDocSnap = await getDoc(qDocRef);
      if (qDocSnap.exists()) {
        const remoteData = qDocSnap.data().data;
        // Check if the remote data is the latest version (contains "Welke rol omschrijft jouw situatie het best?")
        const isLatestVersion = remoteData.some((q: any) => q.text === 'Welke rol omschrijft jouw situatie het best?');
        if (isLatestVersion) {
          // Deduplicate questions by ID to prevent key errors and logic loops
          const uniqueRemoteData = Array.from(new Map(remoteData.map((item: any) => [item.id, item])).values());
          setQuestions(uniqueRemoteData as Question[]);
        } else if (isAdmin) {
          // If admin is logged in, automatically upgrade the remote data
          await setDoc(qDocRef, { data: DEFAULT_QUESTIONS });
        }
      } else if (isAdmin) {
        await setDoc(qDocRef, { data: DEFAULT_QUESTIONS });
      }

      const cDocRef = doc(db, 'settings', 'categories');
      const cDocSnap = await getDoc(cDocRef);
      if (cDocSnap.exists()) {
        const remoteCats = cDocSnap.data().data;
        const isLatestCats = remoteCats.some((c: any) => c.id === 'structuur');
        if (isLatestCats) {
          setCategories(remoteCats);
        } else if (isAdmin) {
          await setDoc(cDocRef, { data: DEFAULT_CATEGORIES });
        }
      } else if (isAdmin) {
        await setDoc(cDocRef, { data: DEFAULT_CATEGORIES });
      }

      setPermissionError(false);
    } catch (error: any) {
      if (error?.code === 'permission-denied') {
        setPermissionError(true);
        if (isAdmin && showError) {
          console.error("Admin: Geen toegang tot settings. Controleer je Firestore Rules.", {
            error,
            currentUser: auth.currentUser?.email,
            isAdminState: isAdmin,
            expectedAdmin: "pannenkoekenheld@outlook.com"
          });
        }
      } else if (showError) {
        console.error("Error fetching settings:", error);
      }
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('source') === 'ads') {
      setIsAdTraffic(true);
    }

    const handlePath = () => {
      const path = window.location.pathname;
      if (path === '/bedankt') {
        setStep('results');
      } else if (path === '/admin') {
        setStep('admin');
      }

      // Trigger marketing tracking if available
      if (typeof (window as any).fbq === 'function') {
        (window as any).fbq('track', 'PageView');
      }
    };

    handlePath();

    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      // Simple admin check based on the email provided in context
      setIsAdmin(u?.email?.toLowerCase() === 'pannenkoekenheld@outlook.com');
    });

    window.addEventListener('popstate', handlePath);

    return () => {
      unsubscribe();
      window.removeEventListener('popstate', handlePath);
    };
  }, []);

  useEffect(() => {
    fetchQuestions(isAdmin);
  }, [isAdmin]);

  const handleRetryPermissions = async () => {
    setIsRetrying(true);
    await fetchQuestions(true);
    setTimeout(() => setIsRetrying(false), 1000);
  };

  useEffect(() => {
    if (step === 'admin' && isAdmin) {
      const q = query(collection(db, 'leads'), orderBy('createdAt', 'desc'));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const leadsData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as SavedLead[];
        setLeads(leadsData);
        setPermissionError(false);
      }, (error: any) => {
        console.error("Firestore error:", error);
        if (error?.code === 'permission-denied') {
          setPermissionError(true);
        }
      });
      return () => unsubscribe();
    }
  }, [step, isAdmin]);

  const totalScore = useMemo(() => {
    const scoredQuestions = questions.filter(q => q.type !== 'open' && q.type !== 'filter');
    if (scoredQuestions.length === 0) return 0;

    // Only count questions that were actually answered (visible in history)
    const answeredScoredQuestions = scoredQuestions.filter(q => questionHistory.includes(questions.indexOf(q)));
    if (answeredScoredQuestions.length === 0) return 0;

    const total = answeredScoredQuestions.reduce((sum, q) => {
      const answerIdx = answers[q.id];
      if (typeof answerIdx === 'number' && q.options && q.options[answerIdx]) {
        return sum + q.options[answerIdx].score;
      }
      return sum;
    }, 0);
    return Math.round(total / answeredScoredQuestions.length);
  }, [answers, questions, questionHistory]);

  const filteredLeads = useMemo(() => {
    return leads.filter(lead => {
      const matchesText =
        lead.name.toLowerCase().includes(filterText.toLowerCase()) ||
        lead.company.toLowerCase().includes(filterText.toLowerCase()) ||
        lead.email.toLowerCase().includes(filterText.toLowerCase());

      const leadDate = lead.createdAt?.toDate();
      let matchesDate = true;

      if (startDate) {
        const start = new Date(startDate);
        start.setHours(0, 0, 0, 0);
        matchesDate = matchesDate && leadDate >= start;
      }

      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        matchesDate = matchesDate && leadDate <= end;
      }

      return matchesText && matchesDate;
    });
  }, [leads, filterText, startDate, endDate]);

  const chartData = useMemo(() => {
    const categoryScores: Record<string, { sum: number; count: number }> = {};

    // Map to find category by ID or Name (case-insensitive)
    const catMap: Record<string, string> = {};
    categories.forEach(cat => {
      const id = String(cat.id).trim();
      const name = String(cat.name).trim().toLowerCase();
      categoryScores[id] = { sum: 0, count: 0 };
      catMap[id] = id;
      catMap[name] = id;
    });

    questions.forEach((q, idx) => {
      if (q.type === 'open' || q.type === 'filter') return;
      if (!questionHistory.includes(idx)) return;

      const qCatId = String(q.categoryId || '').trim();
      // Try to find by ID first, then by matching the category name if the ID is actually a name
      let targetId = catMap[qCatId];

      if (!targetId) {
        // Fallback: search categories for a name match
        const foundCat = categories.find(c => c.name.toLowerCase().trim() === qCatId.toLowerCase());
        if (foundCat) targetId = foundCat.id;
      }

      if (targetId && categoryScores[targetId]) {
        const answerIdx = answers[q.id];
        if (typeof answerIdx === 'number' && q.options && q.options[answerIdx]) {
          categoryScores[targetId].sum += q.options[answerIdx].score;
          categoryScores[targetId].count++;
        }
      }
    });

    return categories.map(cat => {
      const id = String(cat.id).trim();
      const stats = categoryScores[id];
      const score = stats.count > 0 ? Math.round(stats.sum / stats.count) : 0;
      return {
        subject: cat.name,
        A: score,
        fullMark: 100,
        id: cat.id
      };
    });
  }, [answers, questions, categories, questionHistory]);

  const getCategoryFeedback = (categoryId: string, score: number) => {
    const isVragenlijst1 = selectedFlow === 'vragenlijst_1';

    const feedback: Record<string, Record<string, Record<string, string>>> = {
      v1: {
        structuur: {
          q1: "Je commerciële aanpak mist vandaag nog een duidelijke richting. Veel gebeurt ad hoc, waardoor focus en prioriteiten ontbreken.",
          q2: "Je hebt al een idee van waar je naartoe wil, maar je dient nog verder uit te diepen rond doelstellingen en strategie om echt richting te geven aan je salesaanpak.",
          q3: "Er zit duidelijke structuur in je commerciële aanpak. Je weet waar je op focust en maakt al bewustere keuzes.",
          q4: "Je commerciële structuur zit sterk. Je weet heel goed waar je op inzet en gebruikt dat als vaste leidraad voor je sales."
        },
        proces: {
          q1: "Je salesproces verloopt vandaag nog te veel op gevoel. Daardoor gaan opvolging en opportuniteiten sneller verloren.",
          q2: "Je hebt al een aantal vaste stappen in je hoofd, maar het proces is nog niet strak genoeg om consequent resultaat op te leveren.",
          q3: "Je salesproces geeft al behoorlijk wat houvast. Gesprekken, opvolging en volgende stappen verlopen meestal gestructureerd en op een proactieve manier",
          q4: "Je salesproces zit sterk in elkaar. Je werkt met duidelijke stappen en creëert opportuniteiten in plaats van erop te zitten wachten."
        },
        people: {
          q1: "Je commerciële slagkracht leunt vandaag nog te veel op intuïtie. Er is potentieel, maar nog te weinig houvast in aanpak en vaardigheden.",
          q2: "Je hebt een basis in sales, maar voelt dat er nog groei mogelijk is in scherpte, vertrouwen en commerciële techniek.",
          q3: "Je commerciële basis is goed. Je weet hoe je gesprekken voert, al blijf je nog op de oppervlakte hangen om écht tot resultaat te komen in die laatste fase.",
          q4: "Je commerciële expertise zit sterk. Je combineert inzicht, vertrouwen en aanpak om kansen bewust om te zetten naar deals."
        },
        tools: {
          q1: "Je tools geven vandaag nog weinig houvast. Daardoor mis je overzicht en laat je commerciële kansen sneller liggen.",
          q2: "Je gebruikt al enkele tools, maar nog niet consequent genoeg om er echt grip en sturing uit te halen.",
          q3: "Je tools ondersteunen je salesaanpak goed. Je hebt overzicht en gebruikt je systemen meestal op een correcte manier.",
          q4: "Je tools werken echt in je voordeel. Je hebt sterk overzicht en gebruikt je systemen actief om gericht op te volgen en bij te sturen."
        }
      },
      v2: {
        structuur: {
          q1: "Er ontbreekt vandaag nog aan duidelijke richting in de commerciële aanpak van je team. Daardoor is de focus te versnipperd.",
          q2: "Je hebt al een aantal duidelijke accenten gelegd, maar de structuur is nog goed genoeg vertaald om het team mee te krijgen.",
          q3: "Er zit duidelijke lijn in jullie commerciële aanpak. Je team weet waar de focus ligt en kan van daaruit gerichter werken.",
          q4: "Jullie commerciële structuur zit sterk. Prioriteiten, focus en keuzes zijn helder en vormen een duidelijke leidraad voor het team."
        },
        proces: {
          q1: "Het salesproces van je team mist vandaag nog te veel houvast. Daardoor gaan opvolging, verantwoordelijkheid en conversie sneller verloren.",
          q2: "Er zijn al een aantal processtappen aanwezig, maar het geheel is nog niet consistent genoeg om het team echt voorspelbaar te laten werken.",
          q3: "Jullie salesproces geeft al behoorlijk wat houvast. Het team werkt meestal volgens een duidelijke proactieve flow van contact tot opvolging.",
          q4: "Jullie salesproces zit sterk in elkaar. Het team werkt met duidelijke stappen, eigenaarschap en een consequente opvolging."
        },
        people: {
          q1: "De commerciële basis in je team is vandaag nog te wisselend. Daardoor hangt resultaat te vaak af van individuen in plaats van van een sterke ploeg. Er wordt eerder reactief gewerkt.",
          q2: "Er zit potentieel in het team, maar nog niet iedereen zit op hetzelfde niveau in aanpak, vertrouwen en commerciële slagkracht. Er wordt eerder reactief gewerkt.",
          q3: "Je team beschikt over een goede commerciële basis. De meeste mensen weten hoe ze opportuniteiten degelijk moeten opnemen en opvolgen om tot resultaat te komen.",
          q4: "Je team is commercieel sterk. Er is duidelijke maturiteit en proactiviteit in aanpak, gesprekken, opvolging en het omzetten van kansen in concrete resultaten."
        },
        tools: {
          q1: "Jullie tools geven vandaag nog te weinig overzicht. Daardoor mis jij grip op pipeline, opvolging en commerciële acties van het team.",
          q2: "Jullie werken al met tools, maar nog niet consequent of volledig genoeg om er echt duidelijk overzicht en sturing uit te halen.",
          q3: "De tools ondersteunen jullie salesaanpak goed. Jij hebt overzicht en het team registreert de meeste informatie op een bruikbare manier.",
          q4: "Jullie tools zijn een sterke commerciële hefboom. Jij hebt duidelijk overzicht en het team gebruikt de systemen consequent als basis voor opvolging en sturing."
        }
      }
    };

    const set = isVragenlijst1 ? feedback.v1 : feedback.v2;
    const catFeedback = set[categoryId];

    if (!catFeedback) return "";

    if (score <= 25) return catFeedback.q1;
    if (score <= 50) return catFeedback.q2;
    if (score <= 75) return catFeedback.q3;
    return catFeedback.q4;
  };

  const handleStart = () => {
    setAnswers({});
    setQuestionHistory([0]);
    setCurrentQuestionIdx(0);
    setSelectedFlow(null);
    setLeadData({
      name: '',
      email: '',
      company: '',
      phone: '',
      newsletter: false,
      privacyAccepted: false
    });
    setStep('quiz');
  };

  const handleAnswer = (optionIdx: number, nextQuestionId?: number) => {
    const currentQuestion = questions[currentQuestionIdx];
    const newAnswers = { ...answers };
    newAnswers[currentQuestion.id] = optionIdx;
    setAnswers(newAnswers);

    // Set flow if option has flowId
    if (currentQuestion.type === 'filter') {
      const selectedOption = currentQuestion.options?.[optionIdx];
      if (selectedOption?.flowId) {
        setSelectedFlow(selectedOption.flowId);
      }
    }

    if (nextQuestionId) {
      const nextIdx = questions.findIndex(q => q.id === nextQuestionId);
      if (nextIdx !== -1) {
        setQuestionHistory([...questionHistory, nextIdx]);
        setCurrentQuestionIdx(nextIdx);
        return;
      }
    }

    // Default sequential behavior if no nextQuestionId
    if (currentQuestionIdx < questions.length - 1) {
      if (currentQuestion.type === 'open') {
        setStep('lead-form');
      } else {
        // Find next question that belongs to the current flow (or is a filter question)
        let nextIdx = currentQuestionIdx + 1;
        while (nextIdx < questions.length) {
          const nextQ = questions[nextIdx];
          if (nextQ.type === 'filter' || !selectedFlow || (nextQ.flows && nextQ.flows.includes(selectedFlow))) {
            setQuestionHistory([...questionHistory, nextIdx]);
            setCurrentQuestionIdx(nextIdx);
            return;
          }
          nextIdx++;
        }
        // If no next question in flow, go to lead form
        setStep('lead-form');
      }
    } else {
      setStep('lead-form');
    }
  };

  const handleOpenAnswer = (text: string) => {
    setOpenAnswer(text);
  };

  const handleNext = () => {
    // Open questions are currently always at the end of a branch
    if (questions[currentQuestionIdx].type === 'open') {
      setStep('lead-form');
    } else if (currentQuestionIdx < questions.length - 1) {
      const nextIdx = currentQuestionIdx + 1;
      setQuestionHistory([...questionHistory, nextIdx]);
      setCurrentQuestionIdx(nextIdx);
    } else {
      setStep('lead-form');
    }
  };

  const handleBack = () => {
    if (questionHistory.length > 1) {
      const newHistory = [...questionHistory];
      newHistory.pop();
      const prevIdx = newHistory[newHistory.length - 1];
      setQuestionHistory(newHistory);
      setCurrentQuestionIdx(prevIdx);
    } else {
      setStep('landing');
      window.history.pushState({}, '', '/');
    }
  };

  const handleSubmitLead = async (e: React.FormEvent) => {
    e.preventDefault();

    // Basic email validation regex
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(leadData.email)) {
      alert('Het ingevoerde e-mailadres is ongeldig. Controleer het formaat (bijv. naam@bedrijf.nl).');
      return;
    }

    // Basic phone validation (at least 8 digits)
    const phoneClean = leadData.phone.replace(/[^0-9]/g, '');
    if (phoneClean.length < 8) {
      alert('Voer een geldig telefoonnummer in (minimaal 8 cijfers).');
      return;
    }

    setIsSubmitting(true);

    try {
      await addDoc(collection(db, 'leads'), {
        ...leadData,
        answers,
        openAnswer,
        totalScore,
        flowId: selectedFlow,
        createdAt: serverTimestamp(),
        source: isAdTraffic ? 'ads' : 'organic'
      });

      // Zapier Webhook - Only for ad traffic
      if (isAdTraffic) {
        try {
          await fetch('https://hooks.zapier.com/hooks/catch/21984997/ujczp7q/', {
            method: 'POST',
            mode: 'no-cors',
            body: JSON.stringify({
              ...leadData,
              answers,
              openAnswer,
              totalScore,
              flowId: selectedFlow,
              source: 'ads',
              timestamp: new Date().toISOString()
            })
          });
        } catch (zapierError) {
          console.error('Zapier sync failed:', zapierError);
        }
      }

      // Sync with ActiveCampaign only if newsletter is checked
      if (leadData.newsletter) {
        try {
          await fetch('api/activecampaign.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...leadData,
              answers,
              openAnswer,
              totalScore,
              flowId: selectedFlow
            })
          });
        } catch (acError) {
          console.error('ActiveCampaign sync failed:', acError);
          // We don't block the user if AC fails, as the lead is already in Firestore
        }
      }

      setStep('results');
      window.history.pushState({}, '', `/bedankt${window.location.search}`);
    } catch (error) {
      console.error('Error submitting lead:', error);
      alert('Er is een fout opgetreden bij het opslaan van uw gegevens. Probeer het later opnieuw.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmAppointment = async () => {
    if (!appointmentTime.trim()) {
      alert('Voer a.u.b. een moment in dat u het beste uitkomt.');
      return;
    }

    setIsSubmittingAppointment(true);
    try {
      const response = await fetch('api/appointment.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...leadData,
          appointmentTime
        })
      });

      if (response.ok) {
        setAppointmentSuccess(true);
        setTimeout(() => {
          setShowAppointmentModal(false);
          setAppointmentSuccess(false);
          setAppointmentTime('');
        }, 3000);
      } else {
        throw new Error('Failed to send appointment request');
      }
    } catch (error) {
      console.error('Appointment Error:', error);
      alert('Er is iets misgegaan bij het versturen van uw aanvraag. Probeer het later opnieuw.');
    } finally {
      setIsSubmittingAppointment(false);
    }
  };

  const handleDownloadPDF = async () => {
    if (!reportRef.current) return;
    setIsGeneratingPDF(true);

    try {
      const element = reportRef.current;

      // Wait a bit for charts to render
      await new Promise(resolve => setTimeout(resolve, 1000));

      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#F8F5F1',
        allowTaint: true,
        scrollX: 0,
        scrollY: 0,
        windowWidth: 794,
        onclone: (clonedDoc) => {
          // Workaround for html2canvas oklab/oklch parsing error
          // Remove any CSS rules that use oklab or oklch
          const styleSheets = clonedDoc.styleSheets;
          for (let i = 0; i < styleSheets.length; i++) {
            try {
              const rules = styleSheets[i].cssRules;
              for (let j = rules.length - 1; j >= 0; j--) {
                const rule = rules[j] as CSSStyleRule;
                if (rule.cssText && (rule.cssText.includes('oklab') || rule.cssText.includes('oklch'))) {
                  styleSheets[i].deleteRule(j);
                }
              }
            } catch (e) {
              // Skip cross-origin stylesheets
            }
          }
        }
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      // Add background color to the whole PDF page
      pdf.setFillColor(248, 245, 241); // #F8F5F1
      pdf.rect(0, 0, pdfWidth, pdfHeight, 'F');

      const imgWidth = canvas.width;
      const imgHeight = canvas.height;
      const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
      const imgX = (pdfWidth - imgWidth * ratio) / 2;
      const imgY = 0;

      pdf.addImage(imgData, 'PNG', imgX, imgY, imgWidth * ratio, imgHeight * ratio);

      // Manually add clickable links since we're using an image
      // Contact link - aligned with the right column "Volgende Stappen" section
      // Moving Y higher (e.g., 118mm) and narrowing height to 10mm to avoid next line
      pdf.link(105, 118, 90, 10, { url: 'https://www.saleswise.eu/contact/' });
      // Footer link
      pdf.link(70, 275, 70, 10, { url: 'https://www.saleswise.eu' });

      pdf.save(`SalesWise_SalesCheck_${leadData.name.replace(/\s+/g, '_')}.pdf`);
    } catch (error) {
      console.error('Error generating PDF:', error);
      alert('Er is een fout opgetreden bij het genereren van de PDF.');
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoggingIn(true);
    try {
      await signInWithEmailAndPassword(auth, adminEmail.trim(), adminPassword);
    } catch (error: any) {
      console.error("Login error:", error);
      if (error.code === 'auth/invalid-email') {
        alert('Ongeldig e-mailadres formaat.');
      } else if (
        error.code === 'auth/user-not-found' ||
        error.code === 'auth/wrong-password' ||
        error.code === 'auth/invalid-credential'
      ) {
        alert('E-mailadres of wachtwoord is onjuist.');
      } else {
        alert('Inloggen mislukt. Controleer uw gegevens.');
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setStep('landing');
    window.history.pushState({}, '', '/');
  };

  const handleSaveQuestions = async () => {
    setIsSavingQuestions(true);
    try {
      await setDoc(doc(db, 'settings', 'questions'), { data: questions });
      setPermissionError(false);
      alert('Vragen succesvol opgeslagen!');
    } catch (error: any) {
      console.error("Error saving questions:", error);
      if (error?.code === 'permission-denied') {
        setPermissionError(true);
      }
      alert('Fout bij het opslaan van vragen.');
    } finally {
      setIsSavingQuestions(false);
    }
  };

  const handleSaveCategories = async () => {
    setIsSavingCategories(true);
    try {
      await setDoc(doc(db, 'settings', 'categories'), { data: categories });
      setPermissionError(false);
      alert('Categorieën succesvol opgeslagen!');
    } catch (error: any) {
      console.error("Error saving categories:", error);
      if (error?.code === 'permission-denied') {
        setPermissionError(true);
      }
      alert('Fout bij het opslaan van categorieën.');
    } finally {
      setIsSavingCategories(false);
    }
  };

  const updateQuestion = (idx: number, field: keyof Question, value: any) => {
    const newQuestions = [...questions];
    newQuestions[idx] = { ...newQuestions[idx], [field]: value };
    setQuestions(newQuestions);
  };

  const updateCategory = (idx: number, field: keyof Category, value: any) => {
    const newCategories = [...categories];
    newCategories[idx] = { ...newCategories[idx], [field]: value };
    setCategories(newCategories);
  };

  const addCategory = () => {
    const newCategory: Category = {
      id: `cat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: 'Nieuwe Categorie'
    };
    setCategories([...categories, newCategory]);
  };

  const removeCategory = (idx: number) => {
    const catToRemove = categories[idx];
    const hasQuestions = questions.some(q => q.categoryId === catToRemove.id);

    if (hasQuestions) {
      alert('Deze categorie kan niet worden verwijderd omdat er nog vragen aan gekoppeld zijn.');
      return;
    }

    if (confirm('Weet je zeker dat je deze categorie wilt verwijderen?')) {
      const newCategories = categories.filter((_, i) => i !== idx);
      setCategories(newCategories);
    }
  };

  const updateOption = (qIdx: number, oIdx: number, field: string, value: any) => {
    const newQuestions = [...questions];
    const newOptions = [...(newQuestions[qIdx].options || [])];
    newOptions[oIdx] = { ...newOptions[oIdx], [field]: value };
    newQuestions[qIdx] = { ...newQuestions[qIdx], options: newOptions };
    setQuestions(newQuestions);
  };

  const addOption = (qIdx: number) => {
    const newQuestions = [...questions];
    const newOptions = [...(newQuestions[qIdx].options || [])];
    newOptions.push({ text: 'Nieuwe optie', score: 0, label: 'Matig' });
    newQuestions[qIdx] = { ...newQuestions[qIdx], options: newOptions };
    setQuestions(newQuestions);
  };

  const removeOption = (qIdx: number, oIdx: number) => {
    const newQuestions = [...questions];
    const newOptions = (newQuestions[qIdx].options || []).filter((_, i) => i !== oIdx);
    newQuestions[qIdx] = { ...newQuestions[qIdx], options: newOptions };
    setQuestions(newQuestions);
  };

  const addQuestion = () => {
    const newQuestion: Question = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      categoryId: categories[0]?.id || 'cat1',
      text: 'Nieuwe vraag tekst...',
      type: 'choice',
      options: [
        { text: 'Optie 1 (Perfect)', score: 100, label: 'Perfect' },
        { text: 'Optie 2 (Goed)', score: 75, label: 'Goed' },
        { text: 'Optie 3 (Matig)', score: 50, label: 'Matig' },
        { text: 'Optie 4 (Slecht)', score: 25, label: 'Slecht' },
      ]
    };
    setQuestions([...questions, newQuestion]);
  };

  const removeQuestion = (idx: number) => {
    const newQuestions = questions.filter((_, i) => i !== idx);
    setQuestions(newQuestions);
  };

  const deleteLead = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'leads', id));
      setLeadToDelete(null);
    } catch (error) {
      console.error('Error deleting lead:', error);
      alert('Fout bij het verwijderen van de lead.');
    }
  };

  const handleExport = () => {
    if (filteredLeads.length === 0) return;

    // Header
    const headers = ['Datum', 'Naam', 'E-mail', 'Bedrijf', 'Telefoon', 'Nieuwsbrief', 'Bron', 'Score'];
    // Add question headers
    questions.forEach((q, i) => {
      const cat = categories.find(c => c.id === q.categoryId);
      headers.push(`Vraag ${i + 1}: ${cat?.name || 'Algemeen'}`);
    });

    const rows = filteredLeads.map(lead => {
      const row = [
        lead.createdAt?.toDate().toLocaleDateString('nl-NL') || '',
        lead.name,
        lead.email,
        lead.company,
        lead.phone,
        lead.newsletter ? 'Ja' : 'Nee',
        lead.source || 'organic',
        `${lead.totalScore}%`
      ];
      // Add answers
      questions.forEach((q) => {
        const optionIdx = lead.answers && typeof lead.answers === 'object' ? lead.answers[q.id] : undefined;
        const option = typeof optionIdx === 'number' ? q.options?.[optionIdx] : undefined;
        row.push(`"${option?.text?.replace(/"/g, '""') || ''}"`);
      });
      return row.join(';'); // Using semicolon for European Excel compatibility
    });

    const csvContent = [headers.join(';'), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `SalesWise_Leads_Export_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-accent';
    if (score >= 50) return 'text-amber-500';
    return 'text-primary';
  };

  const getScoreMessage = (score: number) => {
    if (score <= 25) return "Veel groeipotentieel.";
    if (score <= 50) return "Basis is aanwezig, maar nog te reactief.";
    if (score <= 75) return "Sterke commerciële basis.";
    return "Schaalbaar commercieel fundament.";
  };

  return (
    <div className="min-h-screen bg-background-custom text-zinc-900 font-sans selection:bg-primary/10">
      <div className={cn(
        "mx-auto px-6 py-12 md:py-24 transition-all duration-500",
        step === 'admin' ? "max-w-6xl" : "max-w-4xl"
      )}>

        {/* Header */}
        <header className="flex items-center justify-between mb-12">
          <div className="flex items-center gap-4 cursor-pointer" onClick={() => {
            setStep('landing');
            window.history.pushState({}, '', '/');
          }}>
            <img
              src="/logo.png"
              alt="SalesWise Logo"
              className="h-12 w-auto"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                e.currentTarget.parentElement?.querySelector('.fallback-logo')?.classList.remove('hidden');
              }}
            />
            <div className="fallback-logo hidden flex items-center gap-2">
              <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center text-white shadow-lg shadow-primary/20">
                <TrendingUp size={24} />
              </div>
              <span className="font-bold text-xl tracking-tight">SalesWise</span>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {step === 'quiz' && (
              <div className="text-sm font-medium text-zinc-500">
                Vraag {questionHistory.length} van {totalQuestionsInPath}
              </div>
            )}
            {isAdmin && (
              <button
                onClick={() => {
                  const newStep = step === 'admin' ? 'landing' : 'admin';
                  setStep(newStep);
                  window.history.pushState({}, '', newStep === 'admin' ? '/admin' : '/');
                }}
                className="flex items-center gap-2 text-sm font-bold text-zinc-600 hover:text-primary transition-colors"
              >
                {step === 'admin' ? <TrendingUp size={18} /> : <TableIcon size={18} />}
                {step === 'admin' ? 'Scan' : 'Beheer'}
              </button>
            )}
            {user && (
              <button onClick={handleLogout} className="text-zinc-400 hover:text-rose-500 transition-colors">
                <LogOut size={20} />
              </button>
            )}
          </div>
        </header>

        <main>
          <AnimatePresence mode="wait">

            {/* Landing Step */}
            {step === 'landing' && (
              <motion.div
                key="landing"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-8"
              >
                <div className="space-y-4">
                  <h1
                    className="text-5xl md:text-6xl font-bold tracking-tight leading-[1.1] cursor-default select-none"
                    onClick={() => {
                      const newCount = clickCount + 1;
                      setClickCount(newCount);
                      if (newCount === 5) {
                        setShowAdminTrigger(true);
                      }
                    }}
                  >
                    Ontdek het <span className="text-primary">groeipotentieel</span> van jouw sales.
                  </h1>
                  <p className="text-xl text-zinc-500 max-w-xl leading-relaxed">
                    Doe de 2-minuten Sales Check en ontvang meteen een diepgaande analyse van jouw verkoopproces en concrete verbeterpunten.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 py-8">
                  <div className="p-4 bg-white rounded-2xl border border-zinc-100 shadow-sm">
                    <Target className="text-primary mb-3" size={24} />
                    <h3 className="font-bold mb-1">Precisie</h3>
                    <p className="text-sm text-zinc-500">Gevalideerde vragen op basis van best-practices.</p>
                  </div>
                  <div className="p-4 bg-white rounded-2xl border border-zinc-100 shadow-sm">
                    <BarChart3 className="text-primary mb-3" size={24} />
                    <h3 className="font-bold mb-1">Inzicht</h3>
                    <p className="text-sm text-zinc-500">Directe score op 4 cruciale domeinen.</p>
                  </div>
                  <div className="p-4 bg-white rounded-2xl border border-zinc-100 shadow-sm">
                    <Clock className="text-primary mb-3" size={24} />
                    <h3 className="font-bold mb-1">Snelheid</h3>
                    <p className="text-sm text-zinc-500">Slechts 10 vragen, resultaat in minder dan 3 minuten.</p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <button
                    onClick={handleStart}
                    className="group flex items-center gap-2 bg-primary text-white px-8 py-4 rounded-full font-bold text-lg hover:opacity-90 transition-all hover:scale-[1.02] active:scale-[0.98] shadow-xl shadow-primary/20"
                  >
                    Start de gratis Sales Check
                    <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
                  </button>

                  {showAdminTrigger && !isAdmin && (
                    <button
                      onClick={() => {
                        setStep('admin');
                        window.history.pushState({}, '', '/admin');
                      }}
                      className="text-zinc-400 hover:text-zinc-600 text-sm font-medium flex items-center gap-2 animate-pulse"
                    >
                      <Lock size={14} /> Admin Login
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* Quiz Step */}
            {step === 'quiz' && (
              <motion.div
                key="quiz"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-8 max-w-2xl mx-auto"
              >
                <ProgressBar current={questionHistory.length} total={10} />

                <div className="space-y-6">
                  <div className="space-y-2">
                    <span className="text-sm font-bold text-primary uppercase tracking-widest">
                      {categories.find(c => c.id === questions[currentQuestionIdx].categoryId)?.name || 'Algemeen'}
                    </span>
                    <h2 className="text-3xl font-bold leading-tight">
                      {questions[currentQuestionIdx].text}
                    </h2>
                  </div>

                  <div className="grid gap-4">
                    {questions[currentQuestionIdx].type === 'open' ? (
                      <div className="space-y-4">
                        <textarea
                          className="w-full p-6 bg-white border border-zinc-200 rounded-2xl text-lg text-zinc-700 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all min-h-[200px]"
                          placeholder="Typ hier jouw antwoord..."
                          value={openAnswer}
                          onChange={(e) => handleOpenAnswer(e.target.value)}
                        />
                        <button
                          onClick={handleNext}
                          className="w-full flex items-center justify-center gap-2 bg-primary text-white px-8 py-4 rounded-full font-bold text-lg hover:opacity-90 transition-all shadow-xl shadow-primary/20"
                        >
                          Volgende stap
                          <ArrowRight size={20} />
                        </button>
                      </div>
                    ) : (
                      questions[currentQuestionIdx].options?.map((option, idx) => (
                        <button
                          key={idx}
                          onClick={() => handleAnswer(idx, option.nextQuestionId)}
                          className="flex items-center justify-between p-6 bg-white border border-zinc-200 rounded-2xl text-left hover:border-primary hover:bg-primary/5 transition-all group"
                        >
                          <span className="font-medium text-lg text-zinc-700 group-hover:text-zinc-900">
                            {option.text}
                          </span>
                          <ChevronRight size={20} className="text-zinc-300 group-hover:text-primary group-hover:translate-x-1 transition-all" />
                        </button>
                      ))
                    )}
                  </div>
                </div>

                <button
                  onClick={handleBack}
                  className="flex items-center gap-2 text-zinc-400 hover:text-zinc-600 font-medium transition-colors"
                >
                  <ChevronLeft size={20} />
                  Vorige vraag
                </button>
              </motion.div>
            )}

            {/* Lead Form Step */}
            {step === 'lead-form' && (
              <motion.div
                key="lead-form"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.05 }}
                className="space-y-8 max-w-2xl mx-auto"
              >
                <div className="space-y-4 text-center">
                  <div className="w-16 h-16 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto mb-4">
                    <ShieldCheck size={32} />
                  </div>
                  <h2 className="text-4xl font-bold tracking-tight">Bijna klaar!</h2>
                  <p className="text-lg text-zinc-500 max-w-md mx-auto">
                    Vul jouw gegevens in om jouw persoonlijk rapport te bekijken en te downloaden.
                  </p>
                </div>

                <form onSubmit={handleSubmitLead} className="bg-white p-8 rounded-3xl border border-zinc-100 shadow-xl space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-zinc-700 flex items-center gap-2">
                        <User size={16} /> Naam
                      </label>
                      <input
                        required
                        type="text"
                        placeholder="Jouw volledige naam"
                        className="w-full px-4 py-3 rounded-xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                        value={leadData.name}
                        onChange={e => setLeadData({ ...leadData, name: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-zinc-700 flex items-center gap-2">
                        <Mail size={16} /> E-mailadres
                      </label>
                      <input
                        required
                        type="email"
                        placeholder="naam@bedrijf.nl"
                        className="w-full px-4 py-3 rounded-xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                        value={leadData.email}
                        onChange={e => setLeadData({ ...leadData, email: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-zinc-700 flex items-center gap-2">
                        <Building2 size={16} /> Bedrijfsnaam
                      </label>
                      <input
                        required
                        type="text"
                        placeholder="Naam van jouw organisatie"
                        className="w-full px-4 py-3 rounded-xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                        value={leadData.company}
                        onChange={e => setLeadData({ ...leadData, company: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-zinc-700 flex items-center gap-2">
                        <Phone size={16} /> Telefoonnummer
                      </label>
                      <input
                        required
                        type="tel"
                        placeholder="Voor eventuele toelichting"
                        className="w-full px-4 py-3 rounded-xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                        value={leadData.phone}
                        onChange={e => setLeadData({ ...leadData, phone: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="space-y-3 py-2">
                    <label className="flex items-start gap-3 cursor-pointer group">
                      <div className="relative flex items-center mt-1">
                        <input
                          type="checkbox"
                          className="peer sr-only"
                          checked={leadData.newsletter}
                          onChange={e => setLeadData({ ...leadData, newsletter: e.target.checked })}
                        />
                        <div className="w-5 h-5 border-2 border-zinc-200 rounded-md peer-checked:bg-primary peer-checked:border-primary transition-all" />
                        <CheckCircle2 className="absolute w-3 h-3 text-white scale-0 peer-checked:scale-100 left-1 transition-transform" />
                      </div>
                      <span className="text-sm text-zinc-600 leading-tight select-none">
                        Ja, ik schrijf me in voor de nieuwsbrief en ontvang waardevolle sales tips en updates.
                      </span>
                    </label>

                    <label className="flex items-start gap-3 cursor-pointer group">
                      <div className="relative flex items-center mt-1">
                        <input
                          type="checkbox"
                          required
                          className="peer sr-only"
                          checked={leadData.privacyAccepted}
                          onChange={e => setLeadData({ ...leadData, privacyAccepted: e.target.checked })}
                        />
                        <div className="w-5 h-5 border-2 border-zinc-200 rounded-md peer-checked:bg-primary peer-checked:border-primary transition-all" />
                        <CheckCircle2 className="absolute w-3 h-3 text-white scale-0 peer-checked:scale-100 left-1 transition-transform" />
                      </div>
                      <span className="text-sm text-zinc-600 leading-tight select-none">
                        Ja, ik ga akkoord met de <a href="https://www.saleswise.eu/privacy-policy/" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">privacyverklaring</a> en ik geef toestemming om gecontacteerd te worden.
                      </span>
                    </label>
                  </div>

                  <button
                    disabled={isSubmitting || !leadData.privacyAccepted}
                    type="submit"
                    className="w-full bg-primary text-white py-4 rounded-xl font-bold text-lg hover:opacity-90 transition-all shadow-lg shadow-primary/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                        className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full"
                      />
                    ) : (
                      <>Bekijk mijn resultaten <ArrowRight size={20} /></>
                    )}
                  </button>

                </form>
              </motion.div>
            )}

            {/* Results Step */}
            {step === 'results' && (
              <motion.div
                key="results"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-12"
              >
                <div className="text-center space-y-4">
                  <h2 className="text-sm font-bold text-primary uppercase tracking-widest">Jouw Resultaat</h2>
                  <div className="flex flex-col items-center">
                    <span className={cn("text-8xl font-black tracking-tighter", getScoreColor(totalScore))}>
                      {totalScore}%
                    </span>
                    <p className="text-xl font-bold text-zinc-800 mt-2">Sales Maturity Score</p>
                  </div>
                  <p className="text-lg text-zinc-500 max-w-xl mx-auto leading-relaxed">
                    Bedankt {leadData.name.split(' ')[0]}! {getScoreMessage(totalScore)}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
                  <div className="bg-white p-6 rounded-3xl border border-zinc-100 shadow-sm">
                    <h3 className="font-bold mb-6 flex items-center gap-2">
                      <BarChart3 size={20} className="text-accent" />
                      Analyse per domein
                    </h3>
                    <div key={JSON.stringify(chartData)} className="h-[320px] w-full mb-8">
                      <ResponsiveContainer width="100%" height="100%">
                        <RadarChart cx="50%" cy="50%" outerRadius="80%" data={chartData}>
                          <PolarGrid stroke="#e4e4e7" />
                          <PolarAngleAxis
                            dataKey="subject"
                            tick={{ fontSize: 10, fontWeight: 600, fill: '#71717a' }}
                          />
                          <PolarRadiusAxis
                            angle={90}
                            domain={[0, 100]}
                            tick={false}
                            axisLine={false}
                          />
                          <Radar
                            name="Score"
                            dataKey="A"
                            stroke="#E62C48"
                            fill="#E62C48"
                            fillOpacity={0.5}
                            isAnimationActive={true}
                          />
                          <Tooltip
                            contentStyle={{
                              borderRadius: '16px',
                              border: 'none',
                              boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)',
                              fontSize: '12px',
                              fontWeight: '600'
                            }}
                            formatter={(value: number) => [`${Math.round(value)}%`, 'Score']}
                          />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="space-y-6">
                      {chartData.map((data, idx) => (
                        <div key={`result-cat-${data.id}-${idx}`} className="space-y-2">
                          <div className="flex justify-between items-center">
                            <span className="font-bold text-sm text-zinc-800">{data.subject}</span>
                            <span className={cn("text-xs font-bold px-2 py-1 rounded-full",
                              data.A < 50 ? "bg-red-50 text-red-600" : "bg-green-50 text-green-600"
                            )}>
                              {Math.round(data.A)}%
                            </span>
                          </div>
                          <p className="text-xs text-zinc-500 leading-relaxed italic">
                            {getCategoryFeedback(data.id || '', data.A)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-6">
                    <div className="bg-white p-6 rounded-3xl border border-zinc-100 shadow-sm">
                      <h3 className="font-bold mb-4 flex items-center gap-2">
                        {totalScore >= 90 ? (
                          <>
                            <CheckCircle2 size={20} className="text-green-500" />
                            Klaar om te groeien
                          </>
                        ) : (
                          <>
                            <TrendingUp size={20} className="text-accent" />
                            Grootste kans
                          </>
                        )}
                      </h3>
                      <p className="text-sm text-zinc-600 leading-relaxed">
                        {totalScore >= 90 ? (
                          "Proficiat met je proactieve salesaanpak! Je fundament staat als een huis en je bent helemaal klaar om verder te groeien."
                        ) : (
                          <>
                            Op basis van jouw antwoorden zien we de grootste kans voor verbetering in de categorie
                            <span className="font-bold text-zinc-900"> {chartData.slice().sort((a, b) => a.A - b.A)[0]?.subject || 'Optimalisatie'}</span>.
                            Door hierop te focussen kan je direct jouw conversiepercentage verhogen.
                          </>
                        )}
                      </p>

                      <button
                        onClick={handleDownloadPDF}
                        disabled={isGeneratingPDF}
                        className="w-full mt-6 flex items-center justify-center gap-2 bg-zinc-900 text-white py-3 rounded-xl font-bold text-sm hover:bg-zinc-800 transition-colors disabled:opacity-70"
                      >
                        {isGeneratingPDF ? (
                          <motion.div
                            animate={{ rotate: 360 }}
                            transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                            className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full"
                          />
                        ) : (
                          <Download size={18} />
                        )}
                        Download persoonlijke analyse (PDF)
                      </button>
                    </div>

                    {!isAdTraffic && (
                      <div className="bg-primary text-white p-6 rounded-3xl shadow-xl shadow-primary/20">
                        <h3 className="font-bold mb-2">Wil je deze score verhogen?</h3>
                        <p className="text-sm text-white/90 mb-4">
                          Onze experts bekijken jouw resultaten. We nemen spoedig contact met jou op voor een gratis adviesgesprek. Sneller geholpen worden? Plan hieronder meteen een afspraak.
                        </p>
                        <button
                          onClick={() => setShowAppointmentModal(true)}
                          className="w-full bg-white text-primary py-3 rounded-xl font-bold text-sm hover:bg-zinc-50 transition-colors"
                        >
                          Direct een afspraak plannen
                        </button>
                      </div>
                    )}

                    {/* Brochures moved here */}
                    <div className="bg-zinc-900 text-white p-6 rounded-3xl shadow-xl flex flex-col justify-between gap-6">
                      <div className="space-y-2">
                        <h3 className="font-bold text-lg flex items-center gap-2">
                          <Download size={20} className="text-accent" />
                          Proactieve sales
                        </h3>
                        <p className="text-white/60 text-xs">
                          Download onze gids over de transitie van reactieve naar proactieve sales.
                        </p>
                      </div>
                      <button
                        onClick={() => window.open('https://www.saleswise.eu/download-effectieve-sales/', '_blank')}
                        className="group flex items-center justify-center gap-2 bg-white text-zinc-900 px-4 py-2.5 rounded-xl font-bold text-sm hover:bg-zinc-100 transition-all"
                      >
                        Download brochure
                        <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                      </button>
                    </div>

                    <div className="bg-zinc-900 text-white p-6 rounded-3xl shadow-xl flex flex-col justify-between gap-6">
                      <div className="space-y-2">
                        <h3 className="font-bold text-lg flex items-center gap-2">
                          <Download size={20} className="text-accent" />
                          Krachtige relaties
                        </h3>
                        <p className="text-white/60 text-xs">
                          Ontdek hoe je duurzame klantrelaties opbouwt.
                        </p>
                      </div>
                      <button
                        onClick={() => window.open('https://www.saleswise.eu/download-krachtige-relaties/', '_blank')}
                        className="group flex items-center justify-center gap-2 bg-white text-zinc-900 px-4 py-2.5 rounded-xl font-bold text-sm hover:bg-zinc-100 transition-all"
                      >
                        Download brochure
                        <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-12 border-t border-zinc-200 flex flex-col items-center gap-6">
                  <button
                    onClick={() => {
                      setStep('landing');
                      setAnswers({});
                      setCurrentQuestionIdx(0);
                      setQuestionHistory([0]);
                      window.history.pushState({}, '', '/');
                    }}
                    className="text-zinc-500 hover:text-zinc-800 text-sm font-medium underline underline-offset-4"
                  >
                    Check opnieuw doen
                  </button>
                </div>

                {/* Hidden Report for PDF Generation */}
                <div className="fixed left-[-9999px] top-[-9999px] pointer-events-none" style={{ zIndex: -1 }}>
                  <div
                    ref={reportRef}
                    className="w-[794px]"
                    style={{
                      fontFamily: 'sans-serif',
                      color: '#18181b',
                      backgroundColor: '#F8F5F1',
                      minHeight: '1123px',
                      position: 'relative',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '48px',
                      padding: '64px 0'
                    }}
                  >
                    {/* Inner container to handle horizontal padding for content while keeping header/footer lines full-width if desired, 
                        but user said links/rechts padding should go away, so we apply it to the content if needed or just leave it.
                        I will add a small horizontal padding to the content to prevent it from touching the absolute edge. */}
                    <div style={{ padding: '0', display: 'flex', flexDirection: 'column', gap: '48px' }}>
                      {/* PDF Header with Logo */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '32px', borderBottom: '1px solid #e4e4e7' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <img
                            src="/logo.png"
                            alt="SalesWise Logo"
                            style={{ height: '40px', width: 'auto' }}
                            referrerPolicy="no-referrer"
                          />
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#a1a1aa', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                            Datum uitgevoerd:
                          </div>
                          <div style={{ fontSize: '14px', color: '#71717a' }}>{new Date().toLocaleDateString('nl-NL')}</div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxWidth: '500px' }}>
                          <h1 style={{ fontSize: '36px', fontWeight: '900', color: '#E62C48', lineHeight: '1.1', margin: 0 }}>
                            SalesWise SalesCheck
                          </h1>
                          <p style={{ fontSize: '18px', fontWeight: '500', color: '#71717a', margin: 0 }}>
                            Gepersonaliseerd rapport voor <span style={{ color: '#18181b' }}>{leadData.company}</span>
                          </p>
                        </div>
                        <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minWidth: '140px' }}>
                          <div style={{ fontSize: '12px', fontWeight: '800', color: '#a1a1aa', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Totaal Score</div>
                          <div style={{ fontSize: '64px', fontWeight: '900', color: '#E62C48', lineHeight: '1' }}>{totalScore}%</div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '48px' }}>
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '32px' }}>
                          <h2 style={{ fontSize: '20px', fontWeight: 'bold', borderLeft: '4px solid #8DBC65', paddingLeft: '12px', margin: 0, display: 'flex', alignItems: 'center' }}>
                            Resultaten per domein
                          </h2>

                          {/* Radar Chart in PDF */}
                          <div style={{ height: '280px', width: '100%', backgroundColor: '#ffffff', borderRadius: '24px', padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #e4e4e7', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)' }}>
                            <RadarChart cx="50%" cy="50%" outerRadius="80%" width={300} height={250} data={chartData}>
                              <PolarGrid stroke="#e4e4e7" />
                              <PolarAngleAxis
                                dataKey="subject"
                                tick={{ fontSize: 8, fontWeight: 700, fill: '#71717a' }}
                              />
                              <PolarRadiusAxis
                                angle={90}
                                domain={[0, 100]}
                                tick={false}
                                axisLine={false}
                              />
                              <Radar
                                name="Score"
                                dataKey="A"
                                stroke="#E62C48"
                                fill="#E62C48"
                                fillOpacity={0.5}
                                isAnimationActive={false}
                              />
                            </RadarChart>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                            {chartData.map((data, idx) => (
                              <div key={`${data.id}-${idx}`} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 'bold' }}>
                                  <span style={{ color: '#3f3f46' }}>{data.subject}</span>
                                  <span style={{ color: data.A < 50 ? "#dc2626" : "#16a34a" }}>{Math.round(data.A)}%</span>
                                </div>
                                <div style={{ width: '100%', height: '8px', borderRadius: '9999px', overflow: 'hidden', backgroundColor: '#e4e4e7' }}>
                                  <div
                                    style={{
                                      height: '100%',
                                      width: `${data.A}%`,
                                      backgroundColor: data.A < 50 ? "#ef4444" : "#22c55e"
                                    }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '32px' }}>
                          <div style={{ padding: '24px', borderRadius: '24px', border: '1px solid #e4e4e7', backgroundColor: '#ffffff', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)' }}>
                            <h3 style={{ fontSize: '16px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 12px 0' }}>
                              {totalScore >= 90 ? (
                                <>
                                  <CheckCircle2 size={18} style={{ color: '#22c55e' }} />
                                  Klaar om te groeien
                                </>
                              ) : (
                                <>
                                  <TrendingUp size={18} style={{ color: '#8DBC65' }} />
                                  Grootste kans
                                </>
                              )}
                            </h3>
                            <p style={{ fontSize: '14px', lineHeight: '1.6', color: '#71717a', margin: 0 }}>
                              {totalScore >= 90 ? (
                                "Proficiat met je proactieve salesaanpak! Je fundament staat als een huis en je bent helemaal klaar om verder te groeien."
                              ) : (
                                <>
                                  Op basis van jouw antwoorden zien we de grootste kans voor verbetering in de categorie
                                  <span style={{ fontWeight: 'bold', color: '#18181b' }}> {chartData.slice().sort((a, b) => a.A - b.A)[0]?.subject || 'Optimalisatie'}</span>.
                                  Door hierop te focussen kan je direct jouw commerciële slagkracht vergroten.
                                </>
                              )}
                            </p>
                          </div>

                          <div style={{ padding: '24px', borderRadius: '24px', border: '1px solid #e4e4e7', backgroundColor: '#ffffff', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)' }}>
                            <h3 style={{ fontSize: '18px', fontWeight: 'bold', margin: '0 0 24px 0' }}>Volgende Stappen</h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '14px', color: '#71717a' }}>
                                <div style={{ flexShrink: 0, width: '16px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                  <CheckCircle2 size={16} style={{ color: '#E62C48' }} />
                                </div>
                                <a
                                  href="https://www.saleswise.eu/contact/"
                                  style={{
                                    color: '#E62C48',
                                    fontWeight: 'bold',
                                    textDecoration: 'underline',
                                    fontSize: '14px'
                                  }}
                                >
                                  Plan een gratis adviesgesprek
                                </a>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '14px', color: '#71717a' }}>
                                <div style={{ flexShrink: 0, width: '16px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                  <CheckCircle2 size={16} style={{ color: '#E62C48' }} />
                                </div>
                                Bekijk de gedetailleerde feedback per domein.
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '14px', color: '#71717a' }}>
                                <div style={{ flexShrink: 0, width: '16px', height: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                  <CheckCircle2 size={16} style={{ color: '#E62C48' }} />
                                </div>
                                Optimaliseer jouw salesproces op basis van deze check.
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div style={{ padding: '0' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', paddingTop: '48px', borderTop: '1px solid #e4e4e7' }}>
                          <h2 style={{ fontSize: '20px', fontWeight: 'bold', borderLeft: '4px solid #E62C48', paddingLeft: '12px', margin: 0 }}>
                            Gedetailleerde Feedback
                          </h2>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px' }}>
                            {chartData.map((data, idx) => (
                              <div key={`${data.id}-${idx}`} style={{ padding: '20px', borderRadius: '24px', border: '1px solid #e4e4e7', backgroundColor: '#ffffff', boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)', width: 'calc(50% - 12px)' }}>
                                <div style={{ fontWeight: 'bold', fontSize: '14px', marginBottom: '8px', color: '#18181b' }}>{data.subject}</div>
                                <p style={{ fontSize: '12px', lineHeight: '1.6', fontStyle: 'italic', color: '#71717a', margin: 0 }}>
                                  {getCategoryFeedback(data.id || '', data.A)}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div style={{ paddingTop: '64px', textAlign: 'center', fontSize: '10px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.1em', color: '#a1a1aa' }}>
                        SalesWise SalesCheck • <a href="https://www.saleswise.eu" style={{ color: '#E62C48', textDecoration: 'underline' }}>www.saleswise.eu</a>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Admin Step */}
            {step === 'admin' && (
              <motion.div
                key="admin"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-8"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-3xl font-bold">Admin Dashboard</h2>
                    <div className="flex items-center gap-4 mt-2">
                      <button
                        onClick={() => setAdminTab('leads')}
                        className={cn(
                          "text-sm font-bold pb-1 border-b-2 transition-all",
                          adminTab === 'leads' ? "border-primary text-primary" : "border-transparent text-zinc-400 hover:text-zinc-600"
                        )}
                      >
                        Ingekomen Leads
                      </button>
                      <button
                        onClick={() => setAdminTab('questions')}
                        className={cn(
                          "text-sm font-bold pb-1 border-b-2 transition-all",
                          adminTab === 'questions' ? "border-primary text-primary" : "border-transparent text-zinc-400 hover:text-zinc-600"
                        )}
                      >
                        Beheer Vragen
                      </button>
                      <button
                        onClick={() => setAdminTab('categories')}
                        className={cn(
                          "text-sm font-bold pb-1 border-b-2 transition-all",
                          adminTab === 'categories' ? "border-primary text-primary" : "border-transparent text-zinc-400 hover:text-zinc-600"
                        )}
                      >
                        Beheer Categorieën
                      </button>
                    </div>
                  </div>

                  {adminTab === 'leads' && (
                    <div className="flex items-center gap-3">
                      <div className="px-4 py-2 bg-primary/10 text-primary rounded-full text-sm font-bold">
                        {filterText || startDate || endDate ? `${filteredLeads.length} van ${leads.length}` : leads.length} Leads
                      </div>
                      <button
                        onClick={handleExport}
                        disabled={filteredLeads.length === 0}
                        className="flex items-center gap-2 bg-white border border-zinc-200 px-4 py-2 rounded-xl text-sm font-bold hover:bg-zinc-50 transition-colors disabled:opacity-50"
                      >
                        <Download size={16} />
                        Exporteren ({filteredLeads.length})
                      </button>
                    </div>
                  )}

                  {adminTab === 'questions' && (
                    <div className="flex items-center gap-3">
                      {permissionError && (
                        <div className="text-[10px] font-bold text-red-500 bg-red-50 px-3 py-1 rounded-lg border border-red-100">
                          Firestore Rules Mismatch
                        </div>
                      )}
                      <button
                        onClick={handleSaveQuestions}
                        disabled={isSavingQuestions}
                        className="flex items-center gap-2 bg-primary text-white px-6 py-2 rounded-xl text-sm font-bold hover:opacity-90 transition-all shadow-lg shadow-primary/20 disabled:opacity-50"
                      >
                        {isSavingQuestions ? (
                          <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full" />
                        ) : <Save size={16} />}
                        Wijzigingen Opslaan
                      </button>
                    </div>
                  )}

                  {adminTab === 'categories' && (
                    <div className="flex items-center gap-3">
                      <button
                        onClick={handleSaveCategories}
                        disabled={isSavingCategories}
                        className="flex items-center gap-2 bg-primary text-white px-6 py-2 rounded-xl text-sm font-bold hover:opacity-90 transition-all shadow-lg shadow-primary/20 disabled:opacity-50"
                      >
                        {isSavingCategories ? (
                          <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full" />
                        ) : <Save size={16} />}
                        Categorieën Opslaan
                      </button>
                    </div>
                  )}
                </div>

                {!isAdmin ? (
                  <div className="bg-white p-8 md:p-12 rounded-3xl border border-zinc-100 shadow-sm max-w-md mx-auto space-y-6">
                    <div className="text-center space-y-2">
                      <Lock className="mx-auto text-primary" size={48} />
                      <h3 className="text-2xl font-bold">Admin Login</h3>
                      <p className="text-zinc-500 text-sm">Voer uw gegevens in om toegang te krijgen tot het dashboard.</p>
                    </div>

                    <form onSubmit={handleAdminLogin} className="space-y-4">
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-zinc-400 uppercase">E-mailadres</label>
                        <input
                          type="email"
                          required
                          className="w-full px-4 py-3 bg-zinc-50 border border-zinc-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                          placeholder="admin@voorbeeld.be"
                          value={adminEmail}
                          onChange={(e) => setAdminEmail(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-zinc-400 uppercase">Wachtwoord</label>
                        <input
                          type="password"
                          required
                          className="w-full px-4 py-3 bg-zinc-50 border border-zinc-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                          placeholder="••••••••"
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isLoggingIn}
                        className="w-full bg-zinc-900 text-white py-4 rounded-xl font-bold hover:bg-zinc-800 transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        {isLoggingIn ? (
                          <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }} className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full" />
                        ) : 'Inloggen'}
                      </button>
                    </form>
                    <div className="pt-4 border-t border-zinc-50 text-center">
                      <p className="text-[10px] text-zinc-400 leading-relaxed">
                        Heeft u nog geen account? Maak deze dan eerst aan in de Firebase Console met het e-mailadres <span className="font-bold">pannenkoekenheld@outlook.com</span>.
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    {adminTab === 'leads' ? (
                      <div className="space-y-4">
                        {permissionError && (
                          <div className="bg-amber-50 border border-amber-200 p-6 rounded-3xl space-y-4">
                            <div className="flex items-start gap-3">
                              <AlertCircle className="text-amber-500 shrink-0" size={24} />
                              <div className="space-y-1">
                                <p className="text-lg font-bold text-amber-900">Firestore Permissie Fout</p>
                                <p className="text-sm text-amber-700 leading-relaxed">
                                  De applicatie heeft geen rechten om gegevens te lezen of te schrijven. Dit moet worden opgelost in de <b>Firebase Console</b>.
                                </p>
                              </div>
                            </div>

                            <div className="bg-white/50 p-4 rounded-2xl space-y-3 border border-amber-100">
                              <p className="text-xs font-bold text-amber-800 uppercase">Stappenplan Oplossing:</p>
                              <ol className="text-xs text-amber-700 space-y-2 list-decimal ml-4">
                                <li>Ga naar de <b>Firebase Console</b> &gt; <b>Firestore Database</b> &gt; <b>Rules</b>.</li>
                                <li>Kopieer en plak de onderstaande regels:</li>
                              </ol>
                              <pre className="bg-zinc-900 text-zinc-300 p-4 rounded-xl text-[10px] overflow-x-auto font-mono">
                                {`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /settings/questions {
      allow read: if true;
      allow write: if request.auth != null && 
        request.auth.token.email == '${user?.email}';
    }
    match /leads/{leadId} {
      allow create: if true;
      allow read, update, delete: if request.auth != null && 
        request.auth.token.email == '${user?.email}';
    }
  }
}`}
                              </pre>
                              <div className="flex items-center justify-between gap-4 pt-2">
                                <div className="text-[10px] text-amber-600">
                                  <b>Huidige User:</b> {user?.email} <br />
                                  <b>UID:</b> {user?.uid}
                                </div>
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => setPermissionError(false)}
                                    className="px-4 py-2 rounded-xl text-xs font-bold text-amber-700 hover:bg-amber-100 transition-all"
                                  >
                                    Negeren
                                  </button>
                                  <button
                                    onClick={handleRetryPermissions}
                                    disabled={isRetrying}
                                    className="bg-amber-500 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-amber-600 transition-all disabled:opacity-50 flex items-center gap-2"
                                  >
                                    {isRetrying ? "Controleren..." : "Opnieuw proberen"}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                        {/* Filter Bar */}
                        <div className="flex flex-col md:flex-row gap-4">
                          <div className="relative flex-1">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
                            <input
                              type="text"
                              placeholder="Zoek op naam, bedrijf of e-mail..."
                              className="w-full pl-12 pr-4 py-3 bg-white border border-zinc-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                              value={filterText}
                              onChange={(e) => setFilterText(e.target.value)}
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="date"
                              className="px-4 py-3 bg-white border border-zinc-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                              value={startDate}
                              onChange={(e) => setStartDate(e.target.value)}
                            />
                            <span className="text-zinc-400 text-sm font-bold">t/m</span>
                            <input
                              type="date"
                              className="px-4 py-3 bg-white border border-zinc-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                              value={endDate}
                              onChange={(e) => setEndDate(e.target.value)}
                            />
                            {(filterText || startDate || endDate) && (
                              <button
                                onClick={() => {
                                  setFilterText('');
                                  setStartDate('');
                                  setEndDate('');
                                }}
                                className="text-xs font-bold text-zinc-400 hover:text-primary transition-colors px-2"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="bg-white rounded-3xl border border-zinc-100 shadow-sm overflow-hidden">
                          <div className="overflow-x-auto">
                            <table className="w-full text-left">
                              <thead className="bg-zinc-50 border-b border-zinc-100">
                                <tr>
                                  <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Datum</th>
                                  <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Naam</th>
                                  <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Bedrijf</th>
                                  <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Bron</th>
                                  <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Score</th>
                                  <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Contact</th>
                                  <th className="px-6 py-4 text-xs font-bold text-zinc-400 uppercase tracking-wider">Actie</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-50">
                                {filteredLeads.map(lead => (
                                  <tr key={lead.id} className="hover:bg-zinc-50/50 transition-colors">
                                    <td className="px-6 py-4 text-sm text-zinc-500">
                                      {lead.createdAt?.toDate().toLocaleDateString('nl-NL')}
                                    </td>
                                    <td className="px-6 py-4 font-bold text-zinc-800">{lead.name}</td>
                                    <td className="px-6 py-4 text-sm text-zinc-600">{lead.company}</td>
                                    <td className="px-6 py-4">
                                      {lead.source === 'ads' ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-50 text-amber-600 text-[10px] font-bold uppercase border border-amber-100">
                                          <TrendingUp size={10} /> Ads
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-green-50 text-green-600 text-[10px] font-bold uppercase border border-green-100">
                                          <CheckCircle2 size={10} /> Organisch
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-6 py-4">
                                      <span className={cn("font-bold", getScoreColor(lead.totalScore))}>
                                        {lead.totalScore}%
                                      </span>
                                    </td>
                                    <td className="px-6 py-4 space-y-1">
                                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                                        <Mail size={12} /> {lead.email}
                                      </div>
                                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                                        <Phone size={12} /> {lead.phone}
                                      </div>
                                    </td>
                                    <td className="px-6 py-4">
                                      <div className="flex items-center gap-3">
                                        <button
                                          onClick={() => setSelectedLead(lead)}
                                          className="text-primary hover:underline text-sm font-bold"
                                        >
                                          Details
                                        </button>
                                        <button
                                          onClick={() => setLeadToDelete(lead.id)}
                                          className="text-zinc-400 hover:text-red-600 transition-colors"
                                          title="Lead verwijderen"
                                        >
                                          <Trash2 size={16} />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                                {filteredLeads.length === 0 && (
                                  <tr>
                                    <td colSpan={6} className="px-6 py-12 text-center text-zinc-400 italic">
                                      {filterText ? 'Geen resultaten gevonden voor uw zoekopdracht...' : 'Nog geen leads ontvangen...'}
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    ) : adminTab === 'questions' ? (
                      <div className="space-y-8">
                        {questions.map((q, qIdx) => (
                          <div key={`${q.id}-${qIdx}`} className="bg-white p-6 rounded-3xl border border-zinc-100 shadow-sm space-y-6">
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex-1 space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                  <div className="space-y-1">
                                    <label className="text-xs font-bold text-zinc-400 uppercase">Type</label>
                                    <select
                                      className="w-full px-3 py-2 bg-zinc-50 border border-zinc-100 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none"
                                      value={q.type || 'choice'}
                                      onChange={(e) => updateQuestion(qIdx, 'type', e.target.value)}
                                    >
                                      <option value="choice">Meerkeuze</option>
                                      <option value="open">Open Vraag</option>
                                    </select>
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-xs font-bold text-zinc-400 uppercase">Categorie</label>
                                    <select
                                      className="w-full px-3 py-2 bg-zinc-50 border border-zinc-100 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/20 appearance-none"
                                      value={q.categoryId}
                                      onChange={(e) => updateQuestion(qIdx, 'categoryId', e.target.value)}
                                    >
                                      {categories.map((cat, cIdx) => (
                                        <option key={`${cat.id}-${cIdx}`} value={cat.id}>{cat.name}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-xs font-bold text-zinc-400 uppercase">Vraag Tekst</label>
                                    <input
                                      type="text"
                                      className="w-full px-3 py-2 bg-zinc-50 border border-zinc-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                                      value={q.text}
                                      onChange={(e) => updateQuestion(qIdx, 'text', e.target.value)}
                                    />
                                  </div>
                                </div>

                                {q.type !== 'filter' && (
                                  <div className="space-y-2">
                                    <label className="text-xs font-bold text-zinc-400 uppercase">Flows</label>
                                    <div className="flex flex-wrap gap-2">
                                      {AVAILABLE_FLOWS.map(flow => (
                                        <button
                                          key={flow.id}
                                          type="button"
                                          onClick={() => {
                                            const currentFlows = q.flows || [];
                                            const newFlows = currentFlows.includes(flow.id)
                                              ? currentFlows.filter(f => f !== flow.id)
                                              : [...currentFlows, flow.id];
                                            updateQuestion(qIdx, 'flows', newFlows);
                                          }}
                                          className={cn(
                                            "px-3 py-1.5 rounded-full text-[10px] font-bold transition-all border",
                                            (q.flows || []).includes(flow.id)
                                              ? "bg-primary text-white border-primary"
                                              : "bg-zinc-50 text-zinc-500 border-zinc-200 hover:border-zinc-300"
                                          )}
                                        >
                                          {flow.name}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => removeQuestion(qIdx)}
                                className="p-2 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                                title="Vraag verwijderen"
                              >
                                <Trash2 size={20} />
                              </button>
                            </div>

                            {q.type !== 'open' && (
                              <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                  <label className="text-xs font-bold text-zinc-400 uppercase">Opties & Scores</label>
                                  <button
                                    type="button"
                                    onClick={() => addOption(qIdx)}
                                    className="text-[10px] font-bold text-primary hover:underline flex items-center gap-1"
                                  >
                                    + Optie Toevoegen
                                  </button>
                                </div>
                                <div className="grid gap-3">
                                  {q.options?.map((option, oIdx) => (
                                    <div key={oIdx} className="flex items-center gap-3 bg-zinc-50 p-3 rounded-2xl border border-zinc-100">
                                      <div className="flex-1">
                                        <input
                                          type="text"
                                          className="w-full bg-transparent border-none focus:ring-0 text-sm"
                                          value={option.text}
                                          onChange={(e) => updateOption(qIdx, oIdx, 'text', e.target.value)}
                                        />
                                      </div>
                                      <div className="w-24">
                                        <div className="flex items-center gap-2">
                                          <input
                                            type="number"
                                            className="w-full bg-white border border-zinc-200 rounded-lg px-2 py-1 text-xs font-bold text-center"
                                            value={option.score}
                                            onChange={(e) => updateOption(qIdx, oIdx, 'score', parseInt(e.target.value) || 0)}
                                          />
                                          <span className="text-[10px] font-bold text-zinc-400">%</span>
                                        </div>
                                      </div>
                                      {q.type === 'filter' ? (
                                        <div className="w-32">
                                          <select
                                            className="w-full bg-white border border-zinc-200 rounded-lg px-2 py-1 text-[10px] font-bold"
                                            value={option.flowId || ''}
                                            onChange={(e) => updateOption(qIdx, oIdx, 'flowId', e.target.value)}
                                          >
                                            <option value="">Geen Flow</option>
                                            {AVAILABLE_FLOWS.map(flow => (
                                              <option key={flow.id} value={flow.id}>{flow.name}</option>
                                            ))}
                                          </select>
                                        </div>
                                      ) : (
                                        <div className="w-24">
                                          <select
                                            className="w-full bg-white border border-zinc-200 rounded-lg px-2 py-1 text-[10px] font-bold"
                                            value={option.label}
                                            onChange={(e) => updateOption(qIdx, oIdx, 'label', e.target.value)}
                                          >
                                            <option value="Perfect">Perfect</option>
                                            <option value="Goed">Goed</option>
                                            <option value="Matig">Matig</option>
                                            <option value="Slecht">Slecht</option>
                                          </select>
                                        </div>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => removeOption(qIdx, oIdx)}
                                        className="p-1 text-zinc-300 hover:text-red-600 transition-colors"
                                      >
                                        <X size={14} />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}

                        <button
                          onClick={addQuestion}
                          className="w-full py-8 border-2 border-dashed border-zinc-200 rounded-3xl text-zinc-400 font-bold hover:border-primary hover:text-primary hover:bg-primary/5 transition-all flex flex-col items-center justify-center gap-2"
                        >
                          <Plus size={24} />
                          Vraag Toevoegen
                        </button>
                      </div>
                    ) : adminTab === 'categories' ? (
                      <div className="space-y-4">
                        {categories.map((cat, idx) => (
                          <div key={`${cat.id}-${idx}`} className="bg-white p-4 rounded-2xl border border-zinc-100 shadow-sm flex items-center gap-4">
                            <div className="flex-1">
                              <input
                                type="text"
                                className="w-full px-3 py-2 bg-zinc-50 border border-zinc-100 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/20"
                                value={cat.name}
                                onChange={(e) => updateCategory(idx, 'name', e.target.value)}
                                placeholder="Naam categorie..."
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => removeCategory(idx)}
                              className="p-2 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"
                              title="Categorie verwijderen"
                            >
                              <Trash2 size={20} />
                            </button>
                          </div>
                        ))}
                        <button
                          onClick={addCategory}
                          className="w-full py-6 border-2 border-dashed border-zinc-200 rounded-2xl text-zinc-400 font-bold hover:border-primary hover:text-primary hover:bg-primary/5 transition-all flex items-center justify-center gap-2"
                        >
                          <Plus size={20} />
                          Categorie Toevoegen
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </motion.div>
            )}

            {/* Lead Detail Modal */}
            <AnimatePresence>
              {selectedLead && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-900/60 backdrop-blur-sm">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                  >
                    <div className="p-6 border-b border-zinc-100 flex items-center justify-between bg-zinc-50">
                      <div className="flex items-center gap-3">
                        <div>
                          <h3 className="text-xl font-bold text-zinc-900">{selectedLead.name}</h3>
                          <p className="text-sm text-zinc-500">{selectedLead.company}</p>
                        </div>
                        {selectedLead.source === 'ads' ? (
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded bg-amber-50 text-amber-600 text-[10px] font-bold uppercase border border-amber-100">
                            <TrendingUp size={10} /> Ads
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded bg-green-50 text-green-600 text-[10px] font-bold uppercase border border-green-100">
                            <CheckCircle2 size={10} /> Organisch
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-6 overflow-y-auto space-y-6">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="p-4 bg-zinc-50 rounded-2xl">
                          <span className="text-xs font-bold text-zinc-400 uppercase">E-mail</span>
                          <p className="font-medium">{selectedLead.email}</p>
                        </div>
                        <div className="p-4 bg-zinc-50 rounded-2xl">
                          <span className="text-xs font-bold text-zinc-400 uppercase">Telefoon</span>
                          <p className="font-medium">{selectedLead.phone}</p>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <h4 className="font-bold text-lg flex items-center gap-2">
                          <CheckCircle2 size={20} className="text-accent" />
                          Antwoorden
                        </h4>
                        <div className="space-y-4">
                          {(() => {
                            // Determine the flow for this lead (either saved or inferred from answers)
                            const leadFlowId = selectedLead.flowId || (selectedLead.answers?.[1] !== undefined ? questions.find(q => q.id === 1)?.options?.[selectedLead.answers[1]]?.flowId : null);

                            const uniqueFilteredQuestions = Array.from(new Map(
                              questions
                                .filter(q => q.type === 'filter' || !leadFlowId || q.flows?.includes(leadFlowId))
                                .map(item => [item.id, item])
                            ).values()) as Question[];

                            return uniqueFilteredQuestions.map((q, idx) => {
                              if (q.type === 'open') {
                                return (
                                  <div key={`lead-q-open-${q.id}-${idx}`} className="p-4 border border-zinc-100 rounded-2xl space-y-2">
                                    <div className="flex items-start justify-between gap-4">
                                      <span className="text-sm font-bold text-zinc-400">Vraag {idx + 1} (Open)</span>
                                    </div>
                                    <p className="font-bold text-zinc-800">{q.text}</p>
                                    <p className="text-sm text-zinc-600 bg-zinc-50 p-3 rounded-xl italic whitespace-pre-wrap">
                                      "{selectedLead.openAnswer || 'Geen antwoord ingevuld'}"
                                    </p>
                                  </div>
                                );
                              }

                              const optionIdx = selectedLead.answers ? selectedLead.answers[q.id] : undefined;
                              if (optionIdx === undefined) return null;

                              const option = q.options?.[optionIdx];
                              const score = option?.score || 0;

                              return (
                                <div key={`lead-q-${q.id}-${idx}`} className="p-4 border border-zinc-100 rounded-2xl space-y-2">
                                  <div className="flex items-start justify-between gap-4">
                                    <span className="text-sm font-bold text-zinc-400">Vraag {idx + 1}</span>
                                    <span className={cn("text-sm font-bold px-2 py-0.5 rounded-full bg-zinc-100", getScoreColor(score))}>
                                      {score}%
                                    </span>
                                  </div>
                                  <p className="font-bold text-zinc-800">{q.text}</p>
                                  <p className="text-sm text-zinc-600 bg-zinc-50 p-3 rounded-xl italic">
                                    "{option?.text || 'Geen antwoord gevonden'}"
                                  </p>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    </div>

                    <div className="p-6 border-t border-zinc-100 bg-zinc-50 flex justify-end">
                      <button
                        onClick={() => setSelectedLead(null)}
                        className="px-6 py-2 bg-zinc-900 text-white rounded-full font-bold hover:bg-zinc-800 transition-colors"
                      >
                        Sluiten
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>

            {/* Delete Confirmation Modal */}
            <AnimatePresence>
              {leadToDelete && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-zinc-900/60 backdrop-blur-sm">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="bg-white w-full max-w-md rounded-3xl shadow-2xl p-8 text-center space-y-6"
                  >
                    <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto">
                      <AlertCircle size={32} />
                    </div>
                    <div className="space-y-2">
                      <h3 className="text-xl font-bold text-zinc-900">Lead Verwijderen?</h3>
                      <p className="text-zinc-500">
                        Weet je zeker dat je deze lead wilt verwijderen? Deze actie kan niet ongedaan worden gemaakt.
                      </p>
                    </div>
                    <div className="flex gap-3">
                      <button
                        onClick={() => setLeadToDelete(null)}
                        className="flex-1 px-6 py-3 bg-zinc-100 text-zinc-600 rounded-xl font-bold hover:bg-zinc-200 transition-all"
                      >
                        Annuleren
                      </button>
                      <button
                        onClick={() => deleteLead(leadToDelete)}
                        className="flex-1 px-6 py-3 bg-red-600 text-white rounded-xl font-bold hover:bg-red-700 transition-all shadow-lg shadow-red-200"
                      >
                        Verwijderen
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>

            {/* Appointment Modal */}
            <AnimatePresence>
              {showAppointmentModal && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-zinc-900/60 backdrop-blur-sm">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9, y: 20 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.9, y: 20 }}
                    className="bg-white w-full max-w-md rounded-3xl shadow-2xl p-8 space-y-6 relative overflow-hidden"
                  >
                    {appointmentSuccess ? (
                      <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="text-center py-8 space-y-4"
                      >
                        <div className="w-16 h-16 bg-green-50 text-green-600 rounded-full flex items-center justify-center mx-auto">
                          <CheckCircle2 size={32} />
                        </div>
                        <div className="space-y-2">
                          <h3 className="text-xl font-bold text-zinc-900">Aanvraag Verstuurd!</h3>
                          <p className="text-zinc-500">
                            Bedankt! We hebben uw voorkeur ontvangen en nemen zo snel mogelijk contact met u op.
                          </p>
                        </div>
                      </motion.div>
                    ) : (
                      <>
                        <button
                          onClick={() => setShowAppointmentModal(false)}
                          className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-zinc-600 transition-colors"
                        >
                          <X size={20} />
                        </button>
                        <div className="space-y-2">
                          <h3 className="text-2xl font-bold text-zinc-900">Plan een afspraak</h3>
                          <p className="text-zinc-500 text-sm">
                            Geef aan welk moment u het beste uitkomt voor een kort adviesgesprek.
                          </p>
                        </div>
                        <div className="space-y-4">
                          <div className="space-y-2">
                            <label className="text-xs font-bold text-zinc-400 uppercase">Voorkeursmoment</label>
                            <textarea
                              autoFocus
                              placeholder="Bijv: Maandag om 10:00 uur of woensdagmiddag..."
                              className="w-full px-4 py-3 rounded-xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all min-h-[100px] text-sm"
                              value={appointmentTime}
                              onChange={(e) => setAppointmentTime(e.target.value)}
                            />
                          </div>
                          <button
                            onClick={handleConfirmAppointment}
                            disabled={isSubmittingAppointment || !appointmentTime.trim()}
                            className="w-full bg-primary text-white py-4 rounded-xl font-bold text-lg hover:opacity-90 transition-all shadow-lg shadow-primary/20 flex items-center justify-center gap-2 disabled:opacity-50"
                          >
                            {isSubmittingAppointment ? (
                              <motion.div
                                animate={{ rotate: 360 }}
                                transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                                className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full"
                              />
                            ) : (
                              <>Bevestigen <ArrowRight size={20} /></>
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </AnimatePresence>
        </main>

        {/* Footer */}
        <footer className="mt-24 pt-8 border-t border-zinc-100 text-center text-zinc-400 text-sm">
          <p>© {new Date().getFullYear()} SalesWise SalesCheck. Alle rechten voorbehouden.</p>
        </footer>
      </div>
    </div>
  );
}
