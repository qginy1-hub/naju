
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Plus, Search, Package, User as UserIcon, MapPin, MessageCircleQuestion, Settings,
  X, Camera, Users, LogIn, Trash2, Lock, ChevronRight, ChevronDown, Building2,
  CheckCircle2, School, Edit, ClipboardList, Layers, History, Send, ArrowLeft,
  PlusCircle, MessagesSquare, Download, Upload, Eye, EyeOff, Database, HardDrive,
  Truck, Inbox, Undo2, Archive, ArrowUpRight, ArrowDownLeft, QrCode, CheckSquare,
  BookOpenCheck, FileSpreadsheet, Hash as HashIcon, Paperclip, UserPlus, FileClock,
  ListChecks, FastForward, BarChart, ListTree, AlertTriangle, ChevronUp, Smile, RefreshCw, Loader2, ChevronsRight, ChevronsLeft, ChevronLeft as ChevronLeftIcon, ChevronRight as ChevronRightIcon, MoreVertical, LogOut, Crown
} from 'lucide-react';
import { ItemStatus, SharedItem, User, UserRole, SchoolType, Organization, Category, LedgerEntry, QAMessage, QARoom, CatalogEntry, AdminSubMenu, AuditLog } from './types';
import { analyzeItemImage } from './services/geminiService';
import { db, auth, storage } from './firebase';
import { signInUser, registerUser, signOutUser, sendPasswordReset } from './services/authService';
import { 
  collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, setDoc, query, where, orderBy, serverTimestamp, Timestamp, getDocs, writeBatch, limit, arrayRemove, arrayUnion
} from "firebase/firestore";
import { 
  onAuthStateChanged,
  updatePassword
} from "firebase/auth";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

const SCHOOL_TYPES: SchoolType[] = ['지원청', '유치원', '초등학교', '중학교', '고등학교', '특수학교', '기타'];
const SCHOOL_TYPES_ORDER = ['지원청', '유치원', '초등학교', '중학교', '고등학교', '특수학교', '기타'];
const SHARE_CENTER_NAME = '공유지원센터';
const SUPER_ADMIN_ORG_NAME = '나주교육지원청';
const EMOJIS = ['😀', '😂', '😍', '😊', '🤔', '👍', '🙏', '🎉', '❤️', '🔥', '💯', '👏', '🥳', '🎈', '⭐', '💡', '✅', '⚠️'];
const ITEMS_PER_PAGE = 10;
const BACKGROUND_COLORS = [
  '#ffffff', // White
  '#f8fafc', // Slate 50
  '#f1f5f9', // Slate 100
  '#eef2ff', // Indigo 50
  '#eff6ff', // Blue 50
  '#f0f9ff', // Sky 50
  '#ecfdf5', // Green 50
  '#f0fdf4', // Lime 50
  '#fefce8', // Yellow 50
  '#fffbeb', // Amber 50
  '#fff7ed', // Orange 50
  '#fef2f2', // Red 50
  '#faf5ff', // Purple 50
  '#fdf2f8', // Pink 50
  '#f5f3ff', // Violet 50
  '#f0fdfa', // Teal 50
];

// Helper hook to get the previous value
function usePrevious<T>(value: T) {
  const ref = useRef<T | undefined>(undefined);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref.current;
}

type HistoryFilter = { type: 'all' | 'day' | 'month'; value: string };
type OrgTreeNode = Organization & { children: OrgTreeNode[]; users?: User[]; ledgerEntries?: LedgerEntry[] };
type ModalInfo = { isOpen: boolean; title: string; message: string; onConfirm?: () => void; isConfirmation: boolean; };

const AdminMenuBtn = ({ active, onClick, label, icon, badge }: { active: boolean; onClick: () => void; label: string; icon: React.ReactNode, badge?: number }) => (
    <button
        onClick={onClick}
        className={`relative flex-shrink-0 flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold border shadow-sm transition-all ${
            active
                ? 'bg-emerald-500 text-white border-emerald-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
        }`}
    >
        {icon}
        {label}
         {badge !== undefined && badge > 0 && <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-[10px] rounded-full flex items-center justify-center border-2 border-slate-50">{badge > 99 ? '99+' : badge}</span>}
    </button>
);

const Pagination = ({ totalItems, itemsPerPage, currentPage, onPageChange }: { totalItems: number, itemsPerPage: number, currentPage: number, onPageChange: (page: number) => void }) => {
    const totalPages = Math.ceil(totalItems / itemsPerPage);
    if (totalPages <= 1) return null;

    const handlePageChange = (newPage: number) => {
        if (newPage >= 1 && newPage <= totalPages) {
            onPageChange(newPage);
        }
    };

    return (
        <div className="flex justify-center items-center gap-2 mt-4 text-xs font-bold">
            <button onClick={() => handlePageChange(1)} disabled={currentPage === 1} className="p-2 disabled:opacity-50"><ChevronsLeft size={16}/></button>
            <button onClick={() => handlePageChange(currentPage - 1)} disabled={currentPage === 1} className="p-2 disabled:opacity-50"><ChevronLeftIcon size={16}/></button>
            <span className="text-slate-600">페이지 {currentPage} / {totalPages}</span>
            <button onClick={() => handlePageChange(currentPage + 1)} disabled={currentPage === totalPages} className="p-2 disabled:opacity-50"><ChevronRightIcon size={16}/></button>
            <button onClick={() => handlePageChange(totalPages)} disabled={currentPage === totalPages} className="p-2 disabled:opacity-50"><ChevronsRight size={16}/></button>
        </div>
    );
};

const App: React.FC = () => {
  const [authState, setAuthState] = useState<'login' | 'app'>('login');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [items, setItems] = useState<SharedItem[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [qaRooms, setQaRooms] = useState<QARoom[]>([]);
  const [qaMessages, setQaMessages] = useState<QAMessage[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLog[]>([]);
  const [isDbConnected, setIsDbConnected] = useState(false);
  
  const [activeTab, setActiveTab] = useState<'home' | 'my' | 'qa' | 'settings' | 'admin'>('home');
  const [adminSubMenu, setAdminSubMenu] = useState<AdminSubMenu>('items');
  const [mySubTab, setMySubTab] = useState<'current' | 'history' | 'approvals'>('current');
  const [inventoryTab, setInventoryTab] = useState<'OUT' | 'IN' | 'OUT_HISTORY' | 'IN_HISTORY'>('OUT');
  const [ledgerSubTab, setLedgerSubTab] = useState<'list' | 'stats-org' | 'stats-time'>('list');
  const [approvalSubTab, setApprovalSubTab] = useState<'pending' | 'history'>('pending');
  const [adminItemsPage, setAdminItemsPage] = useState(1);
  const [adminCodesPage, setAdminCodesPage] = useState(1);
  const [adminLedgerPage, setAdminLedgerPage] = useState(1);
  const [approvalHistoryPage, setApprovalHistoryPage] = useState(1);
  const [dispatchHistoryPage, setDispatchHistoryPage] = useState(1);
  const [receiptHistoryPage, setReceiptHistoryPage] = useState(1);

  
  const [searchQuery, setSearchQuery] = useState('');
  const [adminUserSearch, setAdminUserSearch] = useState('');
  const [adminItemSearch, setAdminItemSearch] = useState('');
  const [adminOrgSearch, setAdminOrgSearch] = useState('');
  const [adminCategorySearch, setAdminCategorySearch] = useState('');
  const [adminLedgerSearch, setAdminLedgerSearch] = useState('');
  const [adminLogSearch, setAdminLogSearch] = useState('');
  const [codeSearch, setCodeSearch] = useState('');
  const [dispatchHistorySearch, setDispatchHistorySearch] = useState('');
  const [receiptHistorySearch, setReceiptHistorySearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('전체');
  const [approvalHistorySearch, setApprovalHistorySearch] = useState('');
  const [rentalHistorySearch, setRentalHistorySearch] = useState('');
  const [inviteSearchQuery, setInviteSearchQuery] = useState('');
  const [adminStatsSearch, setAdminStatsSearch] = useState('');
  const [adminDetailsSearch, setAdminDetailsSearch] = useState('');
  const [selectedItemsForDelete, setSelectedItemsForDelete] = useState<string[]>([]);
  const [immediateRentalOrg, setImmediateRentalOrg] = useState<string>('');
  const [directRentalOrgId, setDirectRentalOrgId] = useState<string>('');
  const [modalInfo, setModalInfo] = useState<ModalInfo>({ isOpen: false, title: '', message: '', isConfirmation: false });
  const [timeStatsView, setTimeStatsView] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedMonthForDrilldown, setSelectedMonthForDrilldown] = useState<string | null>(null);

  const [approvalDateFilter, setApprovalDateFilter] = useState<HistoryFilter>({ type: 'all', value: '' });
  const [rentalDateFilter, setRentalDateFilter] = useState<HistoryFilter>({ type: 'all', value: '' });
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isBulkUploadModalOpen, setIsBulkUploadModalOpen] = useState(false);
  const [isAdminUserModalOpen, setIsAdminUserModalOpen] = useState(false);
  const [isRentRequestModalOpen, setIsRentRequestModalOpen] = useState(false);
  const [isCatalogModalOpen, setIsCatalogModalOpen] = useState(false);
  const [isOrgModalOpen, setIsOrgModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isCreateRoomModalOpen, setIsCreateRoomModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [isQuickLendModalOpen, setIsQuickLendModalOpen] = useState(false);
  const [isConfirmBulkUpdateModalOpen, setIsConfirmBulkUpdateModalOpen] = useState(false);
  const [isPasswordResetModalOpen, setIsPasswordResetModalOpen] = useState(false);
  const [isSyncUserModalOpen, setIsSyncUserModalOpen] = useState(false);
  const [isFileUploading, setIsFileUploading] = useState(false);
  const [isTransferOwnerModalOpen, setIsTransferOwnerModalOpen] = useState(false);
  const [newOwnerId, setNewOwnerId] = useState<string>('');
  const [isDirectLendSectionVisible, setIsDirectLendSectionVisible] = useState(false);
  
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editingItem, setEditingItem] = useState<SharedItem | null>(null);
  const [editingCatalog, setEditingCatalog] = useState<CatalogEntry | null>(null);
  const [editingOrg, setEditingOrg] = useState<Organization | null>(null);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState<SharedItem | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [quickLendItem, setQuickLendItem] = useState<SharedItem | null>(null);
  const [pendingCatalogUpdate, setPendingCatalogUpdate] = useState<CatalogEntry | null>(null);
  const [selectedUserRole, setSelectedUserRole] = useState<UserRole>(UserRole.USER);
  const [selectedUserOrg, setSelectedUserOrg] = useState<string>('');
  const [adminUserOrgSearch, setAdminUserOrgSearch] = useState('');
  const [isUserOrgListVisible, setIsUserOrgListVisible] = useState(false);

  const [newItem, setNewItem] = useState({ 
    title: '', modelName: '', description: '', category: '기타', image: null as string | null,
    quantity: 1, localCode: '', catalogNumber: '', storageLocation: ''
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [bulkUploadFile, setBulkUploadFile] = useState<File | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);

  const [newCatalog, setNewCatalog] = useState({
    title: '', catalogNumber: '', localCode: '', description: '', category: '기타', spec: '', image: null as string | null
  });

  const [newOrgInfo, setNewOrgInfo] = useState<{ name: string; type: SchoolType }>({ name: '', type: '초등학교' });
  const [newCategoryInfo, setNewCategoryInfo] = useState<{ name: string }>({ name: '' });
  
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPw, setLoginPw] = useState('');
  const [resetUsername, setResetUsername] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [newUserInfo, setNewUserInfo] = useState<Partial<User> & { email?: string, password?: string }>({});
  const [newUserRegistration, setNewUserRegistration] = useState<Partial<User> & { username: string, password?: string, organization: string }>({ username: '', password: '', organization: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [rentRequestData, setRentRequestData] = useState({ quantity: 1, startDate: '', endDate: '', reason: '', approverId: '' });
  const [rentalType, setRentalType] = useState<'short' | 'long'>('short');
  
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({'지원청': true });
  const [expandedOrgTypes, setExpandedOrgTypes] = useState<Record<string, boolean>>({ '지원청': true });
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [qaInput, setQaInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const manualImageUploadRef = useRef(false);

  const [backgroundColor, setBackgroundColor] = useState(() => localStorage.getItem('appBackgroundColor') || '#ffffff');
  const [backgroundImage, setBackgroundImage] = useState<string | null>(() => localStorage.getItem('appBackgroundImage'));
  const [passwordChange, setPasswordChange] = useState({ new: '', confirm: '' });
  const [newOrgSelection, setNewOrgSelection] = useState<string>('');
  
  const [newRoomData, setNewRoomData] = useState<{ title: string; invitedUserIds: string[] }>({ title: '', invitedUserIds: [] });
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [isChatMenuOpen, setIsChatMenuOpen] = useState(false);
  const [qaFile, setQaFile] = useState<File | null>(null);
  const qaFileInputRef = useRef<HTMLInputElement>(null);
  const [quickLendTarget, setQuickLendTarget] = useState({ orgId: '', userId: '' });
  const [quickLendDetails, setQuickLendDetails] = useState({ type: 'short' as 'short' | 'long', startDate: '', endDate: '', rentalLocation: '' });

  const [orgSearch, setOrgSearch] = useState('');
  const [isOrgListVisible, setIsOrgListVisible] = useState(false);
  const orgInputRef = useRef<HTMLDivElement>(null);
  const userOrgInputRef = useRef<HTMLDivElement>(null);
  const [directRentalOrgSearch, setDirectRentalOrgSearch] = useState('');
  const [isDirectRentalOrgListVisible, setIsDirectRentalOrgListVisible] = useState(false);
  const directRentalOrgInputRef = useRef<HTMLDivElement>(null);
  const [directLendEditTargetOrgId, setDirectLendEditTargetOrgId] = useState<string>('');
  const [directLendEditOrgSearch, setDirectLendEditOrgSearch] = useState('');
  const [isDirectLendEditOrgListVisible, setIsDirectLendEditOrgListVisible] = useState(false);
  const directLendEditOrgInputRef = useRef<HTMLDivElement>(null);
  const [directLendDetails, setDirectLendDetails] = useState({ 
    type: 'long' as 'short' | 'long', 
    startDate: new Date().toISOString().split('T')[0], 
    endDate: '' 
  });

  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoreCollection, setRestoreCollection] = useState<string>('users');

  const [syncUserData, setSyncUserData] = useState({ uid: '', name: '', email: '', organization: '', role: UserRole.USER });
  const [syncUserOrgSearch, setSyncUserOrgSearch] = useState('');
  const [isSyncUserOrgListVisible, setIsSyncUserOrgListVisible] = useState(false);
  const syncUserOrgInputRef = useRef<HTMLDivElement>(null);
  
  const [expandedUserTreeNodes, setExpandedUserTreeNodes] = useState<Record<string, boolean>>({ '지원청': true });

  const toggleUserTreeNodeExpansion = (id: string) => {
    setExpandedUserTreeNodes(prev => ({ ...prev, [id]: !prev[id] }));
  };
  
  const getReturnDateFromRentalString = (rentalDateStr: string): Date | null => {
    if (!rentalDateStr || rentalDateStr.includes('장기대여')) {
        return null;
    }
    const parts = rentalDateStr.split('~');
    if (parts.length < 2) {
        return null;
    }
    const endDateStr = parts[1].trim();
    if (!endDateStr) return null;

    const date = new Date(endDateStr);
    // Set time to end of day to include the return date itself
    date.setHours(23, 59, 59, 999);
    return isNaN(date.getTime()) ? null : date;
  };
  
  const showAlert = (title: string, message: string, onConfirm?: () => void) => {
    setModalInfo({ isOpen: true, title, message, isConfirmation: false, onConfirm });
  };

  const showConfirm = (title: string, message: string, onConfirm: () => void) => {
      setModalInfo({ isOpen: true, title, message, onConfirm, isConfirmation: true });
  };

  // --- Firebase Data Listeners ---
  useEffect(() => {
    const q = query(collection(db, "items"), orderBy("createdAt", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const itemsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as SharedItem[];
      setItems(itemsData);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const q = query(collection(db, "users"), orderBy("name"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const usersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as User[];
      setUsers(usersData);
    });
    return () => unsubscribe();
  }, []);
  
  useEffect(() => {
    const orgsCollectionRef = collection(db, "organizations");
    const q = query(orgsCollectionRef, orderBy("order", "asc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setIsDbConnected(true);
      const orgsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Organization[];
      setOrgs(orgsData);
    }, (error) => {
        console.error("Firebase connection error:", error);
        setIsDbConnected(false);
    });
    return () => unsubscribe();
  }, []);
  
  useEffect(() => {
    const q = query(collection(db, "categories"), orderBy("name"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const categoriesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Category[];
      setCategories(categoriesData);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const q = query(collection(db, "catalog"), orderBy("createdAt", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const catalogData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as CatalogEntry[];
      setCatalog(catalogData);
    });
    return () => unsubscribe();
  }, []);
  
  useEffect(() => {
    const q = query(collection(db, "ledger"), orderBy("createdAt", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const ledgerData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as LedgerEntry[];
      setLedger(ledgerData);
    });
    return () => unsubscribe();
  }, []);
  
  useEffect(() => {
    const q = query(collection(db, "auditLog"), orderBy("timestamp", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const logData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as AuditLog[];
      setAuditLog(logData);
    });
    return () => unsubscribe();
  }, []);
  
  useEffect(() => {
    const q = query(collection(db, "qaRooms"), orderBy("updatedAt", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const roomsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as QARoom[];
      setQaRooms(roomsData);
    });
    return () => unsubscribe();
  }, []);
  
  useEffect(() => {
    if (!currentUser) return;

    // Fetch all messages from all rooms the user is a member of
    const userRoomIds = qaRooms
      .filter(room => !room.isPrivate || room.members.includes(currentUser.id))
      .map(room => room.id);

    if (userRoomIds.length === 0) {
        setQaMessages([]);
        return;
    }

    const unsubscribes = userRoomIds.map(roomId => {
        const q = query(collection(db, `qaRooms/${roomId}/messages`), orderBy("timestamp", "asc"));
        return onSnapshot(q, (snapshot) => {
            const messagesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as QAMessage[];
            setQaMessages(prevMessages => {
                const otherRoomMessages = prevMessages.filter(m => m.roomId !== roomId);
                return [...otherRoomMessages, ...messagesData];
            });
        });
    });

    return () => unsubscribes.forEach(unsub => unsub());
  }, [qaRooms, currentUser]);

  // --- Auth Listener ---
  useEffect(() => {
    let unsubDoc: ReturnType<typeof onSnapshot> | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (unsubDoc) unsubDoc();

      if (firebaseUser) {
        const userDocRef = doc(db, "users", firebaseUser.uid);
        unsubDoc = onSnapshot(userDocRef, (doc) => {
          if (doc.exists()) {
            const userData = { id: doc.id, ...doc.data() } as User;
            setCurrentUser(userData);
            setAuthState('app');
          } else {
            // This can happen briefly during registration before the user doc is created.
            // Only sign out if the user doc is confirmed to be missing after a delay.
          }
        }, (error) => {
            console.error("Firestore user document read error:", error);
            showAlert('오류', `사용자 정보를 불러오는 중 오류가 발생했습니다: ${error.message}`);
            signOutUser();
        });
      } else {
        setCurrentUser(null);
        setAuthState('login');
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubDoc) unsubDoc();
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (orgInputRef.current && !orgInputRef.current.contains(event.target as Node)) {
        setIsOrgListVisible(false);
      }
      if (userOrgInputRef.current && !userOrgInputRef.current.contains(event.target as Node)) {
        setIsUserOrgListVisible(false);
      }
      if (directRentalOrgInputRef.current && !directRentalOrgInputRef.current.contains(event.target as Node)) {
        setIsDirectRentalOrgListVisible(false);
      }
      if (syncUserOrgInputRef.current && !syncUserOrgInputRef.current.contains(event.target as Node)) {
        setIsSyncUserOrgListVisible(false);
      }
      if (directLendEditOrgInputRef.current && !directLendEditOrgInputRef.current.contains(event.target as Node)) {
        setIsDirectLendEditOrgListVisible(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Effect to mark messages as read when a room is entered
  useEffect(() => {
    if (!selectedRoomId || !currentUser || qaMessages.length === 0) return;

    const markMessagesAsRead = async () => {
        const unreadMessages = qaMessages.filter(
            msg => msg.roomId === selectedRoomId && (!msg.readBy || !msg.readBy.includes(currentUser.id))
        );

        if (unreadMessages.length === 0) return;

        const batch = writeBatch(db);
        unreadMessages.forEach(msg => {
            const msgRef = doc(db, `qaRooms/${selectedRoomId}/messages`, msg.id);
            const newReadBy = [...new Set([...(msg.readBy || []), currentUser.id])];
            batch.update(msgRef, { readBy: newReadBy });
        });

        try {
            await batch.commit();
        } catch (error) {
            console.error("Error marking messages as read:", error);
        }
    };

    markMessagesAsRead();
  }, [qaMessages, selectedRoomId, currentUser]);

  const addAuditLog = async (action: string, targetId: string, details: string) => {
    if (!currentUser && action !== 'USER_REGISTERED' && action !== 'SUPER_ADMIN_CREATED') return;
    const newLog = {
      timestamp: serverTimestamp(),
      actorId: currentUser?.id || 'system',
      actorName: currentUser?.name || '시스템',
      action,
      targetId,
      details,
    };
    await addDoc(collection(db, 'auditLog'), newLog);
  };
  
  const handleBackgroundColorChange = (color: string) => {
    setBackgroundColor(color);
    localStorage.setItem('appBackgroundColor', color);
    handleRemoveBackgroundImage();
  };
  
  const handleBackgroundImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        localStorage.setItem('appBackgroundImage', base64String);
        setBackgroundImage(base64String);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveBackgroundImage = () => {
    localStorage.removeItem('appBackgroundImage');
    setBackgroundImage(null);
  };

  useEffect(() => {
    if (activeTab === 'settings' && currentUser) {
      setNewOrgSelection(currentUser.organization);
    }
  }, [activeTab, currentUser]);

  const isAdmin = currentUser?.role?.trim() === UserRole.SUPER_ADMIN || currentUser?.role?.trim() === UserRole.ORG_ADMIN;
  const isSuperAdmin = currentUser?.role?.trim() === UserRole.SUPER_ADMIN;

  useEffect(() => {
    if (activeTab === 'admin' && isAdmin && !isSuperAdmin) {
      if (!['users', 'approvals', 'ledgers'].includes(adminSubMenu)) {
        setAdminSubMenu('approvals');
      }
    }
  }, [activeTab, isAdmin, isSuperAdmin, adminSubMenu]);

  useEffect(() => {
      if (currentUser && isAdmin && 'Notification' in window && Notification.permission === 'default') {
          Notification.requestPermission();
      }
  }, [currentUser, isAdmin]);

  const previousLedger = usePrevious(ledger);

  useEffect(() => {
      if (!currentUser || !isAdmin || !previousLedger || Notification.permission !== 'granted') return;
      
      const checkApprovalAuthorityForUser = (entry: LedgerEntry, user: User) => {
          const isSuper = user.role?.trim() === UserRole.SUPER_ADMIN;
          const isOrgAdmin = user.role?.trim() === UserRole.ORG_ADMIN;

          if (entry.status === 'PENDING') return (isOrgAdmin && user.organization === entry.borrowerOrg) || isSuper;
          if (entry.status === 'ORG_APPROVED') return isSuper;
          if (entry.status === 'RETURN_PENDING') return isSuper;
          return false;
      };

      const currentPendingApprovals = ledger.filter(entry => checkApprovalAuthorityForUser(entry, currentUser));
      const previousPendingApprovals = previousLedger.filter(entry => checkApprovalAuthorityForUser(entry, currentUser));
      const newApprovals = currentPendingApprovals.filter(e => !previousPendingApprovals.some(pe => pe.id === e.id));

      newApprovals.forEach(entry => {
          new Notification('새로운 승인 요청', {
              body: `물품: ${entry.itemTitle}\n신청자: ${entry.borrowerName} (${entry.borrowerOrg})`,
              tag: entry.id,
          });
      });

  }, [ledger, currentUser, isAdmin, previousLedger]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    const email = loginUsername.includes('@') ? loginUsername : `${loginUsername}@gmail.com`;
    const { error } = await signInUser(email, loginPw);
    if (error) {
      setAuthError(error);
    }
    setAuthLoading(false);
  };

  const handleRegister = async () => {
    const { username, password, organization, name } = newUserRegistration;
    if (!username || !name || !password || !organization) {
        showAlert('입력 오류', '모든 필수 항목을 입력해주세요.');
        return;
    }
    const orgDetails = orgs.find(o => o.name === organization);
    if (!orgDetails) {
        showAlert('입력 오류', '유효하지 않은 기관입니다.');
        return;
    }

    console.log(`[App] Registration process started for: ${username}`);
    setAuthLoading(true);
    setAuthError(null);

    try {
        const usersCheckQuery = query(collection(db, "users"), limit(1));
        const usersSnapshot = await getDocs(usersCheckQuery);
        const isFirstUser = usersSnapshot.empty;

        const email = username.includes('@') ? username : `${username}@gmail.com`;

        console.log("[App] Calling authService.registerUser...");
        const { user, error } = await registerUser({
            email, password, name, organization, schoolType: orgDetails.type
        }, isFirstUser);

        if (error) {
            console.error("[App] Registration failed in authService:", error);
            throw new Error(error);
        }

        if (user) {
            console.log("[App] Registration successful in authService.");
            
            if (isFirstUser) {
                const batch = writeBatch(db);
                const orgsCollectionRef = collection(db, "organizations");
                
                const orgsQuery = query(orgsCollectionRef, limit(1));
                const orgsSnapshot = await getDocs(orgsQuery);
                if (orgsSnapshot.empty) {
                    const superAdminOrgRef = doc(orgsCollectionRef);
                    batch.set(superAdminOrgRef, { name: SUPER_ADMIN_ORG_NAME, type: "지원청", order: 0 });
                    const etcOrgRef = doc(orgsCollectionRef);
                    batch.set(etcOrgRef, { name: "기타기관", type: "기타", order: 999 });
                }

                const qaRoomsQuery = query(collection(db, "qaRooms"), where("isPrivate", "==", false), limit(1));
                const qaRoomsSnapshot = await getDocs(qaRoomsQuery);
                if (qaRoomsSnapshot.empty) {
                    const qaRoomRef = doc(collection(db, "qaRooms"));
                    batch.set(qaRoomRef, {
                        title: '대여 관련 대화', creatorId: 'system', creatorName: '시스템',
                        updatedAt: serverTimestamp(), status: 'OPEN', members: [], isPrivate: false,
                    });
                }
                
                await batch.commit();
                await addAuditLog('SUPER_ADMIN_CREATED', user.uid, `최초 관리자 계정 생성`);
                setAuthLoading(false);
                setIsRegisterModalOpen(false);
                showAlert('환영합니다', '최초 관리자 계정이 생성되었습니다. 자동으로 로그인됩니다.');

            } else {
                await addAuditLog('USER_REGISTERED', user.uid, `[${organization}]에 가입 신청`);
                setAuthLoading(false); // Stop loading indicator before showing alert

                showAlert(
                    '가입 신청 완료',
                    '가입 신청이 완료되었습니다. 소속 기관 관리자의 승인 후 로그인이 가능합니다.',
                    async () => {
                        // This runs after user clicks "OK"
                        setIsRegisterModalOpen(false);
                        await signOutUser();
                    }
                );
            }
        } else {
            // Fallback for safety, though the 'error' should have been thrown.
            setAuthLoading(false);
        }
    } catch (e) {
        console.error("[App] Error in handleRegister:", e);
        const err = e as Error;
        setAuthError(err.message || '가입 중 오류가 발생했습니다.');
        setAuthLoading(false);
    }
  };


  const handleLogout = () => {
    signOutUser();
    setActiveTab('home');
  }

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUsername) return;
    setAuthLoading(true);
    setAuthError(null);
    const email = resetUsername.includes('@') ? resetUsername : `${resetUsername}@gmail.com`;
    await sendPasswordReset(email);
    setAuthLoading(false);
    setIsPasswordResetModalOpen(false);
    showAlert('전송 완료', '비밀번호 재설정 이메일을 보냈습니다. 받은편지함을 확인해주세요.');
  };
  
  const handleOpenRegisterModal = () => {
    setAuthError(null);
    setNewUserRegistration({
        username: '', password: '', name: '',
        organization: ''
    });
    setOrgSearch('');
    setIsRegisterModalOpen(true);
  };
  
  const handleOpenPasswordResetModal = () => {
    setAuthError(null);
    setResetUsername('');
    setIsPasswordResetModalOpen(true);
  }

  const handleRentSubmit = async () => {
    if (!currentUser || !isDetailOpen || !rentRequestData.startDate || !rentRequestData.approverId || (rentalType === 'short' && !rentRequestData.endDate)) {
      return showAlert('입력 오류', '모든 필수 항목을 입력하세요.');
    }
    if (rentRequestData.quantity < 1) return showAlert('입력 오류', '신청 수량은 최소 1개 이상이어야 합니다.');
    if (rentRequestData.quantity > currentAvailableItemsForDetail.length) return showAlert('수량 초과', `현재 대여 가능한 수량(${currentAvailableItemsForDetail.length}개)을 초과했습니다.`);

    const approver = users.find(u => u.id === rentRequestData.approverId);
    const selectedItemsToRent = currentAvailableItemsForDetail.slice(0, rentRequestData.quantity);
    
    const rentalDateString = rentalType === 'short'
      ? `${rentRequestData.startDate} ~ ${rentRequestData.endDate}`
      : `${rentRequestData.startDate} ~ (장기대여)`;

    const newEntriesPromises = selectedItemsToRent.map(item => {
      const newEntry: Omit<LedgerEntry, 'id' | 'createdAt'> & { createdAt: any } = {
        itemId: item.id, itemTitle: item.title, borrowerId: currentUser.id,
        borrowerName: currentUser.name, borrowerOrg: currentUser.organization,
        targetOrg: currentUser.organization, itemOwnerOrg: item.location,
        approverId: rentRequestData.approverId, approverName: approver?.name,
        rentalDate: rentalDateString, quantity: 1, reason: rentRequestData.reason,
        status: 'PENDING',
        createdAt: serverTimestamp(),
      };
      return addDoc(collection(db, 'ledger'), newEntry);
    });

    const updateItemsPromises = selectedItemsToRent.map(item => {
      return updateDoc(doc(db, 'items', item.id), { status: ItemStatus.REQUESTED });
    });

    try {
      await Promise.all([...newEntriesPromises, ...updateItemsPromises]);
      setIsRentRequestModalOpen(false);
      setIsDetailOpen(null);
      showAlert('신청 완료', `${rentRequestData.quantity}개의 물품에 대한 대여 신청이 완료되었습니다.`);
    } catch(e) {
      console.error("Error submitting rent request: ", e);
      showAlert('오류', "신청 중 오류가 발생했습니다.");
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>, target: 'item' | 'catalog') => {
    if (e.target.files && e.target.files[0]) {
        const file = e.target.files[0];
        const reader = new FileReader();
        reader.onloadend = () => {
            const result = reader.result as string;
            if (target === 'item') {
                setNewItem(prev => ({ ...prev, image: result }));
            } else {
                setNewCatalog(prev => ({ ...prev, image: result }));
            }
        };
        reader.readAsDataURL(file);
    }
  };
  
  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!e.target.files || !e.target.files[0] || !currentUser) return;
      const file = e.target.files[0];
      setAvatarUploading(true);

      const storageRef = ref(storage, `avatars/${currentUser.id}`);
      try {
          await uploadBytes(storageRef, file);
          const downloadURL = await getDownloadURL(storageRef);
          await updateDoc(doc(db, 'users', currentUser.id), { avatar: downloadURL });
          
          await addAuditLog('USER_AVATAR_CHANGED', currentUser.id, '프로필 사진 변경');
          
          showAlert('성공', '프로필 사진이 변경되었습니다.');
      } catch (error) {
          console.error("Avatar upload error:", error);
          showAlert('오류', '사진 업로드 중 오류가 발생했습니다.');
      } finally {
          setAvatarUploading(false);
      }
  };
  
  const saveItem = async () => {
    if (!newItem.title || !currentUser) return;

    const isDirectRental = isSuperAdmin && !editingItem && directRentalOrgId;

    try {
        if (isDirectRental) {
            const targetOrg = orgs.find(o => o.id === directRentalOrgId);
            if (!targetOrg) {
                showAlert("오류", "선택된 대여 기관을 찾을 수 없습니다.");
                return;
            }

            const targetUser = users.find(u => u.organization === targetOrg.name && u.role === UserRole.ORG_ADMIN) || users.find(u => u.organization === targetOrg.name);
            const batch = writeBatch(db);
            const now = new Date();
            const todayDateString = now.toISOString().split('T')[0];

            for (let i = 0; i < newItem.quantity; i++) {
                const itemDocRef = doc(collection(db, 'items'));
                const itemData: Omit<SharedItem, 'id'> = {
                    ownerId: currentUser.id,
                    ownerName: currentUser.name,
                    title: newItem.title,
                    modelName: newItem.modelName,
                    description: newItem.description,
                    category: newItem.category,
                    imageUrl: newItem.image || '',
                    status: ItemStatus.BORROWED,
                    location: targetOrg.name,
                    ownerOrg: SHARE_CENTER_NAME,
                    storageLocation: newItem.storageLocation || targetOrg.name,
                    createdAt: now.toISOString(),
                    quantity: 1,
                    localCode: newItem.localCode,
                    catalogNumber: newItem.catalogNumber,
                };
                batch.set(itemDocRef, itemData);

                const ledgerDocRef = doc(collection(db, 'ledger'));
                const ledgerData: Omit<LedgerEntry, 'id'> = {
                    itemId: itemDocRef.id,
                    itemTitle: newItem.title,
                    borrowerId: targetUser?.id || 'system',
                    borrowerName: targetUser?.name || `${targetOrg.name} 기관`,
                    borrowerOrg: targetOrg.name,
                    targetOrg: targetOrg.name,
                    itemOwnerOrg: SHARE_CENTER_NAME,
                    rentalDate: `${todayDateString} ~ (장기대여)`,
                    quantity: 1,
                    status: 'RENTED',
                    reason: '최고관리자 즉시배정',
                    createdAt: serverTimestamp(),
                    processedAt: now.toISOString(),
                    releasedAt: now.toISOString(),
                };
                batch.set(ledgerDocRef, ledgerData);
            }

            await batch.commit();
            showAlert('처리 완료', `${newItem.quantity}개의 물품을 '${targetOrg.name}'에 장기대여 처리했습니다.`);

        } else if (editingItem) {
            const updatedItemData = {
                title: newItem.title, modelName: newItem.modelName, description: newItem.description,
                category: newItem.category, imageUrl: newItem.image || editingItem.imageUrl,
                localCode: newItem.localCode, catalogNumber: newItem.catalogNumber,
                storageLocation: newItem.storageLocation,
            };
            await updateDoc(doc(db, 'items', editingItem.id), updatedItemData);
            showAlert('수정 완료', '물품 정보가 수정되었습니다.');
        } else {
            const newItemsPromises: Promise<any>[] = [];
            for (let i = 0; i < newItem.quantity; i++) {
                const itemData: Omit<SharedItem, 'id'> = {
                    ownerId: currentUser.id, ownerName: currentUser.name, title: newItem.title,
                    modelName: newItem.modelName, description: newItem.description, category: newItem.category,
                    imageUrl: newItem.image || '', status: ItemStatus.AVAILABLE, location: SHARE_CENTER_NAME,
                    ownerOrg: SHARE_CENTER_NAME,
                    storageLocation: newItem.storageLocation || SHARE_CENTER_NAME,
                    createdAt: new Date().toISOString(), quantity: 1,
                    localCode: newItem.localCode, catalogNumber: newItem.catalogNumber,
                };
                newItemsPromises.push(addDoc(collection(db, 'items'), itemData));
            }
            await Promise.all(newItemsPromises);
            showAlert('등록 완료', `${newItem.quantity}개의 물품이 등록되었습니다.`);
        }

        setIsModalOpen(false);
        setEditingItem(null);
        setNewItem({ title: '', modelName: '', description: '', category: '기타', image: null, quantity: 1, localCode: '', catalogNumber: '', storageLocation: '' });
        setDirectRentalOrgId('');
        setDirectRentalOrgSearch('');
    } catch (e) {
        console.error("Error saving item: ", e);
        showAlert('오류', "물품 저장 중 오류가 발생했습니다.");
    }
  };

  const deleteItem = async (id: string) => { 
    showConfirm('삭제 확인', '정말 삭제하시겠습니까?', async () => {
        await deleteDoc(doc(db, "items", id));
    });
  };
  
  const deleteUser = async (id: string) => { 
    showConfirm('삭제 확인', '정말 이 사용자를 삭제하시겠습니까? (인증 정보는 별도 삭제 필요)', async () => {
        await deleteDoc(doc(db, "users", id));
    });
  };

  const toggleItemSelection = (itemId: string) => {
    setSelectedItemsForDelete(prevSelected =>
        prevSelected.includes(itemId)
            ? prevSelected.filter(id => id !== itemId)
            : [...prevSelected, itemId]
    );
  };
  
  const filteredAdminItems = useMemo(() => {
    if (!adminItemSearch) return items;
    return items.filter(item => 
        item.title.toLowerCase().includes(adminItemSearch.toLowerCase()) ||
        item.modelName?.toLowerCase().includes(adminItemSearch.toLowerCase()) ||
        item.localCode?.toLowerCase().includes(adminItemSearch.toLowerCase()) ||
        item.catalogNumber?.toLowerCase().includes(adminItemSearch.toLowerCase())
    );
  }, [items, adminItemSearch]);

  const toggleSelectAll = () => {
    if (isCurrentPageAllSelected) {
        // Deselect all on current page
        setSelectedItemsForDelete(prev => prev.filter(id => !currentPageItemIds.includes(id)));
    } else {
        // Select all on current page
        setSelectedItemsForDelete(prev => [...new Set([...prev, ...currentPageItemIds])]);
    }
  };
  
  const handleBulkDelete = async () => {
    if (selectedItemsForDelete.length === 0) {
        showAlert("선택 오류", "삭제할 물품을 선택해주세요.");
        return;
    }
    
    const itemsToDeleteInfo = items.filter(item => selectedItemsForDelete.includes(item.id));
    const nonDeletableItems = itemsToDeleteInfo.filter(item => 
        item.status === ItemStatus.BORROWED || 
        item.status === ItemStatus.REQUESTED || 
        item.status === ItemStatus.RETURNING
    );

    if (nonDeletableItems.length > 0) {
        showAlert("삭제 불가", `대여 중이거나 승인/반납 대기 중인 물품(${nonDeletableItems.length}개)은 삭제할 수 없습니다.\n- ${nonDeletableItems.map(i => i.title).slice(0, 3).join('\n- ')}${nonDeletableItems.length > 3 ? '\n...' : ''}`);
        return;
    }
    
    showConfirm('일괄 삭제 확인', `${selectedItemsForDelete.length}개의 물품을 정말 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`, async () => {
      try {
          const batch = writeBatch(db);
          selectedItemsForDelete.forEach(itemId => {
              const itemRef = doc(db, 'items', itemId);
              batch.delete(itemRef);
          });
          await batch.commit();
          
          await addAuditLog('BULK_ITEM_DELETE', `count: ${selectedItemsForDelete.length}`, `Deleted items: ${itemsToDeleteInfo.map(i => i.title).join(', ')}`);

          showAlert("삭제 완료", `${selectedItemsForDelete.length}개의 물품이 삭제되었습니다.`);
          setSelectedItemsForDelete([]);
      } catch (error) {
          console.error("Error deleting items in bulk: ", error);
          showAlert("오류", "물품 삭제 중 오류가 발생했습니다.");
      }
    });
  };

  const checkApprovalAuthority = (entry: LedgerEntry): boolean => {
    if (!currentUser) return false;
    const isSuper = currentUser.role?.trim() === UserRole.SUPER_ADMIN;
    const isOrgAdmin = currentUser.role?.trim() === UserRole.ORG_ADMIN;

    if (entry.status === 'PENDING') return (isOrgAdmin && currentUser.organization === entry.borrowerOrg) || isSuper;
    if (entry.status === 'ORG_APPROVED') return isSuper;
    if (entry.status === 'RETURN_PENDING') return isSuper;
    return false;
  };

  const handleApproval = async (entry: LedgerEntry) => {
    if (!currentUser || !checkApprovalAuthority(entry)) return showAlert('권한 없음', '권한이 없습니다.');
    const now = new Date().toISOString();
    
    try {
      if (entry.status === 'PENDING') {
        showConfirm('1차 승인', '이 대여 요청을 1차 승인(기관승인)하시겠습니까?', async () => {
          await updateDoc(doc(db, 'ledger', entry.id), {
            status: 'ORG_APPROVED', processedAt: now, approverId: currentUser.id,
            approverName: currentUser.name, targetOrg: SUPER_ADMIN_ORG_NAME
          });
          await addAuditLog('RENTAL_ORG_APPROVED', entry.id, `[1차 승인자: ${currentUser.name}] 물품: ${entry.itemTitle}`);
          showAlert('처리 완료', '1차 승인 처리되었습니다.');
        });
      } else if (entry.status === 'ORG_APPROVED') {
        showConfirm('최종 승인', '이 대여 요청을 최종 승인하시겠습니까?\n승인 후 입/출고 관리에서 출고 처리해야 합니다.', async () => {
          await updateDoc(doc(db, 'ledger', entry.id), {
            status: 'APPROVED', processedAt: now, approverId: currentUser.id, approverName: currentUser.name
          });
          await addAuditLog('RENTAL_FINAL_APPROVED', entry.id, `[최종 승인자: ${currentUser.name}] 물품: ${entry.itemTitle}`);
          showAlert('처리 완료', '최종 승인 처리되었습니다. 입/출고 관리에서 확인하세요.');
        });
      }
    } catch(e) {
      console.error("Approval error: ", e);
      showAlert("오류", "승인 처리 중 오류 발생");
    }
  };
  
  const handleReturnRequestAction = async (entry: LedgerEntry, action: 'approve' | 'reject') => {
    if (!isSuperAdmin) return showAlert('권한 없음', '반납 승인은 최고관리자만 가능합니다.');

    if (action === 'approve') {
        showConfirm('반납 승인', `'${entry.itemTitle}'의 반납 요청을 승인하시겠습니까?`, async () => {
            await updateDoc(doc(db, 'ledger', entry.id), { status: 'RETURN_APPROVED' });
            // item status remains 'RETURNING' until final receipt
            await addAuditLog('RETURN_REQUEST_APPROVED', entry.id, `물품: ${entry.itemTitle}`);
            showAlert('승인 완료', '반납이 승인되었습니다. 입/출고 관리에서 입고 처리해주세요.');
        });
    } else { // reject
        showConfirm('반납 반려', `'${entry.itemTitle}'의 반납 요청을 반려하시겠습니까? 물품은 다시 '대여중' 상태가 됩니다.`, async () => {
            const batch = writeBatch(db);
            const ledgerRef = doc(db, 'ledger', entry.id);
            const itemRef = doc(db, 'items', entry.itemId);
            
            batch.update(ledgerRef, { status: 'RENTED' });
            batch.update(itemRef, { status: ItemStatus.BORROWED });
            
            await batch.commit();
            await addAuditLog('RETURN_REQUEST_REJECTED', entry.id, `물품: ${entry.itemTitle}`);
            showAlert('반려 완료', '반납 요청이 반려되었습니다.');
        });
    }
  };

  const handleRejection = async (entry: LedgerEntry) => {
    if (!currentUser) return;
    const now = new Date().toISOString();
    
    const canRejectRental = (entry.status === 'PENDING' && (isSuperAdmin || (currentUser.role?.trim() === UserRole.ORG_ADMIN && currentUser.organization === entry.borrowerOrg))) ||
                            (entry.status === 'ORG_APPROVED' && isSuperAdmin);

    try {
        if (canRejectRental) {
          showConfirm('대여 신청 반려', '이 대여 신청을 반려하시겠습니까?', async () => {
              await updateDoc(doc(db, 'ledger', entry.id), { status: 'REJECTED', processedAt: now });
              await updateDoc(doc(db, 'items', entry.itemId), { status: ItemStatus.AVAILABLE });
              await addAuditLog('RENTAL_REJECTED', entry.id, `[반려자: ${currentUser.name}] 물품: ${entry.itemTitle}`);
              showAlert('처리 완료', '신청이 반려 처리되었습니다.');
          });
        } else {
            showAlert('권한 없음', '이 요청을 처리할 권한이 없습니다.');
        }
    } catch (e) {
        console.error("Rejection error: ", e);
        showAlert("오류", "반려 처리 중 오류 발생");
    }
  };

  const handlePasswordChange = async () => {
    if (!auth.currentUser) return;
    if (!passwordChange.new || passwordChange.new !== passwordChange.confirm) {
        showAlert('입력 오류', '새 비밀번호가 일치하지 않거나 비어있습니다.');
        return;
    }

    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordRegex.test(passwordChange.new)) {
        showAlert('비밀번호 규칙 오류', '비밀번호는 8자 이상이어야 하며, 영문 대문자, 소문자, 숫자, 특수문자(@$!%*?&)를 각각 하나 이상 포함해야 합니다.');
        return;
    }

    try {
      await updatePassword(auth.currentUser, passwordChange.new);
      setPasswordChange({ new: '', confirm: '' });
      showAlert('변경 완료', '비밀번호가 성공적으로 변경되었습니다. 보안을 위해 다시 로그인해주세요.');
      await signOutUser();
    } catch(error) {
        console.error("Password change error:", error);
        showAlert("오류", "비밀번호 변경 중 오류가 발생했습니다. 다시 로그인 후 시도해주세요.");
    }
  };
  
  const handleProcessInventory = async (entryId: string, type: 'OUT' | 'IN') => {
    const entryToUpdate = ledger.find(e => e.id === entryId);
    if (!entryToUpdate) return;
    
    const confirmMessage = type === 'OUT' 
      ? `'${entryToUpdate.itemTitle}' 물품을 '${entryToUpdate.borrowerOrg}'으로 출고 처리하시겠습니까?`
      : `'${entryToUpdate.itemTitle}' 물품의 반납을 승인하고 입고 처리하시겠습니까?`;

    showConfirm(`${type === 'OUT' ? '출고' : '입고'} 확인`, confirmMessage, async () => {
      const now = new Date().toISOString();
      const newLedgerStatus = type === 'OUT' ? 'RENTED' : 'RETURNED';
      const newItemStatus = type === 'OUT' ? ItemStatus.BORROWED : ItemStatus.AVAILABLE;

      const ledgerUpdate = type === 'OUT' 
        ? { releasedAt: now, status: newLedgerStatus, processedAt: now } 
        : { receivedAt: now, status: newLedgerStatus, returnDate: now.split('T')[0], processedAt: now };
      
      const itemUpdate = type === 'OUT' 
        ? { status: newItemStatus, location: entryToUpdate.borrowerOrg }
        : { status: newItemStatus, location: SHARE_CENTER_NAME };

      try {
          await updateDoc(doc(db, 'ledger', entryId), ledgerUpdate);
          await updateDoc(doc(db, 'items', entryToUpdate.itemId), itemUpdate);

          const logAction = type === 'OUT' ? 'ITEM_DISPATCHED' : 'ITEM_RECEIVED';
          await addAuditLog(logAction, entryId, `물품: ${entryToUpdate.itemTitle}, 대상: ${entryToUpdate.borrowerName}`);
          showAlert('처리 완료', `${type === 'OUT' ? '출고' : '입고'} 처리가 완료되었습니다.`);
      } catch (e) {
          console.error("Inventory processing error:", e);
          showAlert("오류", "처리 중 오류 발생");
      }
    });
  };

  const handleReturnItem = async (itemId: string) => {
    const entry = ledger.find(e => e.itemId === itemId && e.status === 'RENTED');
    if (!entry) return showAlert("오류", "대여 기록을 찾을 수 없습니다.");
    
    showConfirm('반납 신청', '이 물품을 반납 신청하시겠습니까?', async () => {
      try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'ledger', entry.id), { status: 'RETURN_PENDING' });
          batch.update(doc(db, 'items', itemId), { status: ItemStatus.RETURNING });
          await batch.commit();
          showAlert('신청 완료', '반납 신청이 완료되었습니다. 관리자가 승인 후 입고 처리할 예정입니다.');
      } catch(e) {
          console.error("Return item error:", e);
          showAlert("오류", "반납 신청 중 오류 발생");
      }
    });
  };

  const handleAdminItemAction = async (
    item: SharedItem, 
    action: 'forceReturn' | 'cancelRequest' | 'cancelReturn' | 'directLend', 
    targetOrgId?: string,
    rentalDetails?: { type: 'short' | 'long', startDate: string, endDate: string }
  ) => {
    if (!isSuperAdmin) return showAlert('권한 없음', '최고관리자만 이 작업을 수행할 수 있습니다.');
    
    let confirmTitle = '';
    let confirmMessage = '';
    let successMessage = '';
    let logAction = '';
    let logDetails = '';

    const performAction = async () => {
        const batch = writeBatch(db);
        const itemRef = doc(db, 'items', item.id);
        
        try {
            if (action === 'forceReturn') {
                const q = query(collection(db, 'ledger'), where('itemId', '==', item.id), where('status', '==', 'RENTED'), limit(1));
                const ledgerSnapshot = await getDocs(q);
                if (!ledgerSnapshot.empty) {
                    const ledgerDoc = ledgerSnapshot.docs[0];
                    batch.update(ledgerDoc.ref, { status: 'RETURNED', returnDate: new Date().toISOString().split('T')[0], receivedAt: new Date().toISOString() });
                }
                batch.update(itemRef, { status: ItemStatus.AVAILABLE, location: SHARE_CENTER_NAME });
            } else if (action === 'cancelRequest') {
                const q = query(collection(db, 'ledger'), where('itemId', '==', item.id), where('status', 'in', ['PENDING', 'ORG_APPROVED']), limit(1));
                const ledgerSnapshot = await getDocs(q);
                 if (!ledgerSnapshot.empty) {
                    const ledgerDoc = ledgerSnapshot.docs[0];
                    batch.update(ledgerDoc.ref, { status: 'REJECTED' });
                }
                batch.update(itemRef, { status: ItemStatus.AVAILABLE });
            } else if (action === 'cancelReturn') {
                const q = query(collection(db, 'ledger'), where('itemId', '==', item.id), where('status', '==', 'RETURN_PENDING'), limit(1));
                const ledgerSnapshot = await getDocs(q);
                if (!ledgerSnapshot.empty) {
                    const ledgerDoc = ledgerSnapshot.docs[0];
                    batch.update(ledgerDoc.ref, { status: 'RENTED' });
                }
                batch.update(itemRef, { status: ItemStatus.BORROWED });
            } else if (action === 'directLend' && targetOrgId && rentalDetails) {
                 if (rentalDetails.type === 'short' && (!rentalDetails.startDate || !rentalDetails.endDate)) {
                    showAlert('입력 오류', '단기대여는 시작일과 반납일을 모두 지정해야 합니다.');
                    return; // Stop execution
                }
                const targetOrg = orgs.find(o => o.id === targetOrgId);
                if (!targetOrg) throw new Error("Target organization not found.");
                
                const targetUser = users.find(u => u.organization === targetOrg.name && u.role === UserRole.ORG_ADMIN) || users.find(u => u.organization === targetOrg.name);
                const now = new Date();
                
                const rentalDate = rentalDetails.type === 'long' 
                    ? `${rentalDetails.startDate} ~ (장기대여)`
                    : `${rentalDetails.startDate} ~ ${rentalDetails.endDate}`;

                const ledgerDocRef = doc(collection(db, 'ledger'));
                const ledgerData: Omit<LedgerEntry, 'id'> = {
                    itemId: item.id, itemTitle: item.title, borrowerId: targetUser?.id || 'system',
                    borrowerName: targetUser?.name || `${targetOrg.name} 기관`, borrowerOrg: targetOrg.name,
                    targetOrg: targetOrg.name, itemOwnerOrg: SHARE_CENTER_NAME, rentalDate: rentalDate,
                    quantity: 1, status: 'RENTED', reason: '최고관리자 즉시대여', createdAt: serverTimestamp(),
                    processedAt: now.toISOString(), releasedAt: now.toISOString(),
                };
                batch.set(ledgerDocRef, ledgerData);
                batch.update(itemRef, { status: ItemStatus.BORROWED, location: targetOrg.name });
            }

            await batch.commit();
            await addAuditLog(logAction, item.id, logDetails);
            showAlert('처리 완료', successMessage);
            setIsModalOpen(false);

        } catch (e) {
            console.error(`Error performing admin action ${action}:`, e);
            showAlert('오류', '처리 중 오류가 발생했습니다.');
        }
    };
    
    switch(action) {
        case 'forceReturn':
            confirmTitle = '강제 반납 확인';
            confirmMessage = `'${item.title}' 물품을 강제로 반납 처리하시겠습니까? 물품 상태가 '대여가능'으로 변경됩니다.`;
            successMessage = '물품이 반납 처리되었습니다.';
            logAction = 'ITEM_FORCED_RETURN';
            logDetails = `물품 강제 반납 처리: ${item.title}`;
            break;
        case 'cancelRequest':
            confirmTitle = '대여 신청 취소 확인';
            confirmMessage = `'${item.title}'에 대한 대여 신청을 취소하시겠습니까?`;
            successMessage = '대여 신청이 취소되었습니다.';
            logAction = 'RENTAL_REQUEST_CANCELLED';
            logDetails = `물품 대여 신청 취소: ${item.title}`;
            break;
        case 'cancelReturn':
             confirmTitle = '반납 신청 취소 확인';
            confirmMessage = `'${item.title}'에 대한 반납 신청을 취소하고 '대여중' 상태로 되돌리시겠습니까?`;
            successMessage = '반납 신청이 취소되었습니다.';
            logAction = 'RETURN_REQUEST_CANCELLED';
            logDetails = `물품 반납 신청 취소: ${item.title}`;
            break;
        case 'directLend':
            const targetOrg = orgs.find(o => o.id === targetOrgId);
            if (rentalDetails?.type === 'short' && !rentalDetails.endDate) {
                return showAlert('입력 오류', '단기대여는 반납일을 지정해야 합니다.');
            }
            const rentalPeriod = rentalDetails?.type === 'short' ? `(${rentalDetails.startDate} ~ ${rentalDetails.endDate})` : '(장기대여)';
            confirmTitle = '즉시 대여 확인';
            confirmMessage = `'${item.title}' 물품을 '${targetOrg?.name}' 기관으로 즉시 ${rentalDetails?.type === 'short' ? '단기' : '장기'}대여 처리하시겠습니까?\n기간: ${rentalPeriod}`;
            successMessage = '물품이 즉시 대여 처리되었습니다.';
            logAction = 'ITEM_DIRECT_LEND';
            logDetails = `물품 즉시 대여: ${item.title} to ${targetOrg?.name} ${rentalPeriod}`;
            break;
    }
    
    showConfirm(confirmTitle, confirmMessage, performAction);
};

  const handleUserManagement = async (targetUser: User, action: 'approve' | 'reject' | 'update') => {
    if (!currentUser || !isAdmin) {
        return showAlert('권한 없음', '사용자를 관리할 권한이 없습니다.');
    }
    const canManage = isSuperAdmin || (currentUser.role === UserRole.ORG_ADMIN && currentUser.organization === targetUser.organization);
    if (!canManage) {
        return showAlert('권한 없음', '이 사용자를 관리할 권한이 없습니다.');
    }

    try {
        if (action === 'approve') {
            if (isSuperAdmin && selectedUserRole === UserRole.SUPER_ADMIN && targetUser.id !== currentUser.id) {
                return showAlert('권한 없음', '자기 자신 외에 최고관리자 권한을 부여할 수 없습니다.');
            }
            if (currentUser.role === UserRole.ORG_ADMIN && selectedUserRole === UserRole.SUPER_ADMIN) {
                return showAlert('권한 없음', '최고관리자 권한을 부여할 수 없습니다.');
            }

            await updateDoc(doc(db, 'users', targetUser.id), { status: 'ACTIVE', role: selectedUserRole });
            await addAuditLog('USER_APPROVED', targetUser.id, `${targetUser.name}(${targetUser.organization}) 가입 승인됨. 권한: ${selectedUserRole}`);
            showAlert('승인 완료', '사용자 가입을 승인했습니다.');
        } else if (action === 'reject') {
            await deleteDoc(doc(db, 'users', targetUser.id));
            await addAuditLog('USER_REJECTED', targetUser.id, `${targetUser.name}(${targetUser.organization}) 가입 반려됨.`);
            showAlert('반려 완료', '사용자 가입을 반려(삭제)했습니다.');
        } else if (action === 'update') {
             if (isSuperAdmin && selectedUserRole === UserRole.SUPER_ADMIN && targetUser.id !== currentUser.id) {
                return showAlert('권한 없음', '자기 자신 외에 최고관리자 권한을 부여할 수 없습니다.');
            }
            if (currentUser.role === UserRole.ORG_ADMIN && selectedUserRole === UserRole.SUPER_ADMIN) {
                return showAlert('권한 없음', '최고관리자 권한을 부여할 수 없습니다.');
            }
            const newOrg = orgs.find(o => o.name === selectedUserOrg);
            if (!newOrg) {
                return showAlert('입력 오류', '유효하지 않은 기관입니다.');
            }
            const updates: any = { role: selectedUserRole };
            let logDetails = `${targetUser.name}의 정보 변경:`;
            let changes: string[] = [];

            if (targetUser.role !== selectedUserRole) {
                changes.push(`권한(${selectedUserRole})`);
            }

            if (targetUser.organization !== selectedUserOrg) {
                updates.organization = selectedUserOrg;
                updates.schoolType = newOrg.type;
                changes.push(`소속(${selectedUserOrg})`);
            }
            
            if (changes.length === 0) {
                setIsAdminUserModalOpen(false);
                setEditingUser(null);
                return;
            }

            logDetails += ' ' + changes.join(', ');

            await updateDoc(doc(db, 'users', targetUser.id), updates);
            await addAuditLog('USER_UPDATED', targetUser.id, logDetails);
            showAlert('수정 완료', '사용자 정보가 수정되었습니다.');
        }
        setIsAdminUserModalOpen(false);
        setEditingUser(null);
    } catch (e) {
        console.error("User management error:", e);
        showAlert("오류", "처리 중 오류가 발생했습니다.");
    }
  };

  const handleReorderOrg = async (orgId: string, direction: 'up' | 'down') => {
    const orgToMove = orgs.find(o => o.id === orgId);
    if (!orgToMove) return;

    // We need to find siblings within the same type, sorted by the current order
    const siblings = orgs.filter(o => o.type === orgToMove.type).sort((a, b) => a.order - b.order);
    const currentIndex = siblings.findIndex(o => o.id === orgId);

    let otherIndex = -1;
    if (direction === 'up' && currentIndex > 0) {
        otherIndex = currentIndex - 1;
    } else if (direction === 'down' && currentIndex < siblings.length - 1) {
        otherIndex = currentIndex + 1;
    }

    if (otherIndex === -1) return; // Cannot move further

    const otherOrg = siblings[otherIndex];

    // Swap the `order` properties
    const tempOrder = orgToMove.order;
    const newOrderForOrgToMove = otherOrg.order;
    const newOrderForOtherOrg = tempOrder;

    try {
        const batch = writeBatch(db);
        const orgToMoveRef = doc(db, 'organizations', orgToMove.id);
        const otherOrgRef = doc(db, 'organizations', otherOrg.id);

        batch.update(orgToMoveRef, { order: newOrderForOrgToMove });
        batch.update(otherOrgRef, { order: newOrderForOtherOrg });
        
        await batch.commit();
        // UI will update automatically via onSnapshot listener which orders by `order`
    } catch (error) {
        console.error("Error reordering organizations:", error);
        showAlert("오류", "순서 변경 중 오류가 발생했습니다.");
    }
  };
  
    const handleExportData = async (collectionName: string) => {
      showConfirm('데이터 내보내기', `${collectionName} 컬렉션의 모든 데이터를 JSON 파일로 내보내시겠습니까?`, async () => {
        try {
            const querySnapshot = await getDocs(collection(db, collectionName));
            const data = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify(data, null, 2))}`;
            const link = document.createElement("a");
            link.href = jsonString;
            link.download = `${collectionName}_${new Date().toISOString().split('T')[0]}.json`;
            link.click();
            showAlert('내보내기 완료', `${collectionName} 데이터 내보내기가 완료되었습니다.`);
        } catch (error) {
            console.error(`Error exporting ${collectionName}:`, error);
            showAlert('오류', `${collectionName} 데이터 내보내기 중 오류가 발생했습니다.`);
        }
      });
    };
    
    const handleRestoreData = async () => {
      if (!restoreFile || !restoreCollection) {
          showAlert('선택 오류', '복구할 파일과 대상 컬렉션을 선택해주세요.');
          return;
      }
  
      showConfirm('데이터 복구', `'${restoreCollection}' 컬렉션을 복구하시겠습니까? 이 작업은 되돌릴 수 없으며, 기존 데이터를 덮어쓸 수 있습니다.`, () => {
        const reader = new FileReader();
        reader.onload = async (event) => {
            try {
                const jsonString = event.target?.result as string;
                const data = JSON.parse(jsonString);
    
                if (!Array.isArray(data)) {
                    throw new Error('JSON 파일은 객체의 배열이어야 합니다.');
                }
    
                const batch = writeBatch(db);
                data.forEach(item => {
                    if (!item.id) {
                        console.warn('Skipping item without ID:', item);
                        return; 
                    }
                    const docRef = doc(db, restoreCollection, item.id);
                    const { id, ...itemData } = item;
                    batch.set(docRef, itemData);
                });
    
                await batch.commit();
                showAlert('복구 완료', `'${restoreCollection}' 데이터 복구가 완료되었습니다.`);
                const fileInput = document.getElementById('restore-file-input') as HTMLInputElement;
                if (fileInput) fileInput.value = '';
                setRestoreFile(null);
            } catch (error) {
                console.error(`Error restoring ${restoreCollection}:`, error);
                showAlert(`복구 오류`, `데이터 복구 중 오류가 발생했습니다: ${error instanceof Error ? error.message : String(error)}`);
            }
        };
        reader.readAsText(restoreFile);
      });
  };
  
    const handleDownloadSample = () => {
        const headers = ["title", "modelName", "category", "description", "catalogNumber", "localCode", "quantity", "storageLocation", "directRentalOrg"];
        const descriptions = [
            "물품명 (필수)", 
            "모델명/규격", 
            "구분 (필수, 등록된 구분명과 일치)", 
            "세부사항", 
            "조달청코드", 
            "자체관리코드", 
            "수량 (필수, 숫자)", 
            "보관위치 (예: 본관 1층 창고)", 
            "즉시 장기대여할 기관명 (비워두면 공유센터 입고)"
        ];
        const sampleData = [
          ["전동 드릴", "BOSCH GSB 18V-55", "공구", "강력한 브러시리스 모터 탑재", "12345-67890", "NAJU-TOOL-001", "1", "본관 1층 창고", ""],
          ["노트북", "LG Gram 16", "가전/디지털", "16인치 고해상도 디스플레이", "GRAM-16-2023", "NAJU-PC-015", "5", "정보실", "나주초등학교"],
        ];
        
        const csvContent = [
            headers.join(','),
            descriptions.map(d => `"${d}"`).join(','),
            ...sampleData.map(row => row.map(cell => `"${cell}"`).join(','))
        ].join('\n');

        const BOM = '\uFEFF';
        const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.setAttribute("href", url);
        link.setAttribute("download", "물품_대량등록_샘플.csv");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleBulkUpload = async () => {
        if (!bulkUploadFile || !currentUser) return;
    
        const reader = new FileReader();
        reader.onload = async (event) => {
            try {
                const csvString = event.target?.result as string;
                const rows = csvString.split('\n').filter(row => row.trim() !== '');
                if (rows.length <= 2) { // Header and description row
                    throw new Error("CSV 파일에 데이터가 없습니다.");
                }

                const headers = rows.shift()?.split(',').map(h => h.trim().replace(/"/g, '')) || [];
                rows.shift(); // Skip description row

                const requiredHeaders = ["title", "category", "quantity"];
                if (!requiredHeaders.every(h => headers.includes(h))) {
                    throw new Error(`CSV 파일에 필수 항목(${requiredHeaders.join(', ')})이 포함되어야 합니다.`);
                }
    
                const now = new Date();
                const todayDateString = now.toISOString().split('T')[0];
                const batch = writeBatch(db);
                let totalItemsCreated = 0;
                let totalItemsRented = 0;
    
                for (const row of rows) {
                    const values = row.split(',').map(v => v.trim().replace(/"/g, ''));
                    const itemData: any = {};
                    headers.forEach((header, i) => {
                        itemData[header] = values[i] || '';
                    });
    
                    const quantityToCreate = parseInt(itemData.quantity, 10) || 1;
                    const directRentalOrgName = itemData.directRentalOrg;
                    const isDirectRental = isSuperAdmin && directRentalOrgName;
    
                    let targetOrg: Organization | undefined;
                    let targetUser: User | undefined;
    
                    if (isDirectRental) {
                        targetOrg = orgs.find(o => o.name === directRentalOrgName);
                        if (targetOrg) {
                            targetUser = users.find(u => u.organization === targetOrg!.name && u.role === UserRole.ORG_ADMIN) || users.find(u => u.organization === targetOrg!.name);
                        } else {
                            console.warn(`Organization '${directRentalOrgName}' not found for row: ${row}. Item will be added to Share Center.`);
                        }
                    }
    
                    for (let i = 0; i < quantityToCreate; i++) {
                        totalItemsCreated++;
                        const itemDocRef = doc(collection(db, 'items'));
    
                        if (isDirectRental && targetOrg) {
                            totalItemsRented++;
                            const newItem: Omit<SharedItem, 'id'> = {
                                ownerId: currentUser.id, ownerName: currentUser.name, title: itemData.title,
                                modelName: itemData.modelName || '', category: itemData.category, description: itemData.description || '',
                                catalogNumber: itemData.catalogNumber || '', localCode: itemData.localCode || '',
                                quantity: 1, storageLocation: itemData.storageLocation || targetOrg.name, imageUrl: '',
                                status: ItemStatus.BORROWED, location: targetOrg.name, ownerOrg: SHARE_CENTER_NAME,
                                createdAt: now.toISOString(),
                            };
                            batch.set(itemDocRef, newItem);
    
                            const ledgerDocRef = doc(collection(db, 'ledger'));
                            const ledgerData: Omit<LedgerEntry, 'id'> = {
                                itemId: itemDocRef.id, itemTitle: itemData.title, borrowerId: targetUser?.id || 'system',
                                borrowerName: targetUser?.name || `${targetOrg.name} 기관`, borrowerOrg: targetOrg.name,
                                targetOrg: targetOrg.name, itemOwnerOrg: SHARE_CENTER_NAME, rentalDate: `${todayDateString} ~ (장기대여)`,
                                quantity: 1, status: 'RENTED', reason: '최고관리자 대량배정', createdAt: serverTimestamp(),
                                processedAt: now.toISOString(), releasedAt: now.toISOString(),
                            };
                            batch.set(ledgerDocRef, ledgerData);
                        } else {
                            const newItem: Omit<SharedItem, 'id'> = {
                                title: itemData.title, modelName: itemData.modelName || '', category: itemData.category,
                                description: itemData.description || '', catalogNumber: itemData.catalogNumber || '',
                                localCode: itemData.localCode || '', quantity: 1,
                                storageLocation: itemData.storageLocation || SHARE_CENTER_NAME, imageUrl: '',
                                status: ItemStatus.AVAILABLE, ownerId: currentUser.id, ownerName: currentUser.name,
                                location: SHARE_CENTER_NAME, ownerOrg: SHARE_CENTER_NAME,
                                createdAt: now.toISOString(),
                            };
                            batch.set(itemDocRef, newItem);
                        }
                    }
                }
    
                await batch.commit();
                let alertMessage = `${totalItemsCreated}개의 물품이 성공적으로 등록되었습니다.`;
                if (totalItemsRented > 0) {
                    alertMessage += `\n그 중 ${totalItemsRented}개가 즉시 대여 처리되었습니다.`;
                }
                showAlert('업로드 완료', alertMessage);
                setIsBulkUploadModalOpen(false);
                setBulkUploadFile(null);
            } catch (error) {
                console.error("Bulk upload error:", error);
                showAlert(`업로드 오류`, `업로드 중 오류가 발생했습니다: ${error instanceof Error ? error.message : String(error)}`);
            }
        };
        reader.readAsText(bulkUploadFile, 'UTF-8');
    };

    const saveCategory = async () => {
        if (!newCategoryInfo.name.trim()) {
          showAlert('입력 오류','구분명을 입력해주세요.');
          return;
        }
        try {
          if (editingCategory) {
            await updateDoc(doc(db, 'categories', editingCategory.id), {
              name: newCategoryInfo.name,
            });
            showAlert('수정 완료', '구분이 수정되었습니다.');
          } else {
            await addDoc(collection(db, 'categories'), {
              name: newCategoryInfo.name,
            });
            showAlert('추가 완료', '새 구분이 추가되었습니다.');
          }
          setIsCategoryModalOpen(false);
          setNewCategoryInfo({ name: '' });
          setEditingCategory(null);
        } catch (error) {
          console.error("Error saving category: ", error);
          showAlert('오류', '저장 중 오류가 발생했습니다.');
        }
      };
      
      const deleteCategory = async (id: string) => {
        const categoryToDelete = categories.find(c => c.id === id);
        if (!categoryToDelete) return;
      
        const itemsWithCategory = items.filter(item => item.category === categoryToDelete.name);
        
        const confirmDelete = () => async () => {
            try {
                await deleteDoc(doc(db, 'categories', id));
                showAlert('삭제 완료', '구분이 삭제되었습니다.');
            } catch (error) {
                console.error("Error deleting category: ", error);
                showAlert('오류', '삭제 중 오류가 발생했습니다.');
            }
        };

        if (itemsWithCategory.length > 0) {
          showConfirm('삭제 확인', `이 구분을 사용하는 물품이 ${itemsWithCategory.length}개 있습니다. 정말 삭제하시겠습니까?`, confirmDelete());
        } else {
          showConfirm('삭제 확인', '정말 이 구분을 삭제하시겠습니까?', confirmDelete());
        }
      };

    const saveOrg = async () => {
        if (!newOrgInfo.name.trim()) {
            showAlert('입력 오류', '기관명을 입력해주세요.');
            return;
        }

        try {
            if (editingOrg) {
                await updateDoc(doc(db, 'organizations', editingOrg.id), {
                    name: newOrgInfo.name,
                    type: newOrgInfo.type,
                });
                showAlert('수정 완료', '기관 정보가 수정되었습니다.');
            } else {
                const newOrder = orgs.length > 0 ? Math.max(...orgs.map(o => o.order)) + 1 : 0;
                await addDoc(collection(db, 'organizations'), {
                    name: newOrgInfo.name,
                    type: newOrgInfo.type,
                    order: newOrder,
                });
                showAlert('추가 완료', '새로운 기관이 추가되었습니다.');
            }
            setIsOrgModalOpen(false);
            setNewOrgInfo({ name: '', type: '초등학교' });
            setEditingOrg(null);
        } catch (error) {
            console.error("Error saving organization: ", error);
            showAlert('오류', '기관 정보 저장 중 오류가 발생했습니다.');
        }
    };

    const deleteOrg = async (orgId: string) => {
        const orgToDelete = orgs.find(o => o.id === orgId);
        if (!orgToDelete) return;

        const usersInOrg = users.filter(user => user.organization === orgToDelete.name);
        if (usersInOrg.length > 0) {
            showAlert('삭제 불가', `'${orgToDelete.name}'에 소속된 사용자가 ${usersInOrg.length}명 있어 삭제할 수 없습니다. 사용자 정보를 먼저 수정해주세요.`);
            return;
        }
        
        showConfirm('기관 삭제', `'${orgToDelete.name}' 기관을 정말 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`, async () => {
            try {
                await deleteDoc(doc(db, 'organizations', orgId));
                showAlert('삭제 완료', '기관이 삭제되었습니다.');
            } catch (error) {
                console.error("Error deleting organization: ", error);
                showAlert('오류', '기관 삭제 중 오류가 발생했습니다.');
            }
        });
    };

  const handleSyncUser = async () => {
    const { uid, name, email, organization, role } = syncUserData;
    if (!uid || !name || !email || !organization) {
        showAlert('입력 오류', '모든 필드를 입력해주세요.');
        return;
    }

    const orgDetails = orgs.find(o => o.name === organization);
    if (!orgDetails) {
        showAlert('입력 오류', '유효하지 않은 기관입니다.');
        return;
    }

    const userExists = users.some(u => u.id === uid);
    if (userExists) {
        showAlert('오류', '해당 UID를 가진 사용자가 이미 데이터베이스에 존재합니다.');
        return;
    }

    try {
        const newUserProfile: User = {
            id: uid,
            name: name,
            email: email,
            organization: organization,
            schoolType: orgDetails.type,
            avatar: `https://picsum.photos/seed/${uid}/100/100`,
            rating: 0,
            role: role,
            status: 'ACTIVE',
            createdAt: new Date().toISOString().split('T')[0],
        };

        await setDoc(doc(db, "users", uid), newUserProfile);
        
        await addAuditLog('USER_SYNCED', uid, `관리자가 사용자를 수동으로 동기화: ${name} (${email})`);
        
        showAlert('동기화 완료', `${name} 사용자가 데이터베이스에 추가되었습니다.`);
        setIsSyncUserModalOpen(false);
        setSyncUserData({ uid: '', name: '', email: '', organization: '', role: UserRole.USER });

    } catch (error) {
        console.error("Error syncing user:", error);
        showAlert('오류', `사용자 동기화 중 오류가 발생했습니다: ${error}`);
    }
  };

  const saveCatalog = async () => {
    if (!newCatalog.title) return showAlert('입력 오류', '물품명을 입력해주세요.');

    try {
        const dataToSave = {
            ...newCatalog,
            imageUrl: newCatalog.image || '',
            createdAt: editingCatalog ? editingCatalog.createdAt : new Date().toISOString(),
        };
        // The 'image' property is for local state only, don't save it to Firestore
        delete (dataToSave as any).image;

        if (editingCatalog) {
            await updateDoc(doc(db, 'catalog', editingCatalog.id), dataToSave);
            showAlert('수정 완료', '코드 정보가 수정되었습니다.');
        } else {
            await addDoc(collection(db, 'catalog'), dataToSave);
            showAlert('등록 완료', '새 코드가 등록되었습니다.');
        }
        setIsCatalogModalOpen(false);
    } catch (error) {
        console.error("Error saving catalog item:", error);
        showAlert('오류', '코드 정보 저장 중 오류가 발생했습니다.');
    }
  };

  const deleteCatalog = (id: string) => {
    showConfirm('코드 삭제', '정말 이 코드를 삭제하시겠습니까?', async () => {
        try {
            await deleteDoc(doc(db, 'catalog', id));
            showAlert('삭제 완료', '코드가 삭제되었습니다.');
        } catch (error) {
            console.error("Error deleting catalog item:", error);
            showAlert('오류', '코드 삭제 중 오류가 발생했습니다.');
        }
    });
  };

  useEffect(() => {
    const checkCode = () => {
        const code = newItem.localCode || newItem.catalogNumber;
        if (code) {
            const match = catalog.find(c => c.localCode === code || c.catalogNumber === code);
            setPendingCatalogUpdate(match || null);
        } else {
            setPendingCatalogUpdate(null);
        }
    };
    checkCode();
  }, [newItem.localCode, newItem.catalogNumber, catalog]);


  const homeGroupedItems = useMemo(() => {
    const groups: Record<string, { representative: SharedItem; availableCount: number; totalCount: number }> = {};
    items.forEach(item => {
      const matchesSearch = item.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            item.description.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = selectedCategory === '전체' || item.category === selectedCategory;
      if (!matchesSearch || !matchesCategory) return;
      
      const key = `${item.title}_${item.modelName || ''}`;
      if (!groups[key]) groups[key] = { representative: item, availableCount: 0, totalCount: 0 };
      groups[key].totalCount += 1;
      if (item.status === ItemStatus.AVAILABLE) groups[key].availableCount += 1;
    });
    return Object.values(groups);
  }, [items, searchQuery, selectedCategory]);

  const currentAvailableItemsForDetail = useMemo(() => {
    if (!isDetailOpen) return [];
    return items.filter(i => 
      (isDetailOpen.modelName && i.modelName === isDetailOpen.modelName) || 
      (!isDetailOpen.modelName && i.title === isDetailOpen.title)
    ).filter(i => i.status === ItemStatus.AVAILABLE);
  }, [items, isDetailOpen]);

  const myApprovalStatus = useMemo(() => ledger.filter(checkApprovalAuthority), [ledger, currentUser]);
  
  const allPendingApprovals = useMemo(() => {
      return ledger.filter(entry =>
          ['PENDING', 'ORG_APPROVED'].includes(entry.status)
      );
  }, [ledger]);
  
  const possibleApprovers = useMemo(() => {
    if (!currentUser) return [];
    return users.filter(u => u.organization === currentUser.organization && u.role?.trim() === UserRole.ORG_ADMIN);
  }, [currentUser, users]);
  
  const pendingUsers = useMemo(() => users.filter(u => u.status === 'PENDING_APPROVAL'), [users]);
  
  const filteredOrgs = useMemo(() => {
    if (!orgSearch) return orgs;
    return orgs.filter(o => o.name.toLowerCase().includes(orgSearch.toLowerCase()));
  }, [orgs, orgSearch]);

  const filteredAdminOrgsForUserEdit = useMemo(() => {
    if (!adminUserOrgSearch) return orgs;
    return orgs.filter(o => o.name.toLowerCase().includes(adminUserOrgSearch.toLowerCase()));
  }, [orgs, adminUserOrgSearch]);
  
  const filteredDirectRentalOrgs = useMemo(() => {
    if (!directRentalOrgSearch) return orgs;
    return orgs.filter(o => o.name.toLowerCase().includes(directRentalOrgSearch.toLowerCase()));
  }, [orgs, directRentalOrgSearch]);
  
  const filteredDirectLendEditOrgs = useMemo(() => {
    if (!directLendEditOrgSearch) return orgs;
    return orgs.filter(o => o.name.toLowerCase().includes(directLendEditOrgSearch.toLowerCase()));
  }, [orgs, directLendEditOrgSearch]);

  const filteredAdminCategories = useMemo(() => {
    if (!adminCategorySearch) return categories;
    return categories.filter(category => 
        category.name.toLowerCase().includes(adminCategorySearch.toLowerCase())
    );
  }, [categories, adminCategorySearch]);

  const filteredAdminOrgs = useMemo(() => {
    if (!adminOrgSearch) return orgs;
    return orgs.filter(org => 
        org.name.toLowerCase().includes(adminOrgSearch.toLowerCase())
    );
  }, [orgs, adminOrgSearch]);

  const orgTree = useMemo(() => {
    const tree: Record<string, Organization[]> = {};
    // Group filtered orgs by type. They will retain their relative order from the `orgs` array.
    filteredAdminOrgs.forEach(org => {
        if (!tree[org.type]) {
            tree[org.type] = [];
        }
        tree[org.type].push(org);
    });
    return tree;
  }, [filteredAdminOrgs]);

  const filteredCatalog = useMemo(() => {
    if (!codeSearch) return catalog;
    const lowerCaseSearch = codeSearch.toLowerCase();
    return catalog.filter(c => 
        c.title.toLowerCase().includes(lowerCaseSearch) ||
        c.localCode?.toLowerCase().includes(lowerCaseSearch) ||
        c.catalogNumber?.toLowerCase().includes(lowerCaseSearch)
    );
  }, [catalog, codeSearch]);

  const filteredSyncUserOrgs = useMemo(() => {
    if (!syncUserOrgSearch) return orgs;
    return orgs.filter(o => o.name.toLowerCase().includes(syncUserOrgSearch.toLowerCase()));
  }, [orgs, syncUserOrgSearch]);

  const userApprovalLogs = useMemo(() => {
      return auditLog.filter(log => 
          log.action.startsWith('USER_')
      );
  }, [auditLog]);

  const openUserModal = (user: User) => {
    setEditingUser(user);
    setSelectedUserRole(user.status === 'PENDING_APPROVAL' ? UserRole.USER : user.role);
    setSelectedUserOrg(user.organization);
    setAdminUserOrgSearch(user.organization);
    setIsAdminUserModalOpen(true);
  };
  
  const filteredAdminUsers = useMemo(() => {
      if (!adminUserSearch) return users.filter(u => u.status !== 'PENDING_APPROVAL');
      return users.filter(u =>
          u.status !== 'PENDING_APPROVAL' &&
          (u.name.toLowerCase().includes(adminUserSearch.toLowerCase()) ||
          u.email.toLowerCase().includes(adminUserSearch.toLowerCase()) ||
          u.organization.toLowerCase().includes(adminUserSearch.toLowerCase()))
      );
  }, [users, adminUserSearch]);

  const userManagementTree = useMemo(() => {
    const usersByOrg: Record<string, User[]> = {};
    filteredAdminUsers.forEach(user => {
        if (!usersByOrg[user.organization]) {
            usersByOrg[user.organization] = [];
        }
        usersByOrg[user.organization].push(user);
    });

    const orgsByType: Record<string, (Organization & { users: User[] })[]> = {};
    orgs.forEach(org => {
        if (usersByOrg[org.name]) {
            if (!orgsByType[org.type]) {
                orgsByType[org.type] = [];
            }
            orgsByType[org.type].push({
                ...org,
                users: usersByOrg[org.name].sort((a, b) => a.name.localeCompare(b.name))
            });
        }
    });
    
    return SCHOOL_TYPES_ORDER.map(type => ({
        type,
        orgs: orgsByType[type]?.sort((a, b) => a.order - b.order) || []
    })).filter(typeNode => typeNode.orgs.length > 0);
  }, [filteredAdminUsers, orgs]);

  useEffect(() => {
    if (adminUserSearch) {
        const nodesToExpand: Record<string, boolean> = {};
        userManagementTree.forEach(typeNode => {
            nodesToExpand[typeNode.type] = true;
            typeNode.orgs.forEach(orgNode => {
                nodesToExpand[orgNode.id] = true;
            });
        });
        setExpandedUserTreeNodes(nodesToExpand);
    } else if (!adminUserSearch) {
        setExpandedUserTreeNodes({ '지원청': true });
    }
  }, [adminUserSearch, userManagementTree]);

  const myQaRooms = useMemo(() => {
      if (!currentUser) return [];
      return qaRooms
        .filter(room => !room.isPrivate || room.members.includes(currentUser.id))
        .sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
  }, [qaRooms, currentUser]);

  const unreadMessagesCount = useMemo(() => {
    if (!currentUser) return 0;
    const userRoomIds = new Set(myQaRooms.map(room => room.id));
    const relevantMessages = qaMessages.filter(msg => userRoomIds.has(msg.roomId));
    const unreadCount = relevantMessages.filter(msg => !msg.readBy?.includes(currentUser.id) && msg.senderId !== currentUser.id).length;
    return unreadCount;
  }, [qaMessages, myQaRooms, currentUser]);

  const myCurrentRentals = useMemo(() => {
    if (!currentUser) return [];
    return ledger.filter(l => l.borrowerId === currentUser.id && l.status === 'RENTED');
  }, [ledger, currentUser]);

  const myRentalHistory = useMemo(() => {
      if (!currentUser) return [];
      const history = ledger.filter(l => l.borrowerId === currentUser.id);
      if (!rentalHistorySearch) return history;
      const lowerCaseSearch = rentalHistorySearch.toLowerCase();
      return history.filter(l => 
          l.itemTitle.toLowerCase().includes(lowerCaseSearch) ||
          l.status.toLowerCase().includes(lowerCaseSearch)
      );
  }, [ledger, currentUser, rentalHistorySearch]);

  const orgRentalStats = useMemo(() => {
    const stats = orgs.map(org => {
        const orgRentals = ledger.filter(l => l.borrowerOrg === org.name && (l.status === 'RENTED' || l.status === 'RETURN_PENDING'));
        const shortTerm = orgRentals.filter(l => !l.rentalDate.includes('장기대여')).length;
        const longTerm = orgRentals.filter(l => l.rentalDate.includes('장기대여')).length;
        return {
            orgName: org.name,
            shortTerm,
            longTerm,
            total: shortTerm + longTerm
        };
    });
    return stats.filter(s => s.total > 0).sort((a, b) => b.total - a.total);
  }, [ledger, orgs]);

  const monthlyRentalStats = useMemo(() => {
    const stats: Record<string, number> = {};
    ledger.forEach(l => {
        if (l.releasedAt) {
            try {
                const date = new Date(l.releasedAt);
                const yearMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
                stats[yearMonth] = (stats[yearMonth] || 0) + 1;
            } catch (e) {
                console.error("Invalid date format in ledger entry:", l.releasedAt);
            }
        }
    });
    return Object.entries(stats).sort(([a], [b]) => a.localeCompare(b));
  }, [ledger]);
  
  const yearlyRentalStats = useMemo(() => {
    const stats: Record<string, number> = {};
    ledger.forEach(l => {
      if (l.releasedAt) {
        try {
          const date = new Date(l.releasedAt);
          const year = date.getFullYear().toString();
          stats[year] = (stats[year] || 0) + 1;
        } catch (e) { console.error("Invalid date in ledger:", l.releasedAt); }
      }
    });
    return Object.entries(stats).sort(([a], [b]) => a.localeCompare(b));
  }, [ledger]);
  
  const orgStatsForSelectedMonth = useMemo(() => {
      if (!selectedMonthForDrilldown) return [];
      const [year, month] = selectedMonthForDrilldown.split('-').map(Number);
      
      const filtered = ledger.filter(l => {
          if (!l.releasedAt) return false;
          const date = new Date(l.releasedAt);
          return date.getFullYear() === year && date.getMonth() + 1 === month;
      });

      const stats: Record<string, { shortTerm: number; longTerm: number }> = {};
      filtered.forEach(l => {
          if (!stats[l.borrowerOrg]) {
              stats[l.borrowerOrg] = { shortTerm: 0, longTerm: 0 };
          }
          if (l.rentalDate.includes('장기대여')) {
              stats[l.borrowerOrg].longTerm += 1;
          } else {
              stats[l.borrowerOrg].shortTerm += 1;
          }
      });

      return Object.entries(stats).map(([orgName, data]) => ({
          orgName,
          ...data,
          total: data.shortTerm + data.longTerm
      })).sort((a, b) => b.total - a.total);
    }, [ledger, selectedMonthForDrilldown]);

  const maxTimeStat = useMemo(() => {
      const stats = timeStatsView === 'monthly' ? monthlyRentalStats : yearlyRentalStats;
      if (stats.length === 0) return 0;
      return Math.max(...stats.map(([, count]) => count));
  }, [monthlyRentalStats, yearlyRentalStats, timeStatsView]);
  
    // --- Badge Counts and New Logic Memos ---
  const expiredRentals = useMemo(() => {
    if (!isSuperAdmin) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0); // Start of today
    return ledger.filter(l => {
        if (l.status !== 'RENTED') return false;
        const returnDate = getReturnDateFromRentalString(l.rentalDate);
        return returnDate ? returnDate < today : false;
    });
  }, [ledger, isSuperAdmin]);

  const pendingReturnApprovals = useMemo(() => ledger.filter(l => l.status === 'RETURN_PENDING' && isSuperAdmin), [ledger, isSuperAdmin]);
  const itemsToDispatch = useMemo(() => ledger.filter(l => l.status === 'APPROVED'), [ledger]);
  const itemsToReceive = useMemo(() => ledger.filter(l => l.status === 'RETURN_APPROVED'), [ledger]);

  const userApprovalCount = useMemo(() => pendingUsers.length, [pendingUsers]);
  const rentalApprovalCount = useMemo(() => allPendingApprovals.length, [allPendingApprovals]);
  const returnApprovalCount = useMemo(() => pendingReturnApprovals.length, [pendingReturnApprovals]);
  const totalApprovalCount = useMemo(() => userApprovalCount + rentalApprovalCount + returnApprovalCount, [userApprovalCount, rentalApprovalCount, returnApprovalCount]);

  const inventoryDispatchCount = useMemo(() => itemsToDispatch.length, [itemsToDispatch]);
  const inventoryReceiptCount = useMemo(() => itemsToReceive.length + expiredRentals.length, [itemsToReceive, expiredRentals]);
  const totalInventoryCount = useMemo(() => inventoryDispatchCount + inventoryReceiptCount, [inventoryDispatchCount, inventoryReceiptCount]);

  const totalAdminTaskCount = useMemo(() => totalApprovalCount + totalInventoryCount, [totalApprovalCount, totalInventoryCount]);
  
  const pendingApprovalCount = useMemo(() => {
    if (!currentUser) return 0;
    return myApprovalStatus.length;
  }, [myApprovalStatus]);
  
  const filteredAdminLedger = useMemo(() => {
    if (!adminLedgerSearch) return ledger;
    const lowerCaseSearch = adminLedgerSearch.toLowerCase();
    return ledger.filter(l => 
        l.itemTitle.toLowerCase().includes(lowerCaseSearch) ||
        l.borrowerName.toLowerCase().includes(lowerCaseSearch) ||
        l.borrowerOrg.toLowerCase().includes(lowerCaseSearch) ||
        l.status.toLowerCase().includes(lowerCaseSearch)
    );
  }, [ledger, adminLedgerSearch]);

  const paginatedAdminLedger = useMemo(() => {
      return filteredAdminLedger.slice(
          (adminLedgerPage - 1) * ITEMS_PER_PAGE,
          adminLedgerPage * ITEMS_PER_PAGE
      );
  }, [filteredAdminLedger, adminLedgerPage]);
  
  const approvalHistoryRecords = useMemo(() => {
      const relevantActions = ['USER_APPROVED', 'USER_REJECTED', 'RENTAL_ORG_APPROVED', 'RENTAL_FINAL_APPROVED', 'RENTAL_REJECTED', 'RETURN_REQUEST_APPROVED', 'RETURN_REQUEST_REJECTED'];
      let records = auditLog.filter(log => relevantActions.includes(log.action));
      if (approvalHistorySearch) {
          const lowerCaseSearch = approvalHistorySearch.toLowerCase();
          records = records.filter(log => 
              log.actorName.toLowerCase().includes(lowerCaseSearch) ||
              log.action.toLowerCase().includes(lowerCaseSearch) ||
              log.details.toLowerCase().includes(lowerCaseSearch)
          );
      }
      return records;
  }, [auditLog, approvalHistorySearch]);

  const paginatedApprovalHistory = useMemo(() => {
      return approvalHistoryRecords.slice((approvalHistoryPage - 1) * ITEMS_PER_PAGE, approvalHistoryPage * ITEMS_PER_PAGE);
  }, [approvalHistoryRecords, approvalHistoryPage]);

  const dispatchHistory = useMemo(() => {
      let records = ledger.filter(l => l.releasedAt);
      if(dispatchHistorySearch) {
          const lower = dispatchHistorySearch.toLowerCase();
          records = records.filter(l => l.itemTitle.toLowerCase().includes(lower) || l.borrowerName.toLowerCase().includes(lower) || l.borrowerOrg.toLowerCase().includes(lower));
      }
      return records;
  }, [ledger, dispatchHistorySearch]);

  const paginatedDispatchHistory = useMemo(() => {
      return dispatchHistory.slice((dispatchHistoryPage - 1) * ITEMS_PER_PAGE, dispatchHistoryPage * ITEMS_PER_PAGE);
  }, [dispatchHistory, dispatchHistoryPage]);
  
  const receiptHistory = useMemo(() => {
      let records = ledger.filter(l => l.receivedAt);
       if(receiptHistorySearch) {
          const lower = receiptHistorySearch.toLowerCase();
          records = records.filter(l => l.itemTitle.toLowerCase().includes(lower) || l.borrowerName.toLowerCase().includes(lower) || l.borrowerOrg.toLowerCase().includes(lower));
      }
      return records;
  }, [ledger, receiptHistorySearch]);

  const paginatedReceiptHistory = useMemo(() => {
      return receiptHistory.slice((receiptHistoryPage - 1) * ITEMS_PER_PAGE, receiptHistoryPage * ITEMS_PER_PAGE);
  }, [receiptHistory, receiptHistoryPage]);


  const handleCreateRoom = async () => {
    if (!currentUser || !newRoomData.title || newRoomData.invitedUserIds.length === 0) {
      showAlert('입력 오류', '대화방 이름과 초대할 사용자를 1명 이상 선택해주세요.');
      return;
    }
    try {
      const newRoom: Omit<QARoom, 'id'> = {
        title: newRoomData.title,
        creatorId: currentUser.id,
        creatorName: currentUser.name,
        updatedAt: serverTimestamp(),
        status: 'OPEN',
        members: [...new Set([currentUser.id, ...newRoomData.invitedUserIds])],
        isPrivate: true,
        lastMessage: '대화방이 개설되었습니다.',
      };
      const docRef = await addDoc(collection(db, 'qaRooms'), newRoom);
      setIsCreateRoomModalOpen(false);
      setNewRoomData({ title: '', invitedUserIds: [] });
      setSelectedRoomId(docRef.id); // Enter the new room immediately
    } catch (error) {
      console.error("Error creating room:", error);
      showAlert('오류', '대화방 생성에 실패했습니다.');
    }
  };

  const handleSendMessage = async () => {
    if ((!qaInput.trim() && !qaFile) || !currentUser || !selectedRoomId) return;
    
    setIsFileUploading(true);
    
    const messagesCol = collection(db, `qaRooms/${selectedRoomId}/messages`);
    const roomRef = doc(db, 'qaRooms', selectedRoomId);

    let fileData: QAMessage['file'] | undefined = undefined;

    if (qaFile) {
        try {
            const storageRef = ref(storage, `qa_files/${selectedRoomId}/${Date.now()}_${qaFile.name}`);
            const snapshot = await uploadBytes(storageRef, qaFile);
            const downloadURL = await getDownloadURL(snapshot.ref);
            fileData = {
                name: qaFile.name,
                type: qaFile.type,
                url: downloadURL,
            };
        } catch (e) {
            console.error("File upload failed", e);
            showAlert('오류', '파일 업로드에 실패했습니다.');
            setIsFileUploading(false);
            return;
        }
    }

    const messageText = qaInput.trim() || (fileData ? fileData.name : '');

    const newMessage: Omit<QAMessage, 'id'> = {
      roomId: selectedRoomId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      text: messageText,
      file: fileData,
      readBy: [currentUser.id],
      timestamp: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);
      const messageDocRef = doc(messagesCol);
      batch.set(messageDocRef, newMessage);
      batch.update(roomRef, { lastMessage: messageText, updatedAt: serverTimestamp() });
      await batch.commit();

      setQaInput('');
      setQaFile(null);
      setShowEmojiPicker(false);
      if(qaFileInputRef.current) qaFileInputRef.current.value = "";
      scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
    } catch (error) {
      console.error("Error sending message:", error);
      showAlert('오류', '메시지 전송에 실패했습니다.');
    } finally {
        setIsFileUploading(false);
    }
  };
  
    const handleDeleteRoom = async (roomId: string) => {
        const roomToDelete = qaRooms.find(r => r.id === roomId);
        if (!currentUser || !roomToDelete || roomToDelete.creatorId !== currentUser.id) {
            return showAlert('권한 없음', '대화방을 삭제할 권한이 없습니다.');
        }

        showConfirm('대화방 삭제', '정말 이 대화방을 삭제하시겠습니까? 모든 대화 내용이 영구적으로 사라집니다.', async () => {
            try {
                // Delete all messages in the subcollection
                const messagesQuery = query(collection(db, `qaRooms/${roomId}/messages`));
                const messagesSnapshot = await getDocs(messagesQuery);
                const batch = writeBatch(db);
                messagesSnapshot.forEach(doc => {
                    batch.delete(doc.ref);
                });
                // Delete the room document itself
                const roomRef = doc(db, 'qaRooms', roomId);
                batch.delete(roomRef);
                await batch.commit();
                
                setSelectedRoomId(null);
                showAlert('삭제 완료', '대화방이 삭제되었습니다.');
            } catch (error) {
                console.error("Error deleting room:", error);
                showAlert('삭제 오류', '대화방 삭제 중 오류가 발생했습니다.');
            }
        });
    };
    
    const handleLeaveRoom = async () => {
        if (!currentUser || !selectedRoomId) return;
        const room = qaRooms.find(r => r.id === selectedRoomId);
        if (!room) return;
        
        const isOwner = room.creatorId === currentUser.id;

        if (isOwner) {
            if (room.members.length > 1) {
                // Owner needs to transfer ownership
                setNewOwnerId('');
                setIsTransferOwnerModalOpen(true);
            } else {
                // Owner is the last one, so delete the room
                handleDeleteRoom(selectedRoomId);
            }
        } else {
            // Normal member leaving
            showConfirm('대화방 나가기', '정말 이 대화방에서 나가시겠습니까?', async () => {
                await updateDoc(doc(db, 'qaRooms', selectedRoomId), {
                    members: arrayRemove(currentUser.id)
                });
                setSelectedRoomId(null);
            });
        }
    };
    
    const handleTransferOwnershipAndLeave = async () => {
        if (!currentUser || !selectedRoomId || !newOwnerId) {
            return showAlert('오류', '새로운 방장을 선택해야 합니다.');
        }
        
        const newOwner = users.find(u => u.id === newOwnerId);
        if (!newOwner) return;

        try {
            await updateDoc(doc(db, 'qaRooms', selectedRoomId), {
                creatorId: newOwner.id,
                creatorName: newOwner.name,
                members: arrayRemove(currentUser.id)
            });
            setIsTransferOwnerModalOpen(false);
            setSelectedRoomId(null);
            showAlert('처리 완료', `${newOwner.name}님에게 방장 권한을 넘기고 대화방을 나왔습니다.`);
        } catch(error) {
            console.error('Error transferring ownership', error);
            showAlert('오류', '처리 중 오류가 발생했습니다.');
        }
    };

  useEffect(() => {
    if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [qaMessages, selectedRoomId]);
  
  const paginatedAdminItems = useMemo(() => filteredAdminItems.slice((adminItemsPage - 1) * ITEMS_PER_PAGE, adminItemsPage * ITEMS_PER_PAGE), [filteredAdminItems, adminItemsPage]);
  const paginatedAdminCodes = useMemo(() => filteredCatalog.slice((adminCodesPage - 1) * ITEMS_PER_PAGE, adminCodesPage * ITEMS_PER_PAGE), [filteredCatalog, adminCodesPage]);
  
  const currentPageItemIds = useMemo(() => paginatedAdminItems.map(item => item.id), [paginatedAdminItems]);
  const isCurrentPageAllSelected = useMemo(() => currentPageItemIds.length > 0 && currentPageItemIds.every(id => selectedItemsForDelete.includes(id)), [currentPageItemIds, selectedItemsForDelete]);
  const isCurrentPagePartiallySelected = useMemo(() => currentPageItemIds.some(id => selectedItemsForDelete.includes(id)) && !isCurrentPageAllSelected, [currentPageItemIds, selectedItemsForDelete, isCurrentPageAllSelected]);

  const mainStyle: React.CSSProperties = {
    backgroundColor: !backgroundImage ? backgroundColor : 'transparent',
    transition: 'all 0.3s ease-in-out',
  };
  if (backgroundImage) {
    mainStyle.backgroundImage = `url(${backgroundImage})`;
    mainStyle.backgroundSize = 'cover';
    mainStyle.backgroundPosition = 'center';
    mainStyle.backgroundAttachment = 'fixed';
  }

  return (
    <div style={mainStyle} className={`min-h-screen max-w-lg mx-auto shadow-xl relative ${authState === 'app' ? 'pb-20' : ''}`}>
      {authState === 'login' ? (
        <div className="min-h-screen flex flex-col justify-center items-center p-6 bg-slate-50 text-black">
          <div className="w-full max-w-sm bg-white p-8 rounded-3xl shadow-xl border">
            <div className="flex flex-col items-center mb-8">
              <div className="w-16 h-16 bg-emerald-500 rounded-2xl flex items-center justify-center text-white text-3xl font-black mb-4 shadow-lg">나</div>
              <h1 className="text-xl font-bold text-slate-800 text-center leading-tight">나주교육지원청<br/>교육물품 공유시스템</h1>
            </div>
            <form onSubmit={handleLogin} className="space-y-4 font-bold">
              <input type="text" placeholder="아이디" className="w-full px-4 py-3 bg-slate-50 border rounded-xl outline-none font-bold" value={loginUsername} onChange={(e) => setLoginUsername(e.target.value)} />
              <input type="password" required placeholder="비밀번호" className="w-full px-4 py-3 bg-slate-50 border rounded-xl outline-none font-bold" value={loginPw} onChange={(e) => setLoginPw(e.target.value)} />
              <button type="submit" disabled={authLoading} className="w-full bg-emerald-500 text-white font-bold py-3.5 rounded-xl shadow-lg hover:bg-emerald-600 transition-all active:scale-95 disabled:bg-emerald-300 disabled:cursor-wait">
                {authLoading ? '로그인 중...' : '로그인'}
              </button>
              <button type="button" onClick={handleOpenRegisterModal} className="w-full bg-slate-100 text-slate-600 font-bold py-3.5 rounded-xl border hover:bg-slate-200 transition-all active:scale-95">회원가입</button>
            </form>
            {authError && <p className="text-red-500 text-xs mt-4 text-center font-semibold">{authError}</p>}
             <div className="text-center mt-4">
              <button onClick={handleOpenPasswordResetModal} className="text-xs text-slate-500 hover:text-emerald-600 hover:underline">비밀번호를 잊으셨나요?</button>
            </div>
          </div>
        </div>
      ) : currentUser && (currentUser.status === 'PENDING_APPROVAL' || currentUser.role === UserRole.UNAPPROVED) ? (
        <div className="min-h-screen flex flex-col justify-center items-center p-6 bg-slate-50 text-black">
            <div className="w-full max-w-sm bg-white p-8 rounded-3xl shadow-xl border text-center">
                <div className="w-12 h-12 bg-yellow-100 text-yellow-500 rounded-full mx-auto flex items-center justify-center mb-4">
                    <FileClock size={24}/>
                </div>
                <h1 className="text-xl font-bold text-slate-800 mb-2">승인 대기 중</h1>
                <p className="text-sm text-slate-600 mb-6">
                    안녕하세요, <span className="font-bold">{currentUser.name}</span>님. 회원가입 신청이 완료되었습니다.
                    <br/><br/>
                    시스템을 사용하시려면 소속 기관 관리자의 승인이 필요합니다.
                </p>
                <button 
                    onClick={handleLogout} 
                    className="w-full bg-emerald-500 text-white font-bold py-3.5 rounded-xl shadow-lg hover:bg-emerald-600 transition-all active:scale-95"
                >
                    로그아웃
                </button>
            </div>
        </div>
      ) : (
        <>
          <header className="sticky top-0 z-40 bg-white border-b px-4 py-3 flex items-center justify-between text-black">
            <div className="flex items-center gap-2 overflow-hidden">
               {isDbConnected && <span title="Firebase Connected" className="w-2 h-2 rounded-full bg-green-400 shrink-0"></span>}
              <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0">나</div>
              <h1 className="text-sm font-bold truncate">나주교육지원청 교육물품 공유시스템</h1>
            </div>
            <button onClick={handleLogout} className="p-2 hover:bg-red-50 rounded-full text-red-400 shrink-0"><LogIn className="w-5 h-5 rotate-180" /></button>
          </header>

          {activeTab === 'home' && (
            <main className="p-3 space-y-3 font-bold text-black">
               <section className="bg-emerald-50 p-4 rounded-[20px] text-emerald-900 shadow-sm border border-emerald-100 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-black">안녕하세요, {currentUser?.name}님!</h2>
                    <p className="text-[9px] opacity-70">교육물품을 자유롭게 대여하세요.</p>
                  </div>
                  <Package className="text-emerald-200 w-8 h-8" />
               </section>

               <div className="space-y-3 sticky top-[56px] bg-white z-30 pb-3">
                 <div className="relative">
                    <input type="text" placeholder="물품명, 장소 검색..." className="w-full pl-8 pr-3 py-2.5 bg-slate-50 border-none rounded-xl text-[10px] outline-none font-bold shadow-inner focus:ring-1 focus:ring-emerald-500/20" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
                    <Search className="absolute left-2.5 top-3 w-3 h-3 text-slate-400" />
                 </div>
                 
                 <div className="bg-white p-2 rounded-xl border">
                    <div className="flex items-center overflow-x-auto gap-2 no-scrollbar whitespace-nowrap">
                      <button onClick={() => setSelectedCategory('전체')} className={`shrink-0 px-4 py-2 rounded-full text-[10px] font-black border transition-all shadow-sm ${selectedCategory === '전체' ? 'bg-emerald-500 text-white border-emerald-600' : 'bg-white text-slate-500 border-slate-100 hover:bg-slate-50'}`}>전체</button>
                      {categories.map(cat => (
                        <button 
                          key={cat.id} 
                          onClick={() => setSelectedCategory(cat.name)} 
                          className={`shrink-0 px-4 py-2 rounded-full text-[10px] font-black border transition-all shadow-sm ${selectedCategory === cat.name ? 'bg-emerald-500 text-white border-emerald-600' : 'bg-white text-slate-500 border-slate-100 hover:bg-slate-50'}`}
                        >
                          {cat.name}
                        </button>
                      ))}
                    </div>
                 </div>
               </div>

               <div className="grid grid-cols-4 gap-2 pb-20">
                  {homeGroupedItems.map(({ representative: item, availableCount, totalCount }) => (
                    <div key={item.id} className="border border-slate-50 rounded-[12px] overflow-hidden shadow-sm bg-white group cursor-pointer active:scale-95 transition-all" onClick={() => setIsDetailOpen(item)}>
                      <div className="relative aspect-square overflow-hidden bg-slate-100">
                        {item.imageUrl ? <img src={item.imageUrl} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" /> : <div className="w-full h-full bg-emerald-50"></div>}
                        <div className={`absolute top-1 left-1 px-1 py-0.5 rounded text-[6px] font-black backdrop-blur-md bg-white/90 shadow-sm text-black`}>{availableCount}/{totalCount}</div>
                      </div>
                      <div className="p-1.5">
                        <h3 className="text-[8px] font-black truncate text-black leading-tight">{item.title}</h3>
                        {item.modelName && <p className="text-[6px] text-emerald-600 truncate mt-0.5 font-bold">{item.modelName}</p>}
                      </div>
                    </div>
                  ))}
               </div>
            </main>
          )}

          {activeTab === 'qa' && currentUser && (
            <main className="flex flex-col h-[calc(100vh-120px)] font-bold text-black bg-slate-50">
              {!selectedRoomId ? (
                <div className="p-3">
                  <div className="flex justify-between items-center mb-4">
                    <h2 className="text-xl font-bold">대화</h2>
                    <button 
                      onClick={() => { 
                        setNewRoomData({ title: '', invitedUserIds: [] }); 
                        setInviteSearchQuery(''); 
                        setIsCreateRoomModalOpen(true); 
                      }} 
                      className="flex items-center gap-2 bg-emerald-500 text-white px-3 py-2 text-xs rounded-lg font-bold"
                    >
                      <Plus size={16}/> 새 대화
                    </button>
                  </div>
                  <div className="space-y-2">
                    {myQaRooms.map(room => (
                      <div key={room.id} onClick={() => setSelectedRoomId(room.id)} className="bg-white p-3 rounded-lg shadow-sm cursor-pointer hover:bg-emerald-50 transition-colors">
                        <div className="flex justify-between items-start">
                          <h3 className="font-bold text-sm">{room.title}</h3>
                          {!room.isPrivate && <span className="text-xs bg-sky-100 text-sky-700 font-bold px-2 py-0.5 rounded-full">공개</span>}
                        </div>
                        <p className="text-xs text-slate-500 mt-1 truncate">{room.lastMessage || '메시지 없음'}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (() => {
                const selectedRoom = qaRooms.find(r => r.id === selectedRoomId);
                const currentMessages = qaMessages.filter(m => m.roomId === selectedRoomId);
                if (!selectedRoom) return null;
                 const isOwner = currentUser.id === selectedRoom.creatorId;

                return (
                  <div className="flex flex-col h-full">
                    <div className="flex items-center p-3 border-b bg-white flex-shrink-0">
                      <button onClick={() => setSelectedRoomId(null)} className="p-2 -ml-2"><ArrowLeft size={20}/></button>
                      <h3 className="font-bold ml-2 truncate flex-1">{selectedRoom.title}</h3>
                      {selectedRoom.isPrivate && (
                        <div className="relative">
                            <button onClick={() => setIsChatMenuOpen(p => !p)} className="p-2 text-slate-500"><MoreVertical size={20}/></button>
                             {isChatMenuOpen && (
                                <div className="absolute top-full right-0 mt-2 w-48 bg-white rounded-md shadow-lg z-10 border">
                                    <button onClick={() => { setIsInviteModalOpen(true); setIsChatMenuOpen(false); setInviteSearchQuery(''); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 flex items-center gap-2"><UserPlus size={16}/> 참여자 초대</button>
                                    <button onClick={() => { handleLeaveRoom(); setIsChatMenuOpen(false); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-100 flex items-center gap-2"><LogOut size={16}/> 대화방 나가기</button>
                                    {isOwner && <button onClick={() => { handleDeleteRoom(selectedRoom.id); setIsChatMenuOpen(false); }} className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"><Trash2 size={16}/> 대화방 삭제</button>}
                                </div>
                            )}
                        </div>
                      )}
                    </div>

                    <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
                      {currentMessages.map(msg => {
                        const isMe = msg.senderId === currentUser.id;
                        const readCount = selectedRoom.isPrivate ? (msg.readBy?.length || 0) - 1 : 0;
                        const sender = users.find(u => u.id === msg.senderId);

                        return (
                          <div key={msg.id} className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
                            {!isMe && sender && <img src={sender.avatar} className="w-8 h-8 rounded-full" alt={sender.name}/>}
                            <div className={`flex items-end gap-2 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                              <div className={`max-w-xs md:max-w-md p-3 rounded-2xl ${isMe ? 'bg-emerald-500 text-white rounded-br-none' : 'bg-white rounded-bl-none'}`}>
                                {!isMe && <p className="text-xs font-bold text-emerald-600 mb-1">{msg.senderName}</p>}
                                <p className="text-sm" style={{ wordBreak: 'break-word' }}>{msg.text}</p>
                                {msg.file && (
                                    <a href={msg.file.url} target="_blank" rel="noopener noreferrer" 
                                    className={`flex items-center gap-2 mt-2 p-2 rounded-lg hover:bg-opacity-80 transition-colors ${isMe ? 'bg-emerald-600' : 'bg-slate-100'}`}>
                                        <Paperclip size={16} className={isMe ? 'text-white' : 'text-slate-600'} />
                                        <span className={`text-sm font-semibold truncate ${isMe ? 'text-white' : 'text-slate-800'}`}>{msg.file.name}</span>
                                    </a>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-400 flex-shrink-0">
                                {isMe && selectedRoom.isPrivate && readCount > 0 && <span className="mr-1 text-yellow-500 font-bold">{selectedRoom.members.length - 1 - readCount}</span>}
                                {msg.timestamp && new Date(msg.timestamp.toDate()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    
                    {qaFile && (
                        <div className="p-2 border-t bg-white text-xs flex items-center justify-between">
                            <div className="flex items-center gap-2 text-slate-600 overflow-hidden">
                                <Paperclip size={14} className="flex-shrink-0"/>
                                <span className="font-semibold truncate">{qaFile.name}</span>
                            </div>
                            <button onClick={() => {setQaFile(null); if(qaFileInputRef.current) qaFileInputRef.current.value = "";}}><X size={16}/></button>
                        </div>
                    )}
                    <div className="p-2 border-t bg-white relative">
                      {showEmojiPicker && (
                        <div className="absolute bottom-full left-0 w-full bg-white p-2 grid grid-cols-9 gap-1 border rounded-t-lg shadow-lg">
                          {EMOJIS.map(emoji => (
                            <button key={emoji} onClick={() => setQaInput(prev => prev + emoji)} className="p-2 rounded-lg hover:bg-slate-100 text-xl">
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <input type="file" ref={qaFileInputRef} onChange={e => setQaFile(e.target.files ? e.target.files[0] : null)} className="hidden" />
                        <button onClick={() => qaFileInputRef.current?.click()} className="p-2 text-slate-500 hover:text-emerald-500"><Paperclip size={20}/></button>
                        <button onClick={() => setShowEmojiPicker(p => !p)} className="p-2 text-slate-500 hover:text-emerald-500"><Smile size={20}/></button>
                        <input
                          type="text"
                          placeholder="메시지 입력..."
                          className="w-full px-4 py-2 bg-slate-100 border-none rounded-full text-sm outline-none"
                          value={qaInput}
                          onChange={e => setQaInput(e.target.value)}
                          onKeyPress={e => e.key === 'Enter' && !isFileUploading && handleSendMessage()}
                        />
                        <button onClick={handleSendMessage} disabled={isFileUploading} className="bg-emerald-500 text-white p-2.5 rounded-full disabled:bg-slate-400">
                           {isFileUploading ? <Loader2 size={18} className="animate-spin"/> : <Send size={18}/>}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </main>
          )}
          
          {activeTab === 'my' && currentUser && (
            <main className="p-3 font-bold text-black bg-slate-50 min-h-screen pb-20">
                <div className="flex items-center justify-around bg-slate-200 rounded-full p-1 mb-4">
                    <button onClick={() => setMySubTab('current')} className={`w-full py-2 text-xs rounded-full ${mySubTab === 'current' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>현재 대여</button>
                    <button onClick={() => setMySubTab('history')} className={`w-full py-2 text-xs rounded-full ${mySubTab === 'history' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>신청 기록</button>
                    {isAdmin && <button onClick={() => setMySubTab('approvals')} className={`w-full py-2 text-xs rounded-full relative ${mySubTab === 'approvals' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>
                        승인 관리
                        {pendingApprovalCount > 0 && <span className="absolute top-0 right-2 w-4 h-4 bg-red-500 text-white text-[10px] rounded-full flex items-center justify-center">{pendingApprovalCount}</span>}
                    </button>}
                </div>

                {mySubTab === 'current' && (
                    <div>
                        <h3 className="text-lg font-bold mb-2">현재 대여 중인 물품</h3>
                        {myCurrentRentals.length > 0 ? (
                            <div className="space-y-2">
                                {myCurrentRentals.map(entry => (
                                    <div key={entry.id} className="bg-white p-3 rounded-lg shadow-sm">
                                        <p className="font-bold">{entry.itemTitle}</p>
                                        <p className="text-xs text-slate-500">대여기간: {entry.rentalDate}</p>
                                        <button onClick={() => handleReturnItem(entry.itemId)} className="mt-2 bg-emerald-500 text-white text-xs px-3 py-1.5 rounded-md w-full">반납 신청</button>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-sm text-center text-slate-500 py-8">현재 대여 중인 물품이 없습니다.</p>
                        )}
                    </div>
                )}
                {mySubTab === 'history' && (
                    <div>
                        <h3 className="text-lg font-bold mb-2">대여 신청 기록</h3>
                        <input type="text" placeholder="물품명 또는 상태로 검색..." value={rentalHistorySearch} onChange={e => setRentalHistorySearch(e.target.value)} className="w-full p-2 mb-4 border rounded-md"/>
                        <div className="space-y-2">
                            {myRentalHistory.map(entry => (
                                <div key={entry.id} className="bg-white p-3 rounded-lg shadow-sm">
                                    <p className="font-bold">{entry.itemTitle}</p>
                                    <p className="text-xs text-slate-500">신청일: {entry.createdAt.toDate().toLocaleDateString()}</p>
                                    <p className={`mt-1 text-xs font-bold px-2 py-1 inline-block rounded-full ${
                                        entry.status === 'RENTED' || entry.status === 'RETURNED' ? 'bg-green-100 text-green-800' :
                                        entry.status === 'REJECTED' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'
                                    }`}>{entry.status}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
                {mySubTab === 'approvals' && isAdmin && (
                     <div>
                        <h3 className="text-lg font-bold mb-2">승인 관리</h3>
                        {myApprovalStatus.length > 0 ? (
                            <div className="space-y-2">
                                {myApprovalStatus.map(entry => (
                                    <div key={entry.id} className="bg-white p-3 rounded-lg shadow-sm border">
                                        <p className="text-xs text-slate-500">{entry.itemTitle}</p>
                                        <p className="font-bold">{entry.borrowerName} ({entry.borrowerOrg})</p>
                                        <div className="flex justify-between items-center mt-2">
                                            <span className={`text-xs font-bold px-2 py-1 rounded-full ${
                                                entry.status === 'PENDING' ? 'bg-yellow-100 text-yellow-800' :
                                                'bg-blue-100 text-blue-800'
                                            }`}>
                                                {
                                                    {
                                                        'PENDING': '기관 승인 대기',
                                                        'ORG_APPROVED': '최종 승인 대기',
                                                        'RETURN_PENDING': '반납 승인 대기',
                                                    }[entry.status]
                                                }
                                            </span>
                                            <div className="flex gap-2">
                                                <button onClick={() => entry.status === 'RETURN_PENDING' ? handleReturnRequestAction(entry, 'approve') : handleApproval(entry)} className="bg-emerald-500 text-white text-xs px-3 py-1 rounded-md">승인</button>
                                                <button onClick={() => entry.status === 'RETURN_PENDING' ? handleReturnRequestAction(entry, 'reject') : handleRejection(entry)} className="bg-red-500 text-white text-xs px-3 py-1 rounded-md">반려</button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-sm text-slate-500 text-center py-4">대기 중인 승인 요청이 없습니다.</p>
                        )}
                    </div>
                )}
            </main>
          )}

          {activeTab === 'admin' && (
            <main className="p-3 font-bold text-black bg-slate-50 min-h-screen pb-20">
                <div className="flex flex-wrap gap-2 pb-3 sticky top-[56px] bg-slate-50 z-20">
                    {isSuperAdmin && (
                        <AdminMenuBtn active={adminSubMenu === 'items'} onClick={() => setAdminSubMenu('items')} label="물품 관리" icon={<Package size={14}/>} />
                    )}
                    <AdminMenuBtn active={adminSubMenu === 'users'} onClick={() => setAdminSubMenu('users')} label="사용자 관리" icon={<Users size={14}/>} badge={userApprovalCount} />
                    {isSuperAdmin && (
                        <>
                            <AdminMenuBtn active={adminSubMenu === 'orgs'} onClick={() => setAdminSubMenu('orgs')} label="기관 관리" icon={<Building2 size={14}/>} />
                            <AdminMenuBtn active={adminSubMenu === 'categories'} onClick={() => setAdminSubMenu('categories')} label="구분 관리" icon={<ListTree size={14}/>} />
                            <AdminMenuBtn active={adminSubMenu === 'codes'} onClick={() => setAdminSubMenu('codes')} label="코드 관리" icon={<Layers size={14}/>} />
                        </>
                    )}
                    <AdminMenuBtn active={adminSubMenu === 'approvals'} onClick={() => setAdminSubMenu('approvals')} label="승인 관리" icon={<CheckSquare size={14}/>} badge={totalApprovalCount} />
                    {isSuperAdmin && (
                         <AdminMenuBtn active={adminSubMenu === 'inventory'} onClick={() => setAdminSubMenu('inventory')} label="입/출고 관리" icon={<Truck size={14}/>} badge={totalInventoryCount} />
                    )}
                    <AdminMenuBtn active={adminSubMenu === 'ledgers'} onClick={() => setAdminSubMenu('ledgers')} label="대여 관리" icon={<ClipboardList size={14}/>} />
                    {isSuperAdmin && (
                        <AdminMenuBtn active={adminSubMenu === 'backup'} onClick={() => setAdminSubMenu('backup')} label="백업 및 복구" icon={<Database size={14}/>} />
                    )}
                </div>
                
                <div className="mt-4">
                     {adminSubMenu === 'items' && (
                        <div>
                            <h3 className="text-lg font-bold mb-2 flex items-center gap-2"><Package size={20}/> 물품 관리</h3>
                            <div className="flex flex-col sm:flex-row justify-between items-center mb-4 gap-2">
                                <input type="text" placeholder="물품 검색 (물품명, 모델명, 코드)" value={adminItemSearch} onChange={e => {setAdminItemSearch(e.target.value); setAdminItemsPage(1);}} className="w-full p-2 border rounded-md text-sm"/>
                                <div className='flex gap-2 w-full sm:w-auto'>
                                <button onClick={() => { setEditingItem(null); setNewItem({ title: '', modelName: '', description: '', category: '기타', image: null, quantity: 1, localCode: '', catalogNumber: '', storageLocation: '' }); setDirectRentalOrgId(''); setDirectRentalOrgSearch(''); setIsModalOpen(true); }} className="w-full flex-1 justify-center whitespace-nowrap bg-emerald-500 text-white px-4 py-2 text-sm rounded-md flex items-center gap-2"><Plus size={16}/>물품 추가</button>
                                <button onClick={() => setIsBulkUploadModalOpen(true)} className="w-full flex-1 justify-center whitespace-nowrap bg-sky-500 text-white px-4 py-2 text-sm rounded-md flex items-center gap-2"><Upload size={16}/>대량 등록</button>
                                </div>
                            </div>
                            
                            <div className={`transition-all duration-300 ease-in-out overflow-hidden ${selectedItemsForDelete.length > 0 ? 'max-h-40 opacity-100' : 'max-h-0 opacity-0'}`}>
                                <div className="flex items-center justify-between bg-emerald-50 p-2 rounded-lg mb-4 border border-emerald-200">
                                    <div className="flex items-center">
                                        <input 
                                            type="checkbox"
                                            className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                                            onChange={toggleSelectAll}
                                            checked={isCurrentPageAllSelected}
                                            ref={el => { if (el) el.indeterminate = isCurrentPagePartiallySelected; }}
                                        />
                                        <label className="ml-3 text-sm font-bold text-emerald-800">
                                            현재 페이지 선택 ({selectedItemsForDelete.length} / {filteredAdminItems.length} 총 선택)
                                        </label>
                                    </div>
                                    <button 
                                        onClick={handleBulkDelete} 
                                        className="bg-red-500 text-white px-3 py-1 text-xs rounded-md flex items-center gap-1 hover:bg-red-600 transition-colors"
                                    >
                                        <Trash2 size={14}/>
                                        선택 삭제
                                    </button>
                                </div>
                            </div>

                            <div className="space-y-2">
                                {paginatedAdminItems.map(item => (
                                <div key={item.id} className="bg-white p-3 rounded-lg shadow-sm flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-3 flex-1 overflow-hidden">
                                        <input 
                                            type="checkbox"
                                            className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 flex-shrink-0"
                                            checked={selectedItemsForDelete.includes(item.id)}
                                            onChange={() => toggleItemSelection(item.id)}
                                        />
                                        <div className="flex-1 overflow-hidden">
                                            <p className="text-sm font-bold truncate">{item.title} <span className="text-xs text-slate-500 font-normal">{item.modelName}</span></p>
                                            <p className="text-xs text-slate-600">{item.category} | {item.status} | <span className="font-semibold">현위치:</span> {item.location}</p>
                                        </div>
                                    </div>
                                    <div className="flex gap-2">
                                    <button onClick={() => { setEditingItem(item); setNewItem({ title: item.title, modelName: item.modelName || '', description: item.description, category: item.category, image: item.imageUrl, quantity: 1, localCode: item.localCode || '', catalogNumber: item.catalogNumber || '', storageLocation: item.storageLocation || '' }); setIsModalOpen(true); }} className="p-2 text-slate-500 hover:text-emerald-600"><Edit size={16}/></button>
                                    <button onClick={() => deleteItem(item.id)} className="p-2 text-slate-500 hover:text-red-600"><Trash2 size={16}/></button>
                                    </div>
                                </div>
                                ))}
                            </div>
                             <Pagination totalItems={filteredAdminItems.length} itemsPerPage={ITEMS_PER_PAGE} currentPage={adminItemsPage} onPageChange={setAdminItemsPage} />
                        </div>
                    )}
                    {adminSubMenu === 'users' && (
                        <div>
                            <div className="flex justify-between items-center mb-2">
                                <h3 className="text-lg font-bold">사용자 관리</h3>
                                <button onClick={() => setIsSyncUserModalOpen(true)} className="whitespace-nowrap bg-blue-500 text-white px-3 py-1.5 text-xs rounded-md flex items-center gap-2 hover:bg-blue-600 transition-colors">
                                    <UserPlus size={14}/>사용자 동기화
                                </button>
                            </div>
                             {pendingUsers.length > 0 && (
                                <div className="mb-4 bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                                    <h4 className="font-bold text-yellow-800 text-sm mb-2">가입 승인 대기 ({pendingUsers.length}명)</h4>
                                    <div className="space-y-2">
                                        {pendingUsers.map(user => (
                                            <div key={user.id} className="flex justify-between items-center bg-white p-2 rounded-md shadow-sm">
                                                <div>
                                                    <p className="text-xs font-bold">{user.name} ({user.organization})</p>
                                                    <p className="text-[10px] text-slate-500">{user.email}</p>
                                                </div>
                                                <div className="flex gap-2">
                                                    <button onClick={() => openUserModal(user)} className="bg-emerald-500 text-white px-2 py-1 text-xs rounded-md">관리</button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <input type="text" placeholder="사용자, 기관, 이메일 검색..." value={adminUserSearch} onChange={e => {setAdminUserSearch(e.target.value);}} className="w-full p-2 mb-2 border rounded-md"/>
                             <div className="space-y-2">
                                {userManagementTree.length === 0 && !adminUserSearch && (
                                    <p className="text-center text-slate-500 py-4">활성 사용자가 없습니다.</p>
                                )}
                                {userManagementTree.length === 0 && adminUserSearch && (
                                     <p className="text-center text-slate-500 py-4">검색 결과가 없습니다.</p>
                                )}
                                {userManagementTree.map(({ type, orgs }) => {
                                    const totalUsersInType = orgs.reduce((sum, org) => sum + org.users.length, 0);
                                    return (
                                        <div key={type} className="bg-white p-2 rounded-lg shadow-sm border">
                                            <div onClick={() => toggleUserTreeNodeExpansion(type)} className="flex items-center justify-between p-2 cursor-pointer hover:bg-slate-50 rounded-md">
                                                <div className="flex items-center gap-2">
                                                    {expandedUserTreeNodes[type] ? <ChevronDown size={16} className="text-slate-500"/> : <ChevronRight size={16} className="text-slate-500"/>}
                                                    <h4 className="font-bold text-slate-800">{type}</h4>
                                                </div>
                                                <span className="text-xs bg-slate-200 text-slate-600 font-bold px-2 py-0.5 rounded-full">{totalUsersInType}</span>
                                            </div>
                                            {expandedUserTreeNodes[type] && (
                                                <div className="pl-4 pt-2 space-y-1 border-t mt-2">
                                                    {orgs.map(org => (
                                                        <div key={org.id}>
                                                            <div onClick={() => toggleUserTreeNodeExpansion(org.id)} className="flex items-center justify-between p-2 cursor-pointer hover:bg-slate-50 rounded-md">
                                                               <div className="flex items-center gap-2">
                                                                {expandedUserTreeNodes[org.id] ? <ChevronDown size={16} className="text-slate-400"/> : <ChevronRight size={16} className="text-slate-400"/>}
                                                                <p className="text-sm font-semibold">{org.name}</p>
                                                              </div>
                                                              <span className="text-xs bg-slate-100 text-slate-500 font-bold px-2 py-0.5 rounded-full">{org.users.length}</span>
                                                            </div>
                                                            {expandedUserTreeNodes[org.id] && (
                                                                <div className="pl-6 pt-2 space-y-1">
                                                                    {org.users.map(user => (
                                                                        <div key={user.id} className="flex justify-between items-center p-2 rounded-md hover:bg-emerald-50">
                                                                            <div>
                                                                                <p className="text-sm font-bold">{user.name} <span className="text-xs font-normal text-slate-500">| {user.role}</span></p>
                                                                                <p className="text-xs text-slate-600">{user.email}</p>
                                                                            </div>
                                                                            <button onClick={() => openUserModal(user)} className="bg-slate-200 text-slate-700 px-2 py-1 text-xs rounded-md">수정</button>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                    
                    {adminSubMenu === 'approvals' && (
                        <div>
                            <h3 className="text-lg font-bold mb-4 flex items-center gap-2"><CheckSquare size={20}/> 승인 관리</h3>
                             <div className="flex items-center justify-around bg-slate-200 rounded-full p-1 mb-4">
                                <button onClick={() => setApprovalSubTab('pending')} className={`w-full py-2 text-xs rounded-full relative ${approvalSubTab === 'pending' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>
                                    처리 대기
                                    {totalApprovalCount > 0 && <span className="absolute top-0 right-2 w-4 h-4 bg-red-500 text-white text-[10px] rounded-full flex items-center justify-center">{totalApprovalCount}</span>}
                                </button>
                                <button onClick={() => setApprovalSubTab('history')} className={`w-full py-2 text-xs rounded-full ${approvalSubTab === 'history' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>처리 기록</button>
                             </div>

                             {approvalSubTab === 'pending' ? (
                                <div className="space-y-6">
                                    {isSuperAdmin && pendingUsers.length > 0 && (
                                        <div>
                                            <h4 className="font-bold text-slate-700 text-sm mb-2">사용자 가입 승인 ({pendingUsers.length})</h4>
                                            {pendingUsers.map(user => (
                                                <div key={user.id} className="bg-white p-3 rounded-lg shadow-sm flex justify-between items-center">
                                                    <div><p className="font-bold">{user.name} ({user.organization})</p><p className="text-xs text-slate-500">{user.email}</p></div>
                                                    <button onClick={() => openUserModal(user)} className="bg-emerald-500 text-white text-xs px-3 py-1.5 rounded-md">관리</button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    {allPendingApprovals.length > 0 && (
                                        <div>
                                            <h4 className="font-bold text-slate-700 text-sm mb-2">대여 승인 ({allPendingApprovals.length})</h4>
                                            {allPendingApprovals.filter(checkApprovalAuthority).map(entry => (
                                                <div key={entry.id} className="bg-white p-3 mb-2 rounded-lg shadow-sm border">
                                                    <p className="font-bold">{entry.itemTitle}</p>
                                                    <p className="text-xs">{entry.borrowerName} ({entry.borrowerOrg})</p>
                                                     <div className="flex justify-between items-center mt-2">
                                                        <span className={`text-xs font-bold px-2 py-1 rounded-full ${entry.status === 'PENDING' ? 'bg-yellow-100 text-yellow-800' : 'bg-blue-100 text-blue-800'}`}>
                                                            {entry.status === 'PENDING' ? '기관 승인 대기' : '최종 승인 대기'}
                                                        </span>
                                                        <div className="flex gap-2">
                                                            <button onClick={() => handleApproval(entry)} className="bg-emerald-500 text-white text-xs px-3 py-1 rounded-md">승인</button>
                                                            <button onClick={() => handleRejection(entry)} className="bg-red-500 text-white text-xs px-3 py-1 rounded-md">반려</button>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                     {isSuperAdmin && pendingReturnApprovals.length > 0 && (
                                        <div>
                                            <h4 className="font-bold text-slate-700 text-sm mb-2">반납 승인 ({pendingReturnApprovals.length})</h4>
                                            {pendingReturnApprovals.map(entry => (
                                                <div key={entry.id} className="bg-white p-3 mb-2 rounded-lg shadow-sm border">
                                                    <p className="font-bold">{entry.itemTitle}</p>
                                                    <p className="text-xs">{entry.borrowerName} ({entry.borrowerOrg})</p>
                                                    <div className="flex justify-end items-center mt-2 gap-2">
                                                        <button onClick={() => handleReturnRequestAction(entry, 'approve')} className="bg-emerald-500 text-white text-xs px-3 py-1 rounded-md">승인</button>
                                                        <button onClick={() => handleReturnRequestAction(entry, 'reject')} className="bg-red-500 text-white text-xs px-3 py-1 rounded-md">반려</button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                             ) : (
                                <div>
                                    <input type="text" placeholder="기록 검색..." value={approvalHistorySearch} onChange={e => {setApprovalHistorySearch(e.target.value); setApprovalHistoryPage(1);}} className="w-full p-2 mb-4 border rounded-md text-sm"/>
                                     {paginatedApprovalHistory.map(log => (
                                        <div key={log.id} className="bg-white p-3 mb-2 rounded-lg shadow-sm text-sm">
                                            <p className="text-xs text-slate-500">
                                                {log.timestamp.toDate().toLocaleString()}
                                            </p>
                                            <p><span className="font-bold">{log.actorName}</span>님이 <span className="font-bold text-emerald-600">{log.action}</span> 처리</p>
                                            <p className="text-xs text-slate-600 mt-1">{log.details}</p>
                                        </div>
                                     ))}
                                     <Pagination totalItems={approvalHistoryRecords.length} itemsPerPage={ITEMS_PER_PAGE} currentPage={approvalHistoryPage} onPageChange={setApprovalHistoryPage} />
                                </div>
                             )}
                        </div>
                    )}
                    
                    {adminSubMenu === 'inventory' && isSuperAdmin && (
                        <div>
                             <h3 className="text-lg font-bold mb-4 flex items-center gap-2"><Truck size={20}/> 입/출고 관리</h3>
                             <div className="flex items-center justify-around bg-slate-200 rounded-full p-1 mb-4">
                                <button onClick={() => setInventoryTab('OUT')} className={`w-full py-2 text-xs rounded-full relative ${inventoryTab === 'OUT' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>
                                    출고
                                    {inventoryDispatchCount > 0 && <span className="absolute top-0 right-2 w-4 h-4 bg-red-500 text-white text-[10px] rounded-full flex items-center justify-center">{inventoryDispatchCount}</span>}
                                </button>
                                <button onClick={() => setInventoryTab('IN')} className={`w-full py-2 text-xs rounded-full relative ${inventoryTab === 'IN' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>
                                    입고
                                     {inventoryReceiptCount > 0 && <span className="absolute top-0 right-2 w-4 h-4 bg-red-500 text-white text-[10px] rounded-full flex items-center justify-center">{inventoryReceiptCount}</span>}
                                </button>
                                 <button onClick={() => setInventoryTab('OUT_HISTORY')} className={`w-full py-2 text-xs rounded-full ${inventoryTab === 'OUT_HISTORY' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>출고 기록</button>
                                <button onClick={() => setInventoryTab('IN_HISTORY')} className={`w-full py-2 text-xs rounded-full ${inventoryTab === 'IN_HISTORY' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>입고 기록</button>
                            </div>

                            {inventoryTab === 'OUT' && (
                                <div className="space-y-2">
                                    <h4 className="font-bold text-slate-700 text-sm mb-2">출고 대기 ({itemsToDispatch.length})</h4>
                                    {itemsToDispatch.map(entry => (
                                        <div key={entry.id} className="bg-white p-3 rounded-lg shadow-sm flex justify-between items-center">
                                            <div>
                                                <p className="font-bold">{entry.itemTitle}</p>
                                                <p className="text-xs text-slate-500">{entry.borrowerName} ({entry.borrowerOrg})</p>
                                            </div>
                                            <button onClick={() => handleProcessInventory(entry.id, 'OUT')} className="bg-blue-500 text-white text-xs px-3 py-1.5 rounded-md">출고 처리</button>
                                        </div>
                                    ))}
                                </div>
                            )}

                             {inventoryTab === 'IN' && (
                                <div className="space-y-4">
                                     <h4 className="font-bold text-slate-700 text-sm mb-2">입고 대기 ({inventoryReceiptCount})</h4>
                                     {itemsToReceive.length > 0 && <div>
                                        <h5 className="font-bold text-slate-500 text-xs mb-2">반납 승인 완료</h5>
                                        {itemsToReceive.map(entry => (
                                            <div key={entry.id} className="bg-white p-3 mb-2 rounded-lg shadow-sm flex justify-between items-center">
                                                <div><p className="font-bold">{entry.itemTitle}</p><p className="text-xs text-slate-500">{entry.borrowerName} ({entry.borrowerOrg})</p></div>
                                                <button onClick={() => handleProcessInventory(entry.id, 'IN')} className="bg-green-500 text-white text-xs px-3 py-1.5 rounded-md">입고 처리</button>
                                            </div>
                                        ))}
                                    </div>}

                                    {expiredRentals.length > 0 && <div>
                                        <h5 className="font-bold text-slate-500 text-xs mb-2">기간 만료</h5>
                                        {expiredRentals.map(entry => (
                                            <div key={entry.id} className="bg-orange-50 border border-orange-200 p-3 mb-2 rounded-lg shadow-sm flex justify-between items-center">
                                                <div><p className="font-bold">{entry.itemTitle}</p><p className="text-xs text-slate-500">{entry.borrowerName} ({entry.borrowerOrg})</p></div>
                                                <button onClick={() => handleProcessInventory(entry.id, 'IN')} className="bg-green-500 text-white text-xs px-3 py-1.5 rounded-md">입고 처리</button>
                                            </div>
                                        ))}
                                    </div>}
                                </div>
                            )}
                            
                            {inventoryTab === 'OUT_HISTORY' && (
                                <div>
                                    <input type="text" placeholder="출고 기록 검색..." value={dispatchHistorySearch} onChange={e => {setDispatchHistorySearch(e.target.value); setDispatchHistoryPage(1);}} className="w-full p-2 mb-4 border rounded-md text-sm"/>
                                    {paginatedDispatchHistory.map(entry => (
                                        <div key={entry.id} className="bg-white p-3 mb-2 rounded-lg shadow-sm text-sm">
                                            <p><span className="font-bold">{entry.itemTitle}</span> &rarr; {entry.borrowerOrg}</p>
                                            <p className="text-xs text-slate-500">출고일: {entry.releasedAt ? new Date(entry.releasedAt).toLocaleString() : 'N/A'}</p>
                                        </div>
                                    ))}
                                    <Pagination totalItems={dispatchHistory.length} itemsPerPage={ITEMS_PER_PAGE} currentPage={dispatchHistoryPage} onPageChange={setDispatchHistoryPage} />
                                </div>
                            )}

                            {inventoryTab === 'IN_HISTORY' && (
                                <div>
                                    <input type="text" placeholder="입고 기록 검색..." value={receiptHistorySearch} onChange={e => {setReceiptHistorySearch(e.target.value); setReceiptHistoryPage(1);}} className="w-full p-2 mb-4 border rounded-md text-sm"/>
                                    {paginatedReceiptHistory.map(entry => (
                                        <div key={entry.id} className="bg-white p-3 mb-2 rounded-lg shadow-sm text-sm">
                                            <p><span className="font-bold">{entry.itemTitle}</span> &larr; {entry.borrowerOrg}</p>
                                            <p className="text-xs text-slate-500">입고일: {entry.receivedAt ? new Date(entry.receivedAt).toLocaleString() : 'N/A'}</p>
                                        </div>
                                    ))}
                                     <Pagination totalItems={receiptHistory.length} itemsPerPage={ITEMS_PER_PAGE} currentPage={receiptHistoryPage} onPageChange={setReceiptHistoryPage} />
                                </div>
                            )}
                        </div>
                    )}
                    
                    {adminSubMenu === 'ledgers' && (
                        <div>
                             <h3 className="text-lg font-bold mb-4 flex items-center gap-2"><ClipboardList size={20}/> 대여 관리</h3>
                             <div className="flex items-center justify-around bg-slate-200 rounded-full p-1 mb-4">
                                <button onClick={() => setLedgerSubTab('list')} className={`w-full py-2 text-xs rounded-full ${ledgerSubTab === 'list' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>대여대장</button>
                                <button onClick={() => setLedgerSubTab('stats-org')} className={`w-full py-2 text-xs rounded-full ${ledgerSubTab === 'stats-org' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>기관별 현황</button>
                                <button onClick={() => setLedgerSubTab('stats-time')} className={`w-full py-2 text-xs rounded-full ${ledgerSubTab === 'stats-time' ? 'bg-white text-emerald-600 shadow' : 'text-slate-600'}`}>기간별 현황</button>
                            </div>

                            {ledgerSubTab === 'list' && (
                              <div>
                                <input type="text" placeholder="물품명, 사용자, 기관, 상태 등으로 검색..." value={adminLedgerSearch} onChange={e => {setAdminLedgerSearch(e.target.value); setAdminLedgerPage(1);}} className="w-full p-2 mb-4 border rounded-md text-sm"/>
                                <div className="space-y-2">
                                  {paginatedAdminLedger.map(entry => (
                                    <div key={entry.id} className="bg-white p-3 rounded-lg shadow-sm text-xs">
                                      <p className="font-bold text-sm">{entry.itemTitle}</p>
                                      <p>대여: {entry.borrowerName} ({entry.borrowerOrg})</p>
                                      <p>기간: {entry.rentalDate}</p>
                                      <p>상태: <span className="font-semibold">{entry.status}</span></p>
                                      <p>신청일: {entry.createdAt.toDate().toLocaleDateString()}</p>
                                    </div>
                                  ))}
                                </div>
                                <Pagination totalItems={filteredAdminLedger.length} itemsPerPage={ITEMS_PER_PAGE} currentPage={adminLedgerPage} onPageChange={setAdminLedgerPage} />
                              </div>
                            )}

                             {ledgerSubTab === 'stats-org' && (
                                <div className="bg-white p-4 rounded-lg shadow">
                                    <h4 className="font-bold mb-4">기관별 대여 현황 (현재 대여중)</h4>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-sm text-left">
                                            <thead className="bg-slate-50 text-xs uppercase">
                                                <tr>
                                                    <th className="px-4 py-2">기관명</th>
                                                    <th className="px-4 py-2 text-center">단기</th>
                                                    <th className="px-4 py-2 text-center">장기</th>
                                                    <th className="px-4 py-2 text-center">합계</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {orgRentalStats.map(stat => (
                                                    <tr key={stat.orgName} className="border-b">
                                                        <td className="px-4 py-2 font-semibold">{stat.orgName}</td>
                                                        <td className="px-4 py-2 text-center">{stat.shortTerm}</td>
                                                        <td className="px-4 py-2 text-center">{stat.longTerm}</td>
                                                        <td className="px-4 py-2 text-center font-bold">{stat.total}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {ledgerSubTab === 'stats-time' && (
                                <div className="bg-white p-4 rounded-lg shadow">
                                    {selectedMonthForDrilldown ? (
                                      <div>
                                        <div className="flex justify-between items-center mb-4">
                                          <h4 className="font-bold">{selectedMonthForDrilldown} 기관별 대여 상세</h4>
                                          <button onClick={() => setSelectedMonthForDrilldown(null)} className="text-xs bg-slate-200 px-3 py-1 rounded-full">뒤로가기</button>
                                        </div>
                                        <table className="w-full text-sm text-left">
                                          <thead className="bg-slate-50 text-xs uppercase">
                                            <tr>
                                              <th className="px-4 py-2">기관명</th>
                                              <th className="px-4 py-2 text-center">단기</th>
                                              <th className="px-4 py-2 text-center">장기</th>
                                              <th className="px-4 py-2 text-center">합계</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {orgStatsForSelectedMonth.map(stat => (
                                              <tr key={stat.orgName} className="border-b">
                                                <td className="px-4 py-2 font-semibold">{stat.orgName}</td>
                                                <td className="px-4 py-2 text-center">{stat.shortTerm}</td>
                                                <td className="px-4 py-2 text-center">{stat.longTerm}</td>
                                                <td className="px-4 py-2 text-center font-bold">{stat.total}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    ) : (
                                      <div>
                                          <div className="flex items-center justify-center gap-2 mb-4">
                                            <button onClick={() => setTimeStatsView('monthly')} className={`px-4 py-2 text-xs rounded-full font-bold ${timeStatsView === 'monthly' ? 'bg-emerald-500 text-white' : 'bg-slate-200'}`}>월별 현황</button>
                                            <button onClick={() => setTimeStatsView('yearly')} className={`px-4 py-2 text-xs rounded-full font-bold ${timeStatsView === 'yearly' ? 'bg-emerald-500 text-white' : 'bg-slate-200'}`}>년별 현황</button>
                                          </div>
                                          <h4 className="font-bold mb-4">{timeStatsView === 'monthly' ? '월별' : '년별'} 대여 현황</h4>
                                          <div className="space-y-4">
                                              {(timeStatsView === 'monthly' ? monthlyRentalStats : yearlyRentalStats).map(([period, count]) => (
                                                  <div key={period} className="grid grid-cols-4 items-center gap-2 text-sm">
                                                      <span className="font-semibold">{period}</span>
                                                      <div className="col-span-3 bg-slate-100 rounded-full h-6 flex items-center">
                                                          <button 
                                                              onClick={() => timeStatsView === 'monthly' && setSelectedMonthForDrilldown(period)}
                                                              className="bg-emerald-500 text-xs font-medium text-white text-center p-1 leading-none rounded-full h-full flex items-center justify-end pr-2 hover:bg-emerald-600 transition-colors" 
                                                              style={{ width: `${maxTimeStat > 0 ? (count / maxTimeStat) * 100 : 0}%` }}
                                                              disabled={timeStatsView !== 'monthly'}
                                                          >
                                                            {count}건
                                                          </button>
                                                      </div>
                                                  </div>
                                              ))}
                                          </div>
                                      </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}


                    {adminSubMenu === 'orgs' && (
                        <div>
                            <h3 className="text-lg font-bold mb-2 flex items-center gap-2"><Building2 size={20}/> 기관 관리</h3>
                            <div className="flex justify-between items-center mb-4 gap-2">
                                <input 
                                    type="text" 
                                    placeholder="기관 검색..." 
                                    value={adminOrgSearch} 
                                    onChange={e => setAdminOrgSearch(e.target.value)} 
                                    className="w-full p-2 border rounded-md text-sm"
                                />
                                <button 
                                    onClick={() => { setEditingOrg(null); setNewOrgInfo({ name: '', type: '초등학교' }); setIsOrgModalOpen(true); }} 
                                    className="whitespace-nowrap bg-emerald-500 text-white px-4 py-2 text-sm rounded-md flex items-center gap-2">
                                    <Plus size={16}/>기관 추가
                                </button>
                            </div>
                            <div className="space-y-2">
                                {SCHOOL_TYPES_ORDER.map(type => {
                                    const orgsOfType = orgTree[type];
                                    if (!orgsOfType || orgsOfType.length === 0) return null;

                                    // Get the full list of siblings for this type to calculate indices correctly, even when filtered
                                    const allSiblingsOfType = orgs.filter(o => o.type === type);

                                    return (
                                        <div key={type} className="bg-white p-2 rounded-lg shadow-sm border">
                                            <div 
                                                className="flex items-center justify-between p-2 cursor-pointer hover:bg-slate-50 rounded-md"
                                                onClick={() => setExpandedOrgTypes(prev => ({ ...prev, [type]: !prev[type] }))}
                                            >
                                                <div className="flex items-center gap-2">
                                                    {expandedOrgTypes[type] ? <ChevronDown size={16} className="text-slate-500"/> : <ChevronRight size={16} className="text-slate-500"/>}
                                                    <h4 className="font-bold text-slate-800">{type}</h4>
                                                </div>
                                                <span className="text-xs bg-slate-200 text-slate-600 font-bold px-2 py-0.5 rounded-full">{orgsOfType.length}</span>
                                            </div>
                                            {expandedOrgTypes[type] && (
                                                <div className="pl-2 pt-2 space-y-1 border-t mt-2">
                                                    {orgsOfType.map(org => {
                                                        // Find index in the complete sibling list for disabling buttons correctly
                                                        const trueIndex = allSiblingsOfType.findIndex(o => o.id === org.id);
                                                        return (
                                                            <div key={org.id} className="flex items-center justify-between p-1 rounded-md hover:bg-slate-50">
                                                                <div className="flex items-center gap-1">
                                                                    {!adminOrgSearch && ( // Disable reordering when search is active
                                                                        <div className="flex flex-col">
                                                                            <button 
                                                                                onClick={() => handleReorderOrg(org.id, 'up')}
                                                                                disabled={trueIndex === 0}
                                                                                className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed"
                                                                            >
                                                                                <ChevronUp size={16} />
                                                                            </button>
                                                                            <button 
                                                                                onClick={() => handleReorderOrg(org.id, 'down')}
                                                                                disabled={trueIndex === allSiblingsOfType.length - 1}
                                                                                className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30 disabled:cursor-not-allowed"
                                                                            >
                                                                                <ChevronDown size={16} />
                                                                            </button>
                                                                        </div>
                                                                    )}
                                                                    <p className="text-sm font-bold ml-2">{org.name}</p>
                                                                </div>
                                                                <div className="flex gap-2">
                                                                    <button onClick={() => { setEditingOrg(org); setNewOrgInfo({ name: org.name, type: org.type }); setIsOrgModalOpen(true); }} className="p-2 text-slate-500 hover:text-emerald-600"><Edit size={16}/></button>
                                                                    <button onClick={() => deleteOrg(org.id)} className="p-2 text-slate-500 hover:text-red-600"><Trash2 size={16}/></button>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {adminSubMenu === 'categories' && (
                        <div>
                            <h3 className="text-lg font-bold mb-2 flex items-center gap-2"><ListTree size={20}/> 구분 관리</h3>
                            <div className="flex justify-between items-center mb-4 gap-2">
                                <input 
                                    type="text" 
                                    placeholder="구분 검색..." 
                                    value={adminCategorySearch} 
                                    onChange={e => setAdminCategorySearch(e.target.value)} 
                                    className="w-full p-2 border rounded-md text-sm"
                                />
                                <button 
                                    onClick={() => { setEditingCategory(null); setNewCategoryInfo({ name: '' }); setIsCategoryModalOpen(true); }} 
                                    className="whitespace-nowrap bg-emerald-500 text-white px-4 py-2 text-sm rounded-md flex items-center gap-2">
                                    <Plus size={16}/>구분 추가
                                </button>
                            </div>
                            <div className="space-y-2">
                                {filteredAdminCategories.map(category => (
                                    <div key={category.id} className="bg-white p-3 rounded-lg shadow-sm flex items-center justify-between">
                                        <p className="text-sm font-bold">{category.name}</p>
                                        <div className="flex gap-2">
                                            <button onClick={() => { setEditingCategory(category); setNewCategoryInfo({ name: category.name }); setIsCategoryModalOpen(true); }} className="p-2 text-slate-500 hover:text-emerald-600"><Edit size={16}/></button>
                                            <button onClick={() => deleteCategory(category.id)} className="p-2 text-slate-500 hover:text-red-600"><Trash2 size={16}/></button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                    
                     {adminSubMenu === 'codes' && (
                        <div>
                            <h3 className="text-lg font-bold mb-2 flex items-center gap-2"><Layers size={20}/> 코드 관리</h3>
                            <div className="flex justify-between items-center mb-4 gap-2">
                                <input type="text" placeholder="코드, 물품명 검색..." value={codeSearch} onChange={e => {setCodeSearch(e.target.value); setAdminCodesPage(1);}} className="w-full p-2 border rounded-md text-sm"/>
                                <button onClick={() => { setEditingCatalog(null); setNewCatalog({ title: '', catalogNumber: '', localCode: '', description: '', category: '기타', spec: '', image: null }); setIsCatalogModalOpen(true); }} className="whitespace-nowrap bg-emerald-500 text-white px-4 py-2 text-sm rounded-md flex items-center gap-2">
                                    <Plus size={16}/>코드 추가
                                </button>
                            </div>
                            <div className="space-y-2">
                                {paginatedAdminCodes.map(c => (
                                    <div key={c.id} className="bg-white p-3 rounded-lg shadow-sm flex items-start gap-3">
                                        <img src={c.imageUrl || `https://picsum.photos/seed/${c.id}/100/100`} className="w-16 h-16 object-cover rounded-md bg-slate-100" />
                                        <div className="flex-1">
                                            <p className="font-bold">{c.title} <span className="text-xs text-slate-500 font-normal">{c.spec}</span></p>
                                            <p className="text-xs text-slate-600">조달코드: {c.catalogNumber || '없음'}</p>
                                            <p className="text-xs text-slate-600">자체코드: {c.localCode || '없음'}</p>
                                        </div>
                                        <div className="flex flex-col gap-1">
                                            <button onClick={() => { setEditingCatalog(c); setNewCatalog({ title: c.title, spec: c.spec, category: c.category, description: c.description, catalogNumber: c.catalogNumber, localCode: c.localCode, image: c.imageUrl }); setIsCatalogModalOpen(true); }} className="p-2 text-slate-500 hover:text-emerald-600"><Edit size={16}/></button>
                                            <button onClick={() => deleteCatalog(c.id)} className="p-2 text-slate-500 hover:text-red-600"><Trash2 size={16}/></button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <Pagination totalItems={filteredCatalog.length} itemsPerPage={ITEMS_PER_PAGE} currentPage={adminCodesPage} onPageChange={setAdminCodesPage} />
                        </div>
                    )}

                    {adminSubMenu === 'backup' && (
                        <div>
                            <h3 className="text-lg font-bold mb-4 flex items-center gap-2"><Database size={20} /> 데이터 백업 및 복구</h3>
                            <p className="text-sm text-slate-600 mb-4">중요 데이터를 JSON 파일 형태로 다운로드하여 백업합니다.</p>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                <button onClick={() => handleExportData('users')} className="bg-emerald-500 text-white font-bold py-3 rounded-lg shadow-md hover:bg-emerald-600 transition-all flex items-center justify-center gap-2">
                                    <Users size={16} /> 사용자
                                </button>
                                <button onClick={() => handleExportData('items')} className="bg-emerald-500 text-white font-bold py-3 rounded-lg shadow-md hover:bg-emerald-600 transition-all flex items-center justify-center gap-2">
                                    <Package size={16} /> 물품
                                </button>
                                <button onClick={() => handleExportData('ledger')} className="bg-emerald-500 text-white font-bold py-3 rounded-lg shadow-md hover:bg-emerald-600 transition-all flex items-center justify-center gap-2">
                                    <ClipboardList size={16} /> 대여원장
                                </button>
                                <button onClick={() => handleExportData('organizations')} className="bg-sky-500 text-white font-bold py-3 rounded-lg shadow-md hover:bg-sky-600 transition-all flex items-center justify-center gap-2">
                                    <Building2 size={16} /> 기관
                                </button>
                                <button onClick={() => handleExportData('categories')} className="bg-sky-500 text-white font-bold py-3 rounded-lg shadow-md hover:bg-sky-600 transition-all flex items-center justify-center gap-2">
                                    <Layers size={16} /> 카테고리
                                </button>
                                <button onClick={() => handleExportData('catalog')} className="bg-sky-500 text-white font-bold py-3 rounded-lg shadow-md hover:bg-sky-600 transition-all flex items-center justify-center gap-2">
                                    <BookOpenCheck size={16} /> 카탈로그
                                </button>
                            </div>

                            <div className="mt-8 pt-6 border-t">
                                <h4 className="text-md font-bold mb-3 flex items-center gap-2"><Upload size={18} /> 데이터 복구</h4>
                                <div className="text-sm text-amber-700 bg-amber-50 p-3 rounded-lg border border-amber-200 mb-4">
                                    <p><strong>⚠️ 주의:</strong> 복구 작업은 선택한 데이터 종류의 기존 정보를 모두 덮어씁니다. 진행하기 전에 반드시 현재 데이터를 백업하세요.</p>
                                </div>
                                <div className="space-y-4">
                                    <select
                                        value={restoreCollection}
                                        onChange={e => setRestoreCollection(e.target.value)}
                                        className="w-full p-2 border rounded-md bg-white font-bold"
                                    >
                                        <option value="users">사용자</option>
                                        <option value="items">물품</option>
                                        <option value="ledger">대여원장</option>
                                        <option value="organizations">기관</option>
                                        <option value="categories">카테고리</option>
                                        <option value="catalog">카탈로그</option>
                                    </select>
                                    <input
                                        id="restore-file-input"
                                        type="file"
                                        accept=".json"
                                        onChange={e => setRestoreFile(e.target.files ? e.target.files[0] : null)}
                                        className="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
                                    />
                                    <button
                                        onClick={handleRestoreData}
                                        disabled={!restoreFile}
                                        className="w-full bg-amber-500 text-white font-bold py-3 rounded-lg shadow-md hover:bg-amber-600 transition-all disabled:bg-slate-400 disabled:cursor-not-allowed"
                                    >
                                        {restoreCollection} 데이터 복구 실행
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                    {/* Other admin panels can be added here */}
                </div>
            </main>
          )}

          {activeTab === 'settings' && currentUser && (
            <main className="p-4 font-bold text-black space-y-8">
              <div className="text-center">
                  <div className="relative w-24 h-24 mx-auto mb-4">
                      <img src={currentUser.avatar} alt="Profile" className="w-full h-full rounded-full object-cover shadow-md" />
                      <label htmlFor="avatar-upload" className="absolute -bottom-1 -right-1 bg-emerald-500 text-white p-2 rounded-full cursor-pointer hover:bg-emerald-600 transition-colors">
                          {avatarUploading ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
                      </label>
                      <input id="avatar-upload" type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
                  </div>
                  <h2 className="text-xl font-bold">{currentUser.name}</h2>
                  <p className="text-sm text-slate-500">{currentUser.organization}</p>
              </div>

              <div className="bg-white p-4 rounded-xl shadow-sm border">
                <h3 className="text-md font-bold mb-4">비밀번호 변경</h3>
                <div className="space-y-3">
                  <input type="password" placeholder="새 비밀번호" value={passwordChange.new} onChange={e => setPasswordChange({...passwordChange, new: e.target.value})} className="w-full p-3 bg-slate-100 rounded-lg"/>
                  <input type="password" placeholder="새 비밀번호 확인" value={passwordChange.confirm} onChange={e => setPasswordChange({...passwordChange, confirm: e.target.value})} className="w-full p-3 bg-slate-100 rounded-lg"/>
                </div>
                <button onClick={handlePasswordChange} className="w-full mt-4 bg-emerald-500 text-white font-bold py-3 rounded-lg">비밀번호 변경</button>
              </div>

               <div className="bg-white p-4 rounded-xl shadow-sm border">
                  <h3 className="text-md font-bold mb-4">바탕화면 꾸미기</h3>
                   <div className="space-y-4">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-600 mb-2">사진으로 변경</h4>
                        <div className="flex items-center gap-2">
                           <label htmlFor="bg-image-upload" className="flex-1 bg-slate-100 text-center py-2 px-4 rounded-lg cursor-pointer hover:bg-slate-200 text-sm">
                                사진 선택
                            </label>
                            <input id="bg-image-upload" type="file" accept="image/*" className="hidden" onChange={handleBackgroundImageChange} />
                            {backgroundImage && <button onClick={handleRemoveBackgroundImage} className="bg-red-100 text-red-600 py-2 px-4 rounded-lg text-sm">사진 삭제</button>}
                        </div>
                      </div>
                       <div>
                         <h4 className="text-sm font-semibold text-slate-600 mb-2">단색으로 변경</h4>
                          <div className="grid grid-cols-6 gap-3">
                              {BACKGROUND_COLORS.map(color => (
                                  <button 
                                      key={color}
                                      onClick={() => handleBackgroundColorChange(color)} 
                                      style={{ backgroundColor: color }} 
                                      className={`w-10 h-10 rounded-full border-2 transition-transform transform hover:scale-110 ${backgroundColor === color && !backgroundImage ? 'border-emerald-500 ring-2 ring-emerald-200' : 'border-slate-200'}`}
                                  />
                              ))}
                          </div>
                      </div>
                  </div>
              </div>
            </main>
          )}

          <nav className="fixed bottom-0 left-0 right-0 max-w-lg mx-auto bg-white/95 backdrop-blur-md border-t flex justify-around py-3 px-2 z-40 shadow-lg text-black font-bold">
            <NavItem active={activeTab === 'home'} onClick={() => setActiveTab('home')} icon={<Search className="w-5 h-5" />} label="대여신청" />
            <NavItem active={activeTab === 'qa'} onClick={() => setActiveTab('qa')} icon={<MessagesSquare className="w-5 h-5" />} label="대화" badge={unreadMessagesCount} />
            <NavItem active={activeTab === 'my'} onClick={() => setActiveTab('my')} icon={<ClipboardList className="w-5 h-5" />} label="승인/대여" badge={isAdmin ? pendingApprovalCount : 0} />
            <NavItem active={activeTab === 'settings'} onClick={() => setActiveTab('settings')} icon={<Settings className="w-5 h-5" />} label="개인설정" />
            {isAdmin && <NavItem active={activeTab === 'admin'} onClick={() => setActiveTab('admin')} icon={<Lock className="w-5 h-5" />} label="관리" badge={totalAdminTaskCount} />}
          </nav>
        </>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
          <div className="bg-white w-full max-w-md rounded-[32px] p-6 shadow-2xl">
            <h2 className="text-xl font-bold mb-4">{editingItem ? '물품 수정' : '물품 추가'}</h2>
            <div className="space-y-3 max-h-[70vh] overflow-y-auto pr-2">
                <div className="w-full">
                    <label htmlFor="item-image-upload" className="cursor-pointer">
                        <div className="w-full h-40 bg-slate-100 rounded-2xl flex items-center justify-center border-2 border-dashed border-slate-300 relative overflow-hidden group">
                            {newItem.image ? (
                                <>
                                    <img src={newItem.image} alt="물품 사진" className="w-full h-full object-cover" />
                                    <button 
                                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setNewItem({...newItem, image: null}); }}
                                        className="absolute top-2 right-2 bg-black/50 text-white rounded-full p-1 hover:bg-black/70 transition-opacity opacity-0 group-hover:opacity-100"
                                    >
                                        <X size={16} />
                                    </button>
                                </>
                            ) : (
                                <div className="text-center text-slate-500">
                                    <Camera size={40} className="mx-auto" />
                                    <p className="text-sm mt-2">물품 사진 추가</p>
                                </div>
                            )}
                        </div>
                    </label>
                    <input id="item-image-upload" type="file" accept="image/*" className="hidden" onChange={(e) => handleImageChange(e, 'item')} />
                </div>
                {/* Editable Fields */}
                <input type="text" placeholder="물품명" className="w-full px-4 py-3 bg-slate-50 border rounded-xl" value={newItem.title} onChange={e => setNewItem({...newItem, title: e.target.value})} />
                <input type="text" placeholder="모델명" className="w-full px-4 py-3 bg-slate-50 border rounded-xl" value={newItem.modelName} onChange={e => setNewItem({...newItem, modelName: e.target.value})} />
                <div className="flex gap-2">
                    <input type="text" placeholder="조달청코드" className="w-full px-4 py-3 bg-slate-50 border rounded-xl" value={newItem.catalogNumber} onChange={e => setNewItem({...newItem, catalogNumber: e.target.value})} />
                    <input type="text" placeholder="자체코드" className="w-full px-4 py-3 bg-slate-50 border rounded-xl" value={newItem.localCode} onChange={e => setNewItem({...newItem, localCode: e.target.value})} />
                </div>
                <select className="w-full px-4 py-3 bg-slate-50 border rounded-xl" value={newItem.category} onChange={e => setNewItem({...newItem, category: e.target.value})}>
                    {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)} <option value="기타">기타</option>
                </select>
                <input type="text" placeholder="보관위치 (예: 본관 1층 창고)" className="w-full px-4 py-3 bg-slate-50 border rounded-xl" value={newItem.storageLocation} onChange={e => setNewItem({...newItem, storageLocation: e.target.value})} />
                <textarea placeholder="세부사항" className="w-full px-4 py-3 bg-slate-50 border rounded-xl min-h-[80px]" value={newItem.description} onChange={e => setNewItem({...newItem, description: e.target.value})} />
                
                {/* Status & Admin Actions */}
                {editingItem && (
                    <>
                        <div className="mt-2 p-3 bg-slate-100 rounded-lg border text-xs space-y-1">
                            <h3 className="font-bold text-slate-600 mb-2">현재 상태 정보</h3>
                            <p><span className="font-semibold w-20 inline-block">대여 상태:</span> {editingItem.status}</p>
                            <p><span className="font-semibold w-20 inline-block">현재 기관:</span> {editingItem.location || SHARE_CENTER_NAME}</p>
                        </div>

                        {isSuperAdmin && (
                            <div className="mt-2 pt-3 border-t">
                                <h3 className="text-md font-bold mb-2">관리자 작업</h3>
                                {editingItem.status === ItemStatus.AVAILABLE && (
                                    <div>
                                        <button onClick={() => setIsDirectLendSectionVisible(!isDirectLendSectionVisible)} className="w-full bg-blue-500 text-white font-bold py-2 rounded-lg flex justify-between items-center px-4 text-sm">
                                            <span>즉시 대여 처리</span>
                                            {isDirectLendSectionVisible ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                                        </button>
                                        {isDirectLendSectionVisible && (
                                        <div className="mt-2 p-3 bg-blue-50 rounded-lg border border-blue-200 space-y-3">
                                            <div className="relative" ref={directLendEditOrgInputRef}>
                                                <label className="text-xs font-semibold text-slate-500">대여 기관</label>
                                                <input type="text" placeholder="대여할 기관 검색..." className="w-full px-3 py-2 bg-white border rounded-md text-sm mt-1" value={directLendEditOrgSearch}
                                                    onChange={(e) => { setDirectLendEditOrgSearch(e.target.value); setDirectLendEditTargetOrgId(''); if (!isDirectLendEditOrgListVisible) setIsDirectLendEditOrgListVisible(true); }}
                                                    onFocus={() => setIsDirectLendEditOrgListVisible(true)} />
                                                {isDirectLendEditOrgListVisible && filteredDirectLendEditOrgs.length > 0 && (
                                                    <ul className="absolute z-50 w-full mt-1 bg-white border rounded-lg shadow-lg max-h-32 overflow-y-auto text-sm">
                                                    {filteredDirectLendEditOrgs.map(o => ( <li key={o.id} className="px-3 py-2 hover:bg-emerald-50 cursor-pointer" onClick={() => { setDirectLendEditOrgSearch(o.name); setDirectLendEditTargetOrgId(o.id); setIsDirectLendEditOrgListVisible(false); }}>{o.name}</li> ))}
                                                    </ul>
                                                )}
                                            </div>
                                             <div>
                                                <label className="text-xs font-semibold text-slate-500">대여 구분</label>
                                                <div className="flex gap-2 mt-1">
                                                    <button onClick={() => setDirectLendDetails({...directLendDetails, type: 'long'})} className={`flex-1 py-2 text-xs rounded-lg border-2 font-bold ${directLendDetails.type === 'long' ? 'bg-blue-500 text-white border-blue-600' : 'bg-white text-slate-700'}`}>장기대여</button>
                                                    <button onClick={() => setDirectLendDetails({...directLendDetails, type: 'short'})} className={`flex-1 py-2 text-xs rounded-lg border-2 font-bold ${directLendDetails.type === 'short' ? 'bg-blue-500 text-white border-blue-600' : 'bg-white text-slate-700'}`}>단기대여</button>
                                                </div>
                                            </div>
                                            {directLendDetails.type === 'short' && (
                                                <div>
                                                    <label className="text-xs font-semibold text-slate-500">대여 기간</label>
                                                    <div className="flex gap-2 mt-1">
                                                        <input type="date" className="w-full px-3 py-2 bg-white border rounded-md text-sm" value={directLendDetails.startDate} onChange={e => setDirectLendDetails({...directLendDetails, startDate: e.target.value})} />
                                                        <input type="date" className="w-full px-3 py-2 bg-white border rounded-md text-sm" value={directLendDetails.endDate} min={directLendDetails.startDate} onChange={e => setDirectLendDetails({...directLendDetails, endDate: e.target.value})} />
                                                    </div>
                                                </div>
                                            )}
                                            <button onClick={() => handleAdminItemAction(editingItem, 'directLend', directLendEditTargetOrgId, directLendDetails)} disabled={!directLendEditTargetOrgId || (directLendDetails.type === 'short' && !directLendDetails.endDate)} className="w-full mt-2 bg-blue-600 text-white font-bold py-2 rounded-lg disabled:bg-slate-400 text-sm">대여 실행</button>
                                        </div>
                                        )}
                                    </div>
                                )}
                                {editingItem.status === ItemStatus.BORROWED && <button onClick={() => handleAdminItemAction(editingItem, 'forceReturn')} className="w-full bg-amber-500 text-white font-bold py-2 rounded-lg text-sm">강제 반납 처리</button>}
                                {editingItem.status === ItemStatus.REQUESTED && <button onClick={() => handleAdminItemAction(editingItem, 'cancelRequest')} className="w-full bg-red-500 text-white font-bold py-2 rounded-lg text-sm">대여 신청 취소</button>}
                                {editingItem.status === ItemStatus.RETURNING && <button onClick={() => handleAdminItemAction(editingItem, 'cancelReturn')} className="w-full bg-orange-500 text-white font-bold py-2 rounded-lg text-sm">반납 신청 취소</button>}
                            </div>
                        )}
                    </>
                )}
            </div>
             <div className="flex gap-2 mt-4">
                <button onClick={() => setIsModalOpen(false)} className="flex-1 bg-slate-100 py-3 rounded-xl font-bold">취소</button>
                <button onClick={saveItem} className="flex-1 bg-emerald-500 text-white py-3 rounded-xl font-bold shadow-lg">{editingItem ? '수정하기' : '추가하기'}</button>
            </div>
          </div>
        </div>
      )}
      
      {isCatalogModalOpen && (
        <div className="fixed inset-0 z-[90] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
          <div className="bg-white w-full max-w-md rounded-[32px] p-8 shadow-2xl">
            <h2 className="text-xl font-bold mb-6">{editingCatalog ? '코드 수정' : '코드 추가'}</h2>
            <div className="space-y-3 max-h-[70vh] overflow-y-auto pr-2">
                <div className="w-full">
                    <label htmlFor="catalog-image-upload" className="cursor-pointer">
                        <div className="w-full h-40 bg-slate-100 rounded-2xl flex items-center justify-center border-2 border-dashed border-slate-300 relative overflow-hidden group">
                            {newCatalog.image ? <img src={newCatalog.image} alt="물품 사진" className="w-full h-full object-cover" /> : <div className="text-center text-slate-500"><Camera size={40} className="mx-auto" /><p className="text-sm mt-2">사진 추가</p></div>}
                        </div>
                    </label>
                    <input id="catalog-image-upload" type="file" accept="image/*" className="hidden" onChange={(e) => handleImageChange(e, 'catalog')} />
                </div>
                <input type="text" placeholder="물품명*" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={newCatalog.title} onChange={e => setNewCatalog({...newCatalog, title: e.target.value})} />
                <input type="text" placeholder="모델명/규격" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={newCatalog.spec} onChange={e => setNewCatalog({...newCatalog, spec: e.target.value})} />
                <input type="text" placeholder="조달청코드" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={newCatalog.catalogNumber} onChange={e => setNewCatalog({...newCatalog, catalogNumber: e.target.value})} />
                <input type="text" placeholder="자체코드" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={newCatalog.localCode} onChange={e => setNewCatalog({...newCatalog, localCode: e.target.value})} />
                <textarea placeholder="설명" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl min-h-[100px]" value={newCatalog.description} onChange={e => setNewCatalog({...newCatalog, description: e.target.value})} />
                <select className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={newCatalog.category} onChange={e => setNewCatalog({...newCatalog, category: e.target.value})}>
                    {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                    <option value="기타">기타</option>
                </select>
            </div>
            <div className="flex gap-2 mt-6">
              <button onClick={() => setIsCatalogModalOpen(false)} className="flex-1 bg-slate-100 py-3 rounded-2xl font-bold">취소</button>
              <button onClick={saveCatalog} className="flex-1 bg-emerald-500 text-white py-3 rounded-2xl font-bold shadow-lg">{editingCatalog ? '수정하기' : '추가하기'}</button>
            </div>
          </div>
        </div>
      )}

       {isBulkUploadModalOpen && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
          <div className="bg-white w-full max-w-md rounded-[32px] p-8 shadow-2xl">
              <h2 className="text-xl font-bold mb-4 flex items-center gap-2"><Upload className="text-sky-500"/> 엑셀(CSV)로 대량 등록</h2>
              <p className="text-sm text-slate-600 mb-4">
                  정해진 양식의 CSV 파일을 업로드하여 여러 물품을 한 번에 등록할 수 있습니다.
                  <br/>파일 인코딩은 <strong>UTF-8</strong>이어야 합니다.
              </p>
              <button onClick={handleDownloadSample} className="w-full text-sm text-emerald-600 font-bold bg-emerald-50 py-2 px-4 rounded-lg mb-4 hover:bg-emerald-100 transition-colors">
                  샘플 CSV 파일 다운로드
              </button>
              <input 
                  type="file" 
                  accept=".csv" 
                  onChange={e => setBulkUploadFile(e.target.files ? e.target.files[0] : null)}
                  className="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
              />
              <div className="flex gap-2 mt-6">
                <button onClick={() => setIsBulkUploadModalOpen(false)} className="flex-1 bg-slate-100 py-3 rounded-2xl font-bold">취소</button>
                <button 
                  onClick={handleBulkUpload} 
                  className="flex-1 bg-sky-500 text-white py-3 rounded-2xl font-bold shadow-lg disabled:bg-slate-400 disabled:cursor-not-allowed"
                  disabled={!bulkUploadFile}
                >
                  업로드
                </button>
              </div>
          </div>
        </div>
      )}

      {isOrgModalOpen && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
            <div className="bg-white w-full max-w-md rounded-[32px] p-8 shadow-2xl">
                <h2 className="text-xl font-bold mb-6">{editingOrg ? '기관 정보 수정' : '새 기관 추가'}</h2>
                <div className="space-y-4">
                    <input 
                        type="text" 
                        placeholder="기관명" 
                        className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" 
                        value={newOrgInfo.name} 
                        onChange={e => setNewOrgInfo({...newOrgInfo, name: e.target.value})} 
                    />
                    <select
                        className="w-full px-4 py-3 bg-slate-50 border rounded-2xl"
                        value={newOrgInfo.type}
                        onChange={e => setNewOrgInfo({...newOrgInfo, type: e.target.value as SchoolType})}
                    >
                        {SCHOOL_TYPES.map(type => (
                            <option key={type} value={type}>{type}</option>
                        ))}
                    </select>
                </div>
                <div className="flex gap-2 mt-6">
                    <button onClick={() => setIsOrgModalOpen(false)} className="flex-1 bg-slate-100 py-3 rounded-2xl font-bold">취소</button>
                    <button onClick={saveOrg} className="flex-1 bg-emerald-500 text-white py-3 rounded-2xl font-bold shadow-lg">
                        {editingOrg ? '수정하기' : '추가하기'}
                    </button>
                </div>
            </div>
        </div>
      )}

      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
            <div className="bg-white w-full max-w-md rounded-[32px] p-8 shadow-2xl">
                <h2 className="text-xl font-bold mb-6">{editingCategory ? '구분 수정' : '구분 추가'}</h2>
                <div className="space-y-3">
                    <input 
                        type="text" 
                        placeholder="구분명" 
                        className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" 
                        value={newCategoryInfo.name} 
                        onChange={e => setNewCategoryInfo({ name: e.target.value })} 
                    />
                </div>
                <div className="flex gap-2 mt-6">
                    <button onClick={() => setIsCategoryModalOpen(false)} className="flex-1 bg-slate-100 py-3 rounded-2xl font-bold">취소</button>
                    <button onClick={saveCategory} className="flex-1 bg-emerald-500 text-white py-3 rounded-2xl font-bold shadow-lg">
                        {editingCategory ? '수정하기' : '추가하기'}
                    </button>
                </div>
            </div>
        </div>
      )}

      {isRegisterModalOpen && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
          <div className="bg-white w-full max-w-md rounded-[32px] p-8 shadow-2xl">
              <h2 className="text-xl font-bold mb-6 flex items-center gap-2"><UserIcon className="text-emerald-500"/> 회원가입</h2>
              <div className="space-y-3">
                <input type="text" placeholder="이름" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={newUserRegistration.name || ''} onChange={e => setNewUserRegistration({...newUserRegistration, name: e.target.value})} />
                <input type="text" placeholder="아이디" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={newUserRegistration.username || ''} onChange={e => setNewUserRegistration({...newUserRegistration, username: e.target.value})} />
                <input type="password" placeholder="비밀번호" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={newUserRegistration.password || ''} onChange={e => setNewUserRegistration({...newUserRegistration, password: e.target.value})} />
                
                <div className="relative" ref={orgInputRef}>
                  <input
                    type="text"
                    placeholder="소속기관검색"
                    className="w-full px-4 py-3 bg-slate-50 border rounded-2xl"
                    value={orgSearch}
                    onChange={(e) => {
                        setOrgSearch(e.target.value);
                        setNewUserRegistration({ ...newUserRegistration, organization: '' });
                        if (!isOrgListVisible) setIsOrgListVisible(true);
                    }}
                    onFocus={() => setIsOrgListVisible(true)}
                    disabled={orgs.length === 0}
                  />
                  {isOrgListVisible && filteredOrgs.length > 0 && (
                    <ul className="absolute z-10 w-full mt-1 bg-white border rounded-lg shadow-lg max-h-40 overflow-y-auto">
                      {filteredOrgs.map(o => (
                        <li
                          key={o.id}
                          className="px-4 py-2 hover:bg-emerald-50 cursor-pointer"
                          onClick={() => {
                            setOrgSearch(o.name);
                            setNewUserRegistration({ ...newUserRegistration, organization: o.name });
                            setIsOrgListVisible(false);
                          }}
                        >
                          {o.name}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                
                {orgs.length === 0 && <p className="text-xs text-red-500 text-center mt-2">관리자가 기관을 등록해야 가입할 수 있습니다.</p>}
              </div>
              {authError && <p className="text-red-500 text-xs mt-4 text-center font-semibold">{authError}</p>}
              <div className="flex gap-2 mt-6">
                <button onClick={() => setIsRegisterModalOpen(false)} className="flex-1 bg-slate-100 py-3 rounded-2xl font-bold">취소</button>
                <button 
                  onClick={handleRegister} 
                  className="flex-1 bg-emerald-500 text-white py-3 rounded-2xl font-bold shadow-lg disabled:bg-emerald-300 disabled:cursor-wait"
                  disabled={authLoading || orgs.length === 0}
                >
                  {authLoading ? '처리 중...' : '가입 신청'}
                </button>
              </div>
          </div>
        </div>
      )}

      {isSyncUserModalOpen && (
        <div className="fixed inset-0 z-[90] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
            <div className="bg-white w-full max-w-md rounded-[32px] p-8 shadow-2xl">
                <h2 className="text-xl font-bold mb-4 flex items-center gap-2"><UserPlus className="text-blue-500"/> 인증 사용자 동기화</h2>
                <p className="text-sm text-slate-600 mb-6">Firebase 콘솔의 Authentication 탭에 있지만 데이터베이스에 누락된 사용자를 수동으로 추가합니다. UID와 이메일은 정확히 일치해야 합니다.</p>
                <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-2">
                    <input type="text" placeholder="사용자 UID" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={syncUserData.uid} onChange={e => setSyncUserData({...syncUserData, uid: e.target.value})} />
                    <input type="text" placeholder="이름" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={syncUserData.name} onChange={e => setSyncUserData({...syncUserData, name: e.target.value})} />
                    <input type="email" placeholder="이메일" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={syncUserData.email} onChange={e => setSyncUserData({...syncUserData, email: e.target.value})} />
                    <div className="relative" ref={syncUserOrgInputRef}>
                        <input
                            type="text"
                            placeholder="소속 기관 검색"
                            className="w-full px-4 py-3 bg-slate-50 border rounded-2xl"
                            value={syncUserOrgSearch}
                            onChange={(e) => {
                                setSyncUserOrgSearch(e.target.value);
                                if (!isSyncUserOrgListVisible) setIsSyncUserOrgListVisible(true);
                            }}
                            onFocus={() => setIsSyncUserOrgListVisible(true)}
                        />
                        {isSyncUserOrgListVisible && filteredSyncUserOrgs.length > 0 && (
                            <ul className="absolute z-10 w-full mt-1 bg-white border rounded-lg shadow-lg max-h-40 overflow-y-auto">
                                {filteredSyncUserOrgs.map(o => (
                                    <li key={o.id} className="px-4 py-2 hover:bg-emerald-50 cursor-pointer"
                                        onClick={() => {
                                            setSyncUserOrgSearch(o.name);
                                            setSyncUserData({ ...syncUserData, organization: o.name });
                                            setIsSyncUserOrgListVisible(false);
                                        }}>
                                        {o.name}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                    <select 
                        value={syncUserData.role} 
                        onChange={(e) => setSyncUserData({...syncUserData, role: e.target.value as UserRole})}
                        className="w-full px-4 py-3 bg-slate-50 border rounded-2xl"
                    >
                        <option value={UserRole.USER}>일반사용자</option>
                        <option value={UserRole.ORG_ADMIN}>기관관리자</option>
                        {isSuperAdmin && <option value={UserRole.SUPER_ADMIN}>최고관리자</option>}
                    </select>
                </div>
                <div className="flex gap-2 mt-6">
                    <button onClick={() => setIsSyncUserModalOpen(false)} className="flex-1 bg-slate-100 py-3 rounded-2xl font-bold">취소</button>
                    <button onClick={handleSyncUser} className="flex-1 bg-blue-500 text-white py-3 rounded-2xl font-bold shadow-lg">추가하기</button>
                </div>
            </div>
        </div>
      )}

      {isPasswordResetModalOpen && (
        <div className="fixed inset-0 z-[90] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
            <div className="bg-white w-full max-w-sm rounded-[32px] p-8 shadow-2xl">
                <h2 className="text-xl font-bold mb-6 flex items-center gap-2"><Lock className="text-emerald-500"/> 비밀번호 재설정</h2>
                <form onSubmit={handlePasswordReset}>
                    <p className="text-sm text-slate-600 mb-4 font-medium">가입 시 사용한 아이디를 입력하시면, 비밀번호 재설정 링크를 보내드립니다.</p>
                    <input type="text" placeholder="아이디" className="w-full px-4 py-3 bg-slate-50 border rounded-2xl" value={resetUsername} onChange={e => setResetUsername(e.target.value)} required />
                    <div className="flex gap-2 mt-6">
                        <button type="button" onClick={() => setIsPasswordResetModalOpen(false)} className="flex-1 bg-slate-100 py-3 rounded-2xl font-bold">취소</button>
                        <button type="submit" disabled={authLoading} className="flex-1 bg-emerald-500 text-white py-3 rounded-2xl font-bold shadow-lg disabled:bg-emerald-300 disabled:cursor-wait">
                            {authLoading ? '전송 중...' : '이메일 보내기'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
      )}
      
      {isDetailOpen && (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-end justify-center animate-slide-up text-black font-bold">
            <div className="bg-white w-full max-w-lg rounded-t-[32px] p-4 pt-8 shadow-2xl relative max-h-[90vh] flex flex-col">
                <button onClick={() => setIsDetailOpen(null)} className="absolute top-4 right-4 bg-slate-100 p-2 rounded-full"><X size={20}/></button>
                <div className="overflow-y-auto">
                    <div className="w-full h-60 bg-slate-100 rounded-2xl overflow-hidden mb-4">
                        {isDetailOpen.imageUrl ? (
                            <img src={isDetailOpen.imageUrl} alt={isDetailOpen.title} className="w-full h-full object-cover"/>
                        ) : (
                            <div className="w-full h-full bg-emerald-50 flex items-center justify-center text-emerald-300"><Package size={80}/></div>
                        )}
                    </div>
                    <div className="px-2">
                        <p className="text-sm text-emerald-600 font-bold">{isDetailOpen.category}</p>
                        <h2 className="text-2xl font-black">{isDetailOpen.title}</h2>
                        {isDetailOpen.modelName && <p className="text-slate-500">{isDetailOpen.modelName}</p>}
                        <div className="my-4 p-4 bg-slate-50 rounded-2xl">
                            <p className="text-sm font-bold">대여 가능 수량: <span className="text-emerald-500 text-lg">{currentAvailableItemsForDetail.length}</span> / 총 {items.filter(i => i.title === isDetailOpen.title && i.modelName === isDetailOpen.modelName).length} 개</p>
                        </div>
                        <p className="text-sm text-slate-700 whitespace-pre-wrap">{isDetailOpen.description}</p>
                    </div>
                </div>
                <div className="mt-auto pt-4 px-2">
                    <button 
                        onClick={() => {
                            setRentRequestData({ quantity: 1, startDate: new Date().toISOString().split('T')[0], endDate: '', reason: '', approverId: '' });
                            setRentalType('short');
                            setIsRentRequestModalOpen(true);
                        }}
                        disabled={currentAvailableItemsForDetail.length === 0}
                        className="w-full bg-emerald-500 text-white font-bold py-4 rounded-2xl shadow-lg hover:bg-emerald-600 transition-all active:scale-95 disabled:bg-slate-400 disabled:cursor-not-allowed"
                    >
                        {currentAvailableItemsForDetail.length > 0 ? '대여하기' : '대여 불가'}
                    </button>
                </div>
            </div>
        </div>
      )}

      {isRentRequestModalOpen && isDetailOpen && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
            <div className="bg-white w-full max-w-md rounded-[32px] p-8 shadow-2xl max-h-[90vh] flex flex-col">
                <h2 className="text-xl font-bold mb-6">대여 신청: {isDetailOpen.title}</h2>
                <div className="space-y-4 overflow-y-auto pr-2">
                    <div>
                        <label className="block text-sm font-semibold text-slate-500 mb-2">대여 구분</label>
                        <div className="flex gap-2">
                            <button onClick={() => setRentalType('short')} className={`flex-1 py-3 rounded-xl font-bold border-2 ${rentalType === 'short' ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-white text-slate-600 border-slate-200'}`}>단기대여</button>
                            <button onClick={() => setRentalType('long')} className={`flex-1 py-3 rounded-xl font-bold border-2 ${rentalType === 'long' ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-white text-slate-600 border-slate-200'}`}>장기대여</button>
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-slate-500 mb-2">수량</label>
                        <input type="number" min="1" max={currentAvailableItemsForDetail.length} value={rentRequestData.quantity} onChange={e => setRentRequestData({...rentRequestData, quantity: Math.min(currentAvailableItemsForDetail.length, Math.max(1, parseInt(e.target.value)))})} className="w-full px-4 py-3 bg-slate-50 border rounded-2xl"/>
                        <p className="text-xs text-right text-slate-500 mt-1">대여 가능: {currentAvailableItemsForDetail.length}개</p>
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-slate-500 mb-2">대여 기간</label>
                        <div className="flex gap-2">
                            <input type="date" value={rentRequestData.startDate} onChange={e => setRentRequestData({...rentRequestData, startDate: e.target.value})} className="w-full px-4 py-3 bg-slate-50 border rounded-2xl"/>
                            {rentalType === 'short' && (
                                <input type="date" value={rentRequestData.endDate} min={rentRequestData.startDate} onChange={e => setRentRequestData({...rentRequestData, endDate: e.target.value})} className="w-full px-4 py-3 bg-slate-50 border rounded-2xl"/>
                            )}
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-slate-500 mb-2">대여 사유 및 요구사항</label>
                        <textarea placeholder="대여 목적과 필요한 사항(예: 사용법 매뉴얼 요청 등)을 자세히 적어주세요." value={rentRequestData.reason} onChange={e => setRentRequestData({...rentRequestData, reason: e.target.value})} className="w-full px-4 py-3 bg-slate-50 border rounded-2xl min-h-[120px]"/>
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-slate-500 mb-2">기관 내 승인자</label>
                        <select value={rentRequestData.approverId} onChange={e => setRentRequestData({...rentRequestData, approverId: e.target.value})} className="w-full px-4 py-3 bg-slate-50 border rounded-2xl">
                            <option value="">승인자를 선택하세요</option>
                            {possibleApprovers.map(approver => (
                                <option key={approver.id} value={approver.id}>{approver.name}</option>
                            ))}
                        </select>
                         {possibleApprovers.length === 0 && <p className="text-xs text-red-500 mt-1">기관 관리자가 등록되지 않았습니다. 관리자에게 문의하세요.</p>}
                    </div>
                </div>
                <div className="flex gap-2 mt-6">
                    <button onClick={() => setIsRentRequestModalOpen(false)} className="flex-1 bg-slate-100 py-3 rounded-2xl font-bold">취소</button>
                    <button onClick={handleRentSubmit} className="flex-1 bg-emerald-500 text-white py-3 rounded-2xl font-bold">신청하기</button>
                </div>
            </div>
        </div>
      )}

      {modalInfo.isOpen && (
        <div className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
            <div className="bg-white w-full max-w-sm rounded-[32px] p-6 shadow-2xl text-center">
                <div className="w-12 h-12 bg-emerald-100 text-emerald-500 rounded-full mx-auto flex items-center justify-center mb-4">
                  <AlertTriangle size={24}/>
                </div>
                <h2 className="text-lg font-bold mb-2">{modalInfo.title}</h2>
                <p className="text-sm text-slate-600 whitespace-pre-wrap mb-6">{modalInfo.message}</p>
                <div className="flex gap-2 justify-center">
                    {modalInfo.isConfirmation && (
                        <button onClick={() => setModalInfo({isOpen: false, title: '', message: '', isConfirmation: false})} className="flex-1 bg-slate-100 py-3 rounded-2xl font-bold">취소</button>
                    )}
                    <button 
                        onClick={() => {
                            modalInfo.onConfirm?.();
                            setModalInfo({isOpen: false, title: '', message: '', isConfirmation: false});
                        }} 
                        className="flex-1 bg-emerald-500 text-white py-3 rounded-2xl font-bold"
                    >
                        확인
                    </button>
                </div>
            </div>
        </div>
      )}

       {isTransferOwnerModalOpen && currentUser && (
        <div className="fixed inset-0 z-[90] bg-black/70 flex items-center justify-center p-4 text-black font-bold">
            <div className="bg-white w-full max-w-sm rounded-[32px] p-8 shadow-2xl">
                <h2 className="text-xl font-bold mb-2">방장 위임</h2>
                <p className="text-sm text-slate-600 mb-6">대화방을 나가려면 새로운 방장을 지정해야 합니다. 누구에게 위임하시겠습니까?</p>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                    {qaRooms.find(r => r.id === selectedRoomId)?.members.filter(id => id !== currentUser.id).map(memberId => {
                        const member = users.find(u => u.id === memberId);
                        if (!member) return null;
                        return (
                            <label key={member.id} className={`flex items-center gap-3 p-3 rounded-lg border-2 ${newOwnerId === member.id ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200'}`}>
                                <input type="radio" name="newOwner" value={member.id} checked={newOwnerId === member.id} onChange={e => setNewOwnerId(e.target.value)} className="w-4 h-4 text-emerald-600 bg-gray-100 border-gray-300 focus:ring-emerald-500" />
                                <img src={member.avatar} className="w-8 h-8 rounded-full" />
                                <span className="font-semibold text-sm">{member.name}</span>
                            </label>
                        )
                    })}
                </div>
                <div className="flex gap-2 mt-6">
                    <button onClick={() => setIsTransferOwnerModalOpen(false)} className="flex-1 bg-slate-100 py-3 rounded-2xl font-bold">취소</button>
                    <button onClick={handleTransferOwnershipAndLeave} disabled={!newOwnerId} className="flex-1 bg-emerald-500 text-white py-3 rounded-2xl font-bold disabled:bg-slate-400">위임하고 나가기</button>
                </div>
            </div>
        </div>
      )}

      <style>{`
        @keyframes slide-up { from { transform: translateY(100%); } to { transform: translateY(0); } }
        .animate-slide-up { animation: slide-up 0.4s cubic-bezier(0.16, 1, 0.3, 1); }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
};

const NavItem = ({ active, onClick, icon, label, badge }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string, badge?: number }) => (
  <button onClick={onClick} className={`flex flex-col items-center gap-1 flex-1 py-1 relative ${active ? 'text-emerald-600' : 'text-slate-400'}`}>
    <div className={`p-1 rounded-xl transition-all ${active ? 'bg-emerald-50 scale-110' : ''}`}>
      {icon}
      {badge !== undefined && badge > 0 && <span className="absolute top-0 right-1/4 w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center border-2 border-white font-bold">{badge > 99 ? '99+' : badge}</span>}
    </div>
    <span className="text-[10px] font-bold uppercase tracking-tighter font-bold">{label}</span>
  </button>
);

export default App;
