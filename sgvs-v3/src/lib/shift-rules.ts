/**
 * Shift Schedule, Clock-In / Clock-Out Compliance & Auto Clock-Out Rules (SGVS V3)
 *
 * All shift start/end strings (HH:mm) are evaluated in Malaysia Time (UTC+8, Asia/Kuala_Lumpur),
 * ensuring identical behavior on Vercel (UTC) and local devices.
 *
 * Rules:
 * 1. Clock-In Early Window: up to 30 minutes before shiftStart -> ON_TIME
 * 2. Clock-In On-Time Grace: up to 5 minutes after shiftStart -> ON_TIME
 * 3. Clock-In Late Window: > 5 minutes after shiftStart until shiftEnd -> LATE_IN
 * 4. Outside Shift Clock-In: before (shiftStart - 30m) or after shiftEnd -> BLOCKED
 * 5. Clock-Out Too Early: before (shiftEnd - 5m) -> BLOCKED & flagged as EARLY_OUT (alert admin)
 * 6. Clock-Out On-Time Window: from (shiftEnd - 5m) to (shiftEnd + 30m) -> ON_TIME
 * 7. Clock-Out Late Window: > (shiftEnd + 30m) up to (shiftEnd + 4h) -> LATE_OUT
 * 8. Auto Clock-Out: if still clocked in >= 4 hours after shiftEnd -> AUTO_OUT at (shiftEnd + 4h)
 */

export const SHIFT_TIMEZONE_OFFSET_MINUTES = 8 * 60; // Asia/Kuala_Lumpur (UTC+8, no DST)

export const EARLY_CLOCK_IN_MINUTES = 30;
export const CLOCK_IN_GRACE_MINUTES = 5;
export const EARLY_CLOCK_OUT_GRACE_MINUTES = 5;
export const LATE_CLOCK_OUT_GRACE_MINUTES = 30;
export const AUTO_CLOCK_OUT_AFTER_HOURS = 4;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export interface ShiftWindow {
  start: Date;
  end: Date;
  earlyClockInStart: Date;
  onTimeClockInEnd: Date;
  onTimeClockOutStart: Date;
  onTimeClockOutEnd: Date;
  autoClockOutAt: Date;
}

export interface ClockInValidationResult {
  allowed: boolean;
  status: 'ON_TIME' | 'LATE_IN' | 'OUTSIDE_SHIFT';
  message: string;
  notes: string;
  shiftWindow: ShiftWindow | null;
}

export interface ClockOutEvaluationResult {
  allowed: boolean;
  status: 'EARLY_OUT' | 'ON_TIME' | 'LATE_OUT' | 'AUTO_OUT';
  shouldAutoClockOut: boolean;
  autoClockOutAt: Date;
  allowedFromTime: string;
  message: string;
  notes: string;
  shiftWindow: ShiftWindow;
}

function parseTimeHHMM(timeStr: string | undefined, fallbackHours: number, fallbackMins: number): { hours: number; mins: number } {
  if (!timeStr || !timeStr.includes(':')) {
    return { hours: fallbackHours, mins: fallbackMins };
  }
  const [hRaw, mRaw] = timeStr.trim().split(':');
  const hours = Number(hRaw);
  const mins = Number(mRaw);
  if (Number.isNaN(hours) || Number.isNaN(mins) || hours < 0 || hours > 23 || mins < 0 || mins > 59) {
    return { hours: fallbackHours, mins: fallbackMins };
  }
  return { hours, mins };
}

/**
 * Builds a UTC Date representing YYYY-MM-DD HH:mm in Malaysia time (UTC+8).
 */
function buildOffsetDate(
  year: number,
  monthIndex: number,
  day: number,
  hours: number,
  mins: number,
  offsetMinutes: number = SHIFT_TIMEZONE_OFFSET_MINUTES
): Date {
  const utcMs = Date.UTC(year, monthIndex, day, hours, mins, 0, 0) - offsetMinutes * MINUTE_MS;
  return new Date(utcMs);
}

/**
 * Returns the calendar year/month/day of `date` in the target timezone offset.
 */
function getCalendarDateInOffset(date: Date, offsetMinutes: number = SHIFT_TIMEZONE_OFFSET_MINUTES) {
  const shifted = new Date(date.getTime() + offsetMinutes * MINUTE_MS);
  return {
    year: shifted.getUTCFullYear(),
    monthIndex: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
  };
}

/**
 * Builds the full ShiftWindow for a shift anchored on a given calendar day (with optional dayDelta).
 * Handles overnight shifts (where shiftEnd <= shiftStart) automatically.
 */
