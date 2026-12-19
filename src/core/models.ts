export const PLATE_TYPES = [
  'SITE_ANALYSIS', 'SITE_PLAN', 'FLOOR_PLAN', 'ELEVATION', 'SECTION', 'PERSPECTIVE', 'DETAIL', 'OTHER',
] as const;
export type PlateType = (typeof PLATE_TYPES)[number];

export const PLATE_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'DONE'] as const;
export type PlateStatus = (typeof PLATE_STATUSES)[number];

export const SHEET_SIZES = ['A0', 'A1', 'A2', 'A3', 'A4', '20×30 in', '15×20 in'] as const;

/** Times are UTC epoch milliseconds. Ids are UUIDs. */
export type Project = {
  id: string;
  name: string;
  subject: string;
  locationLabel: string | null;
  siteLat: number | null;
  siteLng: number | null;
  createdAt: number;
};

export type Submission = {
  id: string;
  projectId: string;
  title: string;
  dueAt: number;
  printLeadHours: number;
  completedAt: number | null;
};

export type Plate = {
  id: string;
  submissionId: string;
  name: string;
  sheetSize: string;
  scale: string;
  type: PlateType;
  status: PlateStatus;
  position: number;
};

export type ChecklistItem = {
  id: string;
  plateId: string;
  label: string;
  done: boolean;
  position: number;
};

export type Attachment = {
  id: string;
  plateId: string;
  /** Relative to the app's private document directory. */
  filePath: string;
  createdAt: number;
};
