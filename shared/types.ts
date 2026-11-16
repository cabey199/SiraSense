export type HazardStatus = 'PENDING' | 'UNDER_REVIEW' | 'VERIFIED' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type HazardCategory = 'POTHOLE' | 'FLOODED_ROAD' | 'OPEN_MANHOLE' | 'DAMAGED_SIDEWALK' | 'MISSING_SIGN' | 'UNSAFE_CROSSING';

export type UserRole = 'CITIZEN' | 'ADMINISTRATOR' | 'SUPER_ADMIN';

export interface SessionUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
}

export interface Hazard {
  id: string;
  trackingNumber: string;
  title: string;
  category: HazardCategory;
  description: string;
  severity: Severity;
  urgency: number;
  confirmations: number;
  proximityScore: number;
  priorityScore: number;
  status: HazardStatus;
  latitude: number;
  longitude: number;
  subCity: string;
  woreda: string;
  landmark: string;
  reportCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardStats {
  activeHazards: number;
  awaitingReview: number;
  criticalHazards: number;
  resolvedThisMonth: number;
}

export interface CreateReportInput {
  category: HazardCategory;
  title: string;
  description: string;
  severity: Severity;
  urgency: number;
  latitude: number;
  longitude: number;
  subCity: string;
  landmark: string;
}