function buildShiftWindowForDay(
  anchorDate: Date,
  dayDelta: number,
  shiftStartStr?: string,
  shiftEndStr?: string,
  offsetMinutes: number = SHIFT_TIMEZONE_OFFSET_MINUTES
): ShiftWindow {
  const startParsed = parseTimeHHMM(shiftStartStr, 8, 0);
  const endParsed = parseTimeHHMM(shiftEndStr, 20, 0);

  const cal = getCalendarDateInOffset(new Date(anchorDate.getTime() + dayDelta * DAY_MS), offsetMinutes);
  const start = buildOffsetDate(cal.year, cal.monthIndex, cal.day, startParsed.hours, startParsed.mins, offsetMinutes);

  let end = buildOffsetDate(cal.year, cal.monthIndex, cal.day, endParsed.hours, endParsed.mins, offsetMinutes);
  if (end.getTime() <= start.getTime()) {
    // Overnight shift (e.g. 20:00 -> 08:00 next day)
    end = new Date(end.getTime() + DAY_MS);
  }

  return {
    start,
    end,
    earlyClockInStart: new Date(start.getTime() - EARLY_CLOCK_IN_MINUTES * MINUTE_MS),
    onTimeClockInEnd: new Date(start.getTime() + CLOCK_IN_GRACE_MINUTES * MINUTE_MS),
    onTimeClockOutStart: new Date(end.getTime() - EARLY_CLOCK_OUT_GRACE_MINUTES * MINUTE_MS),
    onTimeClockOutEnd: new Date(end.getTime() + LATE_CLOCK_OUT_GRACE_MINUTES * MINUTE_MS),
    autoClockOutAt: new Date(end.getTime() + AUTO_CLOCK_OUT_AFTER_HOURS * HOUR_MS),
  };
}

