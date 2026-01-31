

export enum ItemStatus {
  AVAILABLE = '대여가능',
  BORROWED = '대여중',
  MAINTENANCE = '점검중',
  REQUESTED = '승인대기',
  RETURNING = '반납대기'
}

export enum UserRole {
  USER = '일반사용자',
  ORG_ADMIN = '기관관리자',
  SUPER_ADMIN = '최고관리자',
  UNAPPROVED = '미승인자'
}

export type SchoolType = '지원청' | '유치원' | '초등학교' | '중학교' | '고등학교' | '특수학교' | '기타';

export type AdminSubMenu = 'items' | 'users' | 'ledgers' | 'orgs' | 'categories' | 'codes' | 'inventory' | 'backup' | 'logs' | 'approvals';

export interface Category {
  id: string;
  name: string;
}

export interface Organization {
  id: string;
  name: string;
  type: SchoolType;
  order: number;
  parentId?: string;
}

// 코드 마스터 관리를 위한 카탈로그 항목
export interface CatalogEntry {
  id: string;
  title: string;
  catalogNumber?: string; // 조달청 물품코드
  localCode?: string;     // 자체 관리 코드
  description: string;
  category: string;
  imageUrl: string;
  spec?: string;          // 규격/모델명
  createdAt: string;
}

export interface SharedItem {
  id:string;
  ownerId: string;
  ownerName: string;
  title: string;
  modelName?: string;
  description: string;
  category: string;
  imageUrl: string;
  status: ItemStatus;
  location: string; // 현재 물리적 위치
  ownerOrg?: string; // 영구적인 소유 기관
  createdAt: string;
  catalogNumber?: string; // 조달청 물품코드
  localCode?: string;     // 자체 관리 코드
  quantity: number;
  storageLocation?: string;
}

export interface User {
  id: string; // This will be the Firebase Auth UID
  name: string;
  schoolType: SchoolType;
  organization: string;
  email: string;
  avatar: string;
  rating: number;
  role: UserRole;
  status: 'ACTIVE' | 'SUSPENDED' | 'PENDING_APPROVAL';
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  itemId: string;
  itemTitle: string;
  borrowerId: string;
  borrowerName: string;
  borrowerOrg: string;
  targetOrg: string; // 승인해야 할 관리자의 소속 기관
  itemOwnerOrg?: string; // 물품 소유 기관
  approverId?: string; // 지정된 승인자 ID
  approverName?: string; // 지정된 승인자 이름
  rentalDate: string;
  returnDate?: string;
  releasedAt?: string; // 실물 출고 일시
  receivedAt?: string; // 실물 입고 일시
  quantity: number;
  reason?: string; // 대여 사유 및 요구사항
  status: 'PENDING' | 'ORG_APPROVED' | 'APPROVED' | 'RENTED' | 'RETURN_PENDING' | 'RETURN_APPROVED' | 'RETURNED' | 'REJECTED';
  processedAt?: string;
  createdAt: any;
}

export interface QARoom {
  id: string;
  title: string;
  creatorId: string;
  creatorName: string;
  lastMessage?: string;
  updatedAt: any;
  status: 'OPEN' | 'CLOSED';
  members: string[];
  isPrivate: boolean;
}

export interface QAMessage {
  id: string;
  roomId: string; // Groups messages by room
  senderId: string;
  senderName: string;
  text: string;
  timestamp: any;
  file?: { name: string; type: string; url: string; };
  readBy: string[];
}

export interface ChatMessage {
  id: string;
  senderId: string;
  text: string;
  timestamp: string;
}

// FIX: The 'timestamp' property was incorrectly typed as 'string'. 
// It is being set using Firestore's serverTimestamp(), which results in a Firestore Timestamp object, not a string. 
// Changed to 'any' to correctly reflect the data type from Firestore and align with other timestamp fields in this file.
export interface AuditLog {
  id: string;
  timestamp: any;
  actorId: string;
  actorName: string;
  action: string;
  targetId: string;
  details: string;
}