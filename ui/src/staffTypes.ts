export const staffSections = {
  overview: "Overview", safety: "Safety reports", claims: "Claims needing review",
  items: "Campus-held items", cases: "Cases", returns: "Completed returns", operations: "Operations & photo review",
} as const;
export type StaffSection = keyof typeof staffSections;
export function staffRoute(path: string): StaffSection | null {
  if (path === "/staff" || path === "/account/reports/staff") return "overview";
  const section = path.startsWith("/staff/") ? path.slice(7) : "";
  return Object.hasOwn(staffSections, section) ? section as StaffSection : null;
}
export const staffPath = (section: StaffSection) => section === "overview" ? "/staff" : `/staff/${section}`;
export type StaffItem = { id: string; description: string; status: string; revision: number; found_at: string;
  finder: {id: string; username: string} | null; pickup_location: string; image_url: string;
  custody?: {desk: string; reference: string; note: string; receivedAt: string; receivedBy: string; releasedAt?: string};
  claimCount: number; handoffVerifiedAt: string | null };
export type StaffClaim = { id: string; itemId: string; user: {id: string; username: string} | null; status: string;
  createdAt: string; revision: number; disputed: boolean; handoffVerifiedAt?: string; pickup?: {at: string;location: string;status: string} };
export type StaffCase = { id: string; itemId: string; claimId?: string; kind: string; reason: string; status: string;
  assignedTo: string | null; resolution: string; revision: number; createdAt: string; updatedAt: string };
export type SafetyReport = { id: string; claimId: string; reporterId: string; reportedId: string; reason: string; details: string;
  status: string; createdAt: string; revision?: number; reviewNote?: string };
export type StaffData = {user: {id: string; username: string}; items: StaffItem[]; claims: StaffClaim[]; cases: StaffCase[];
  safety: SafetyReport[]; staff: {id: string; username: string}[];
  audit: {id: string;actorId: string;action: string;at: string;note: string;itemId?:string;claimId?:string;caseId?:string;safetyId?:string}[];
  counts: {safety: number;cases: number;pendingClaims: number;held: number;returns: number} };
