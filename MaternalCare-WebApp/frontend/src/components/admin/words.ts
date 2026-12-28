/** The keys the server counts by, in words. */
export const FEATURE: Record<string, string> = {
  log: 'Daily log', readings: 'Readings', symptoms: 'Symptoms', child: 'Child log', chat: 'Chat with a doctor', community: 'Community', documents: 'Documents', visits: 'Booked a visit', calls: 'Consultation call', ai: 'AI suggestions', companion: 'AI companion',
};
export const STAGE: Record<string, string> = {
  planning: 'Planning', pregnant: 'Pregnant', 'new-mother': 'New mother', parent: 'Parent', loss: 'After a loss', general: 'Not chosen',
};
export const LANGUAGE: Record<string, string> = { en: 'English', bn: 'Bangla' };
export const AGE: Record<string, string> = {
  under25: 'Under 25', '25to29': '25 to 29', '30to34': '30 to 34', '35to39': '35 to 39', '40up': '40 and over', unknown: 'Not given',
};
export const LEAVE_REASON: Record<string, string> = {
  'no-longer-needed': 'No longer needed', privacy: 'Privacy concerns', 'not-useful': 'Not useful', 'too-many-notifications': 'Too many reminders', switching: 'Using something else', other: 'Another reason', unspecified: 'No reason given',
};
export const REPORT_REASON: Record<string, string> = {
  'medical-misinformation': 'Unsafe medical advice', harassment: 'Harassment', privacy: 'Privacy', spam: 'Spam', explicit: 'Explicit content', other: 'Another reason',
};
export const CANCEL_REASON: Record<string, string> = {
  unwell: 'Unwell', clash: 'Something clashed', 'no-transport': 'Could not get there', cost: 'Cost', 'seen-elsewhere': 'Seen somewhere else', 'no-longer-needed': 'No longer needed', 'care-ended': 'Care with the doctor ended', emergency: 'Called to an emergency', 'clinic-closed': 'Clinic closed', 'wrong-specialty': 'Needs another specialty', 'needs-sooner': 'Should be seen sooner', other: 'Another reason', none: 'No reason given',
};
export const METHOD: Record<string, string> = { bkash: 'bKash', nagad: 'Nagad', card: 'Card' };
export const AI_KIND: Record<string, string> = {
  everyday: 'Everyday suggestions', review: 'Reviews for doctors', vaccine: 'Vaccine explanations', exercise: 'Exercise explanations', call: 'Call summaries', companion: 'Companion messages', check: 'Checks',
};
export const VISIT_STATUS: Record<string, string> = {
  requested: 'Waiting', accepted: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled', declined: 'Declined',
};
