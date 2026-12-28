import type { RxStatus } from '@/data/prescription';

/** One result as AI read it off a report, for her to check. */
export interface ReportResult {
  name: string;
  value: string;
  unit: string;
  /** the range printed beside it */
  range: string;
  /** against that range, nothing more */
  mark: 'low' | 'high' | 'none';
  /** the day of the test */
  on: string;
  /** what it is among her own readings; null when it does not go there */
  measure: string | null;
  /** hard to read on the paper */
  unclear: boolean;
}
export interface ReportFound { on: string; forChild: boolean; results: ReportResult[]; findings: string[] }

/** What she left on the list. */
export interface ReportTaken { on: string; forChild: boolean; results: (Omit<ReportResult, 'measure' | 'unclear'> & { logged: boolean })[]; findings: string[] }

/** Papers read together, that she has not dealt with yet. */
export interface ReportReading {
  id: string;
  status: 'reading' | 'ready' | 'nothing' | 'too-long' | 'unavailable';
  documentIds: string[];
  titles: string[];
  found: ReportFound | null;
}
export interface ReportState { status: RxStatus; left: number; readings: ReportReading[] }

export interface ReportConfirm { on: string; results: { n: number; value: string; log: boolean }[]; findings: number[] }

export const REPORT_SAVED = 'report-saved';
/** detail: how many wait for her to check them */
export const REPORT_READY = 'report-ready';