export function formatTimeInShiftZone(date: Date, offsetMinutes: number = SHIFT_TIMEZONE_OFFSET_MINUTES): string {
  const shifted = new Date(date.getTime() + offsetMinutes * MINUTE_MS);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Validates whether a guard is allowed to clock in at `now`, and computes ON_TIME vs LATE_IN.
 */
export function validateClockInSchedule(
  now: Date,
  shiftStartStr?: string,
  shiftEndStr?: string,
  offsetMinutes: number = SHIFT_TIMEZONE_OFFSET_MINUTES
): ClockInValidationResult {
  const candidates = [-1, 0, 1].map((delta) =>
    buildShiftWindowForDay(now, delta, shiftStartStr, shiftEndStr, offsetMinutes)
  );

  const nowMs = now.getTime();

  // Check if now falls inside any candidate shift's allowed clock-in window: [shiftStart - 30m, shiftEnd]
  const matchingWindow = candidates.find(
    (w) => nowMs >= w.earlyClockInStart.getTime() && nowMs <= w.end.getTime()
  );

  if (!matchingWindow) {
    // Find the next upcoming shift for a helpful message
    const upcoming = candidates.find((w) => w.earlyClockInStart.getTime() > nowMs) || candidates[1];
    const openTimeStr = formatTimeInShiftZone(upcoming.earlyClockInStart, offsetMinutes);
    const shiftLabel = `${shiftStartStr || '08:00'} - ${shiftEndStr || '20:00'}`;

    return {
      allowed: false,
      status: 'OUTSIDE_SHIFT',
      message: `Clock-in is only allowed during your scheduled shift (${shiftLabel}) or up to 30 minutes before it starts (from ${openTimeStr}).`,
      notes: `Attempted clock-in outside scheduled shift (${shiftLabel})`,
      shiftWindow: upcoming,
    };
  }

  // Within [shiftStart - 30m, shiftStart + 5m] => ON_TIME
  if (nowMs <= matchingWindow.onTimeClockInEnd.getTime()) {
    const minsBeforeStart = Math.round((matchingWindow.start.getTime() - nowMs) / MINUTE_MS);
    const notes =
      minsBeforeStart > 0
        ? `Clocked in ${minsBeforeStart} minute(s) before shift start (On Time)`
        : 'Clocked in within 5-minute on-time window';

    return {
      allowed: true,
      status: 'ON_TIME',
      message: 'Clock-in verified (On Time).',
      notes,
      shiftWindow: matchingWindow,
    };
  }

  // Strictly after (shiftStart + 5m) and <= shiftEnd => LATE_IN
  const minsLate = Math.max(1, Math.ceil((nowMs - matchingWindow.start.getTime()) / MINUTE_MS));
  return {
    allowed: true,
    status: 'LATE_IN',
    message: `Clock-in recorded as LATE_IN (${minsLate} minute(s) past shift start).`,
    notes: `Arrived ${minsLate} minute(s) past scheduled shift start (${shiftStartStr || '08:00'})`,
    shiftWindow: matchingWindow,
  };
}

/**
 * Resolves the ShiftWindow associated with an existing CLOCK_IN timestamp.
 */
export function getShiftWindowForClockInTime(
  clockInTime: Date,
  shiftStartStr?: string,
  shiftEndStr?: string,
  offsetMinutes: number = SHIFT_TIMEZONE_OFFSET_MINUTES
): ShiftWindow {
  const candidates = [-1, 0, 1].map((delta) =>
    buildShiftWindowForDay(clockInTime, delta, shiftStartStr, shiftEndStr, offsetMinutes)
  );
  const inMs = clockInTime.getTime();

  // Exact match within [shiftStart - 30m, shiftEnd]
  const exact = candidates.find(
    (w) => inMs >= w.earlyClockInStart.getTime() && inMs <= w.end.getTime()
  );
  if (exact) return exact;

  // Fallback for legacy logs created before strict shift enforcement (or after admin edits shift times):
  // Never match a future shift whose early clock-in window hasn't even opened yet.
  // Instead pick the most recent shift that has already opened (earlyClockInStart <= clockInTime).
  const startedOrOpened = candidates.filter((w) => w.earlyClockInStart.getTime() <= inMs);
  if (startedOrOpened.length > 0) {
    return startedOrOpened[startedOrOpened.length - 1];
  }
  return candidates[0];
}

export interface ActiveShiftReminder {
  type: 'SHIFT_STARTING' | 'SHIFT_ENDING';
  minsRemaining: number;
  reminderKey: string;
  shiftLabel: string;
}

/**
 * Checks whether an in-app shift reminder should be shown right now:
 * - SHIFT_STARTING: guard is NOT clocked in and now is within [shiftStart - 30m, shiftStart + 5m]
 * - SHIFT_ENDING: guard IS clocked in and now is within [shiftEnd - 5m, shiftEnd + 30m]
 */
export function getActiveShiftReminder(
  now: Date,
  isClockedIn: boolean,
  clockInTime: Date | null | undefined,
  shiftStartStr?: string,
  shiftEndStr?: string,
  offsetMinutes: number = SHIFT_TIMEZONE_OFFSET_MINUTES
): ActiveShiftReminder | null {
  const nowMs = now.getTime();
  const shiftLabel = `${shiftStartStr || '08:00'} - ${shiftEndStr || '20:00'}`;

  if (!isClockedIn) {
    const candidates = [-1, 0, 1].map((delta) =>
      buildShiftWindowForDay(now, delta, shiftStartStr, shiftEndStr, offsetMinutes)
    );
    const startingSoon = candidates.find(
      (w) => nowMs >= w.earlyClockInStart.getTime() && nowMs <= w.onTimeClockInEnd.getTime()
    );
    if (startingSoon) {
      const minsRemaining = Math.max(0, Math.ceil((startingSoon.start.getTime() - nowMs) / MINUTE_MS));
      return {
        type: 'SHIFT_STARTING',
        minsRemaining,
        reminderKey: `start-${startingSoon.start.toISOString()}`,
        shiftLabel,
      };
    }
    return null;
  }

  if (clockInTime) {
    const shiftWindow = getShiftWindowForClockInTime(clockInTime, shiftStartStr, shiftEndStr, offsetMinutes);
    if (
      nowMs >= shiftWindow.onTimeClockOutStart.getTime() &&
      nowMs <= shiftWindow.onTimeClockOutEnd.getTime()
    ) {
      const minsRemaining = Math.max(0, Math.ceil((shiftWindow.end.getTime() - nowMs) / MINUTE_MS));
      return {
        type: 'SHIFT_ENDING',
        minsRemaining,
        reminderKey: `end-${shiftWindow.end.toISOString()}`,
        shiftLabel,
      };
    }
  }

  return null;
}

export interface PatrolAccessResult {
  allowed: boolean;
  reason: 'ALLOWED' | 'NOT_CLOCKED_IN' | 'SHIFT_ENDED';
  message: string;
}

/**
 * Validates whether a guard is allowed to start a patrol tour at `now`.
 * Blocked if:
 * 1. Guard is not currently clocked in
 * 2. Current time is past the end of their scheduled shift
 */
export function validatePatrolAccess(
  now: Date,
  isClockedIn: boolean,
  clockInTime: Date | null | undefined,
  shiftStartStr?: string,
  shiftEndStr?: string,
  offsetMinutes: number = SHIFT_TIMEZONE_OFFSET_MINUTES
): PatrolAccessResult {
  if (!isClockedIn || !clockInTime) {
    return {
      allowed: false,
      reason: 'NOT_CLOCKED_IN',
      message: 'You must clock in first before starting a patrol tour.',
    };
  }

  const shiftWindow = getShiftWindowForClockInTime(clockInTime, shiftStartStr, shiftEndStr, offsetMinutes);
  if (now.getTime() > shiftWindow.end.getTime()) {
    const shiftLabel = `${shiftStartStr || '08:00'} - ${shiftEndStr || '20:00'}`;
    return {
      allowed: false,
      reason: 'SHIFT_ENDED',
      message: `Your scheduled shift (${shiftLabel}) has ended. You cannot start a patrol tour after shift end — please clock out.`,
    };
  }

  return {
    allowed: true,
    reason: 'ALLOWED',
    message: 'Patrol tour allowed.',
  };
}

/**
 * Evaluates a clock-out at `now` for an active shift that started at `clockInTime`.
 */
export function evaluateClockOutSchedule(
  now: Date,
  clockInTime: Date,
  shiftStartStr?: string,
  shiftEndStr?: string,
  offsetMinutes: number = SHIFT_TIMEZONE_OFFSET_MINUTES
): ClockOutEvaluationResult {
  const shiftWindow = getShiftWindowForClockInTime(clockInTime, shiftStartStr, shiftEndStr, offsetMinutes);
  const nowMs = now.getTime();
  const allowedFromTime = formatTimeInShiftZone(shiftWindow.onTimeClockOutStart, offsetMinutes);

  // >= 4 hours after shift end -> AUTO_OUT
  // Ensure autoClockOutAt is always at least 1 second after clockInTime (for legacy off-shift logs)
  if (nowMs >= shiftWindow.autoClockOutAt.getTime()) {
    const safeAutoOutAt = new Date(Math.max(shiftWindow.autoClockOutAt.getTime(), clockInTime.getTime() + 1000));
    return {
      allowed: true,
      status: 'AUTO_OUT',
      shouldAutoClockOut: true,
      autoClockOutAt: safeAutoOutAt,
      allowedFromTime,
      message: 'Shift exceeded 4 hours past end time and was recorded as AUTO_OUT.',
      notes: `Automatically clocked out 4 hours after scheduled shift end (${shiftEndStr || '20:00'})`,
      shiftWindow,
    };
  }

  // Before (shiftEnd - 5m) -> BLOCKED & flagged as EARLY_OUT
  if (nowMs < shiftWindow.onTimeClockOutStart.getTime()) {
    const minsEarly = Math.max(1, Math.ceil((shiftWindow.end.getTime() - nowMs) / MINUTE_MS));
    return {
      allowed: false,
      status: 'EARLY_OUT',
      shouldAutoClockOut: false,
      autoClockOutAt: shiftWindow.autoClockOutAt,
      allowedFromTime,
      message: `Clock-out blocked! You can only clock out 5 minutes before your shift ends (from ${allowedFromTime}). Admin has been alerted about this EARLY_OUT attempt.`,
      notes: `Blocked early clock-out attempt: ${minsEarly} minute(s) before shift end (${shiftEndStr || '20:00'}; allowed from ${allowedFromTime})`,
      shiftWindow,
    };
  }

  // [shiftEnd - 5m, shiftEnd + 30m] -> ON_TIME
  if (nowMs <= shiftWindow.onTimeClockOutEnd.getTime()) {
    return {
      allowed: true,
      status: 'ON_TIME',
      shouldAutoClockOut: false,
      autoClockOutAt: shiftWindow.autoClockOutAt,
      allowedFromTime,
      message: 'Clock-out verified (On Time).',
      notes: 'Clocked out within on-time window (5m before to 30m after shift end)',
      shiftWindow,
    };
  }

  // > (shiftEnd + 30m) and < (shiftEnd + 4h) -> LATE_OUT
  const minsLate = Math.max(1, Math.round((nowMs - shiftWindow.end.getTime()) / MINUTE_MS));
  return {
    allowed: true,
    status: 'LATE_OUT',
    shouldAutoClockOut: false,
    autoClockOutAt: shiftWindow.autoClockOutAt,
    allowedFromTime,
    message: `Clock-out recorded as LATE_OUT (${minsLate} minute(s) after shift end).`,
    notes: `Clocked out ${minsLate} minute(s) after scheduled shift end (${shiftEndStr || '20:00'})`,
    shiftWindow,
  };
}
