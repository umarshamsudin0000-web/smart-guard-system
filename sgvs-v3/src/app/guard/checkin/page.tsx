'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  MapPin,
  Clock,
  CheckCircle,
  AlertTriangle,
  LogOut,
  History,
  RefreshCw,
  Compass,
  ArrowRight,
  ShieldCheck,
  ShieldAlert,
  BookOpen,
  X,
  Lock,
  Bell,
  BellRing,
} from 'lucide-react';
import OfflineBanner from '@/components/OfflineBanner';
import CameraCapture from '@/components/CameraCapture';
import GuardLanguageSwitcher from '@/components/GuardLanguageSwitcher';
import GuardSosButton from '@/components/GuardSosButton';
import { calculateDistance } from '@/lib/geofence';
import { saveToOfflineQueue } from '@/lib/offline-sync';
import {
  validateClockInSchedule,
  evaluateClockOutSchedule,
  validatePatrolAccess,
  formatTimeInShiftZone,
  getActiveShiftReminder,
} from '@/lib/shift-rules';
import { useGuardLanguage } from '@/lib/guard-i18n';
import {
  playReminderChime,
  sendBrowserNotification,
  getBrowserNotificationStatus,
  requestBrowserNotificationPermission,
  syncAndroidApkShiftReminders,
  cancelAndroidApkShiftReminders,
  isRunningInsideAndroidApk,
} from '@/lib/shift-notifications';

interface GuardSession {
  id: string;
  name: string;
  phone?: string;
  activePostId: string;
  postName: string;
  postLat: number;
  postLng: number;
  postRadius: number;
  shiftStart: string;
  shiftEnd: string;
}

interface PopupAlert {
  title: string;
  message: string;
  badge?: string;
  variant: 'danger' | 'warning';
  showRefreshGps?: boolean;
}

export default function GuardCheckin() {
  const router = useRouter();
  const { lang, t } = useGuardLanguage();
  const [guard, setGuard] = useState<GuardSession | null>(null);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>('default');
  const [dismissedReminderKey, setDismissedReminderKey] = useState<string | null>(null);
  const [insideApk, setInsideApk] = useState(false);

  // Real GPS State
  const [currentLat, setCurrentLat] = useState<number | null>(null);
  const [currentLng, setCurrentLng] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number>(5);
  const [distance, setDistance] = useState<number | null>(null);
  const [isWithin, setIsWithin] = useState<boolean>(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsErrorKey, setGpsErrorKey] = useState<'gpsUnavailable' | 'gpsUnsupported' | null>(null);

  // Live clock tick (updates shift window hint every 30s)
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  // Attendance Status
  const [todayRecord, setTodayRecord] = useState<{
    clockInTime?: string;
    clockOutTime?: string;
    status?: string;
    lastType?: string;
    isClockedIn: boolean;
  }>({
    isClockedIn: false,
  });

  // Camera, Popup & Submission State
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [actionType, setActionType] = useState<'CLOCK_IN' | 'CLOCK_OUT'>('CLOCK_IN');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [popupAlert, setPopupAlert] = useState<PopupAlert | null>(null);

  useEffect(() => {
    setNotifPerm(getBrowserNotificationStatus());
    setInsideApk(isRunningInsideAndroidApk());
    const timer = setInterval(() => setNowTick(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Load Guard Session & sync latest post/shift config from server
  useEffect(() => {
    const raw = localStorage.getItem('sgvs_guard_session');
    if (!raw) {
      router.push('/guard/login');
      return;
    }
    try {
      const parsed: GuardSession = JSON.parse(raw);
      setGuard(parsed);

      fetch('/api/guards')
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.guards)) {
            const latest = data.guards.find((g: any) => g.id.toUpperCase() === parsed.id.toUpperCase());
            if (latest && latest.postLat != null && latest.postLng != null) {
              const updated: GuardSession = {
                ...parsed,
                name: latest.name || parsed.name,
                activePostId: latest.activePostId || parsed.activePostId,
                postName: latest.postName || parsed.postName,
                postLat: latest.postLat,
                postLng: latest.postLng,
                postRadius: latest.postRadius || parsed.postRadius,
                shiftStart: latest.shiftStart || parsed.shiftStart,
                shiftEnd: latest.shiftEnd || parsed.shiftEnd,
              };
              localStorage.setItem('sgvs_guard_session', JSON.stringify(updated));
              setGuard(updated);
            }
          }
        })
        .catch(() => {});
    } catch {
      router.push('/guard/login');
    }
  }, [router]);

  // Acquire Real Device GPS
  const requestRealLocation = useCallback(
    (targetGuard?: GuardSession) => {
      const g = targetGuard || guard;
      if (!g) return;

      setGpsLoading(true);
      setGpsErrorKey(null);

      if (typeof window !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            const acc = Math.round(pos.coords.accuracy || 6);

            setCurrentLat(lat);
            setCurrentLng(lng);
            setAccuracy(acc);

            const dist = Math.round(calculateDistance(lat, lng, g.postLat, g.postLng));
            setDistance(dist);
            setIsWithin(dist <= g.postRadius);
            setGpsLoading(false);
          },
          (err) => {
            console.warn('Geolocation error:', err);
            setGpsLoading(false);
            setCurrentLat(null);
            setCurrentLng(null);
            setDistance(null);
            setIsWithin(false);
            setGpsErrorKey('gpsUnavailable');
          },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
        );
      } else {
        setGpsLoading(false);
        setCurrentLat(null);
        setCurrentLng(null);
        setDistance(null);
        setIsWithin(false);
        setGpsErrorKey('gpsUnsupported');
      }
    },
    [guard]
  );

  const checkRecentAttendance = useCallback(async (guardId: string) => {
    try {
      const res = await fetch(`/api/attendance?guardId=${guardId}&limit=10`);
      const data = await res.json();
      if (data.success && Array.isArray(data.logs)) {
        const latestValid = data.logs.find((l: any) => l.type === 'CLOCK_IN' || l.type === 'CLOCK_OUT');
        if (latestValid) {
          const isClockedIn = latestValid.type === 'CLOCK_IN';
          setTodayRecord({
            clockInTime: isClockedIn ? latestValid.timestamp : undefined,
            clockOutTime: !isClockedIn ? latestValid.timestamp : undefined,
            status: latestValid.status,
            lastType: latestValid.type,
            isClockedIn,
          });
        } else {
          setTodayRecord({ isClockedIn: false });
        }
      }
    } catch (e) {
      console.warn('Could not fetch recent logs:', e);
    }
  }, []);

  useEffect(() => {
    if (guard) {
      requestRealLocation(guard);
      checkRecentAttendance(guard.id);
    }
  }, [guard, requestRealLocation, checkRecentAttendance]);

  // Sync native Android APK lock-screen reminders whenever guard, shift, or language changes
  useEffect(() => {
    if (!guard) return;
    syncAndroidApkShiftReminders({
      guardId: guard.id,
      guardName: guard.name,
      postName: guard.postName,
      shiftStart: guard.shiftStart,
      shiftEnd: guard.shiftEnd,
      lang,
      isClockedIn: todayRecord.isClockedIn,
    });
  }, [guard, lang, todayRecord.isClockedIn]);

  // Fire in-app audio chime & browser notification once per active shift reminder window
  const activeReminder = guard
    ? getActiveShiftReminder(
        nowTick,
        todayRecord.isClockedIn,
        todayRecord.clockInTime ? new Date(todayRecord.clockInTime) : null,
        guard.shiftStart,
        guard.shiftEnd
      )
    : null;

  useEffect(() => {
    if (!activeReminder) return;
    const storageKey = `sgvs_reminded_${activeReminder.reminderKey}`;
    if (typeof window !== 'undefined' && !sessionStorage.getItem(storageKey)) {
      sessionStorage.setItem(storageKey, '1');
      playReminderChime();
      const title =
        activeReminder.type === 'SHIFT_STARTING'
          ? t('reminderShiftStartingTitle')
          : t('reminderShiftEndingTitle');
      const body =
        activeReminder.type === 'SHIFT_STARTING'
          ? activeReminder.minsRemaining > 0
            ? t('reminderShiftStartingBody', {
                shift: activeReminder.shiftLabel,
                mins: activeReminder.minsRemaining,
              })
            : t('reminderShiftStartedBody', { shift: activeReminder.shiftLabel })
          : activeReminder.minsRemaining > 0
          ? t('reminderShiftEndingBody', {
              shift: activeReminder.shiftLabel,
              mins: activeReminder.minsRemaining,
            })
          : t('reminderShiftEndedBody', { shift: activeReminder.shiftLabel });
      sendBrowserNotification(title, body);
    }
  }, [activeReminder, t]);

  const handleEnableBrowserAlerts = async () => {
    const result = await requestBrowserNotificationPermission();
    setNotifPerm(result);
    if (result === 'granted') {
      playReminderChime();
    }
  };

  const handleLogout = () => {
    cancelAndroidApkShiftReminders();
    localStorage.removeItem('sgvs_guard_session');
    router.push('/guard/login');
  };

  // Report out-of-bounds clock-in attempt to backend so Admin is immediately alerted
  const reportOutOfBoundsAttempt = async (g: GuardSession, lat: number, lng: number, dist: number) => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guardId: g.id,
          postId: g.activePostId,
          type: 'CLOCK_IN',
          latitude: lat,
          longitude: lng,
          accuracy,
          selfieBase64: null,
          isMockLocation: 0,
          clientTimestamp: new Date().toISOString(),
        }),
      });
      const data = await res.json();
      setPopupAlert({
        badge: t('badgeAdminAlerted'),
        title: t('titleOutOfBounds'),
        message: t('msgOutOfBounds', {
          post: g.postName,
          radius: data.radius ?? g.postRadius,
          distance: data.distance ?? dist,
        }),
        variant: 'danger',
        showRefreshGps: true,
      });
    } catch {
      setPopupAlert({
        badge: t('badgeOutOfBounds'),
        title: t('titleOutOfBounds'),
        message: t('msgOutOfBounds', {
          post: g.postName,
          radius: g.postRadius,
          distance: dist,
        }),
        variant: 'danger',
        showRefreshGps: true,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Report early clock-out attempt to backend so Admin is immediately alerted (EARLY_OUT)
  const reportEarlyClockOutAttempt = async (g: GuardSession, allowedFromTime: string) => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guardId: g.id,
          postId: g.activePostId,
          type: 'CLOCK_OUT',
          latitude: currentLat !== null ? currentLat : g.postLat,
          longitude: currentLng !== null ? currentLng : g.postLng,
          accuracy,
          selfieBase64: null,
          isMockLocation: 0,
          clientTimestamp: new Date().toISOString(),
        }),
      });
      const data = await res.json();
      setPopupAlert({
        badge: t('badgeEarlyOut'),
        title: t('titleEarlyOut'),
        message: t('msgEarlyOut', { time: data.allowedFromTime || allowedFromTime }),
        variant: 'danger',
      });
    } catch {
      setPopupAlert({
        badge: t('badgeEarlyOut'),
        title: t('titleEarlyOut'),
        message: t('msgEarlyOut', { time: allowedFromTime }),
        variant: 'danger',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartCapture = async (type: 'CLOCK_IN' | 'CLOCK_OUT') => {
    if (!guard || isSubmitting) return;
    setFeedbackMsg(null);

    if (type === 'CLOCK_IN') {
      if (currentLat === null || currentLng === null || distance === null) {
        setPopupAlert({
          badge: t('badgeGpsRequired'),
          title: t('titleGpsRequired'),
          message: t('msgGpsRequired'),
          variant: 'warning',
          showRefreshGps: true,
        });
        return;
      }

      if (!isWithin) {
        await reportOutOfBoundsAttempt(guard, currentLat, currentLng, distance);
        return;
      }

      const scheduleCheck = validateClockInSchedule(new Date(), guard.shiftStart, guard.shiftEnd);
      if (!scheduleCheck.allowed) {
        const openTime = scheduleCheck.shiftWindow
          ? formatTimeInShiftZone(scheduleCheck.shiftWindow.earlyClockInStart)
          : guard.shiftStart;
        setPopupAlert({
          badge: t('badgeOutsideShift'),
          title: t('titleOutsideShift'),
          message: t('msgOutsideShift', {
            shift: `${guard.shiftStart} - ${guard.shiftEnd}`,
            time: openTime,
          }),
          variant: 'warning',
        });
        return;
      }
    }

    if (type === 'CLOCK_OUT') {
      if (!todayRecord.isClockedIn) {
        setPopupAlert({
          badge: t('badgeNotClockedIn'),
          title: t('titleNotClockedIn'),
          message: t('msgNotClockedIn'),
          variant: 'warning',
        });
        return;
      }

      if (todayRecord.clockInTime) {
        const outCheck = evaluateClockOutSchedule(
          new Date(),
          new Date(todayRecord.clockInTime),
          guard.shiftStart,
          guard.shiftEnd
        );
        if (!outCheck.allowed && outCheck.status === 'EARLY_OUT') {
          await reportEarlyClockOutAttempt(guard, outCheck.allowedFromTime);
          return;
        }
      }
    }

    setActionType(type);
    setIsCameraOpen(true);
  };

  const handleSubmitAttendance = async (
    watermarkedPhotoBase64: string,
    liveFaceDescriptor?: number[] | null
  ) => {
    if (!guard) return;

    setIsCameraOpen(false);
    setIsSubmitting(true);
    setFeedbackMsg(null);

    const latToSubmit = currentLat !== null ? currentLat : guard.postLat;
    const lngToSubmit = currentLng !== null ? currentLng : guard.postLng;

    const payload = {
      id: `OFFLINE-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
      guardId: guard.id,
      postId: guard.activePostId,
      type: actionType,
      latitude: latToSubmit,
      longitude: lngToSubmit,
      accuracy: accuracy,
      selfieBase64: watermarkedPhotoBase64,
      liveFaceDescriptor: liveFaceDescriptor || null,
      isMockLocation: 0,
      clientTimestamp: new Date().toISOString(),
    };

    if (!navigator.onLine) {
      saveToOfflineQueue(payload);
      setIsSubmitting(false);
      setFeedbackMsg({
        type: 'warning',
        text: t('msgOfflineQueued'),
      });
      setTodayRecord({
        isClockedIn: actionType === 'CLOCK_IN',
        clockInTime: actionType === 'CLOCK_IN' ? payload.clientTimestamp : undefined,
        clockOutTime: actionType === 'CLOCK_OUT' ? payload.clientTimestamp : undefined,
      });
      return;
    }

    try {
      const res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (data.success) {
        const logStatus = data.log?.status;
        const isWarnStatus = logStatus === 'LATE_IN' || logStatus === 'LATE_OUT' || logStatus === 'AUTO_OUT';
        let translatedSuccess = data.message;
        if (actionType === 'CLOCK_IN') {
          translatedSuccess = logStatus === 'LATE_IN' ? t('msgClockInSuccessLate') : t('msgClockInSuccessOnTime');
        } else {
          translatedSuccess =
            logStatus === 'AUTO_OUT'
              ? t('msgClockOutSuccessAuto')
              : logStatus === 'LATE_OUT'
              ? t('msgClockOutSuccessLate')
              : t('msgClockOutSuccessOnTime');
        }
        setFeedbackMsg({
          type: isWarnStatus ? 'warning' : 'success',
          text: translatedSuccess,
        });
        await checkRecentAttendance(guard.id);
      } else if (data.blocked) {
        const isDanger =
          data.reason === 'OUT_OF_BOUNDS' ||
          data.reason === 'MOCK_LOCATION' ||
          data.reason === 'EARLY_OUT' ||
          data.reason === 'FACE_MISMATCH';

        const shiftStr = `${guard.shiftStart} - ${guard.shiftEnd}`;
        let translatedMsg = data.message || t('titleActionBlocked');
        if (data.reason === 'FACE_MISMATCH') {
          translatedMsg = t('msgFaceMismatch', {
            name: guard.name,
            score: data.similarityPct ?? 0,
          });
        } else if (data.reason === 'OUT_OF_BOUNDS') {
          translatedMsg = t('msgOutOfBounds', {
            post: guard.postName,
            radius: data.radius ?? guard.postRadius,
            distance: data.distance ?? distance ?? 0,
          });
        } else if (data.reason === 'MOCK_LOCATION') {
          translatedMsg = t('msgMockLocation');
        } else if (data.reason === 'EARLY_OUT') {
          translatedMsg = t('msgEarlyOut', { time: data.allowedFromTime || guard.shiftEnd });
        } else if (data.reason === 'OUTSIDE_SHIFT') {
          const check = validateClockInSchedule(new Date(), guard.shiftStart, guard.shiftEnd);
          const openTime = check.shiftWindow ? formatTimeInShiftZone(check.shiftWindow.earlyClockInStart) : guard.shiftStart;
          translatedMsg = t('msgOutsideShift', { shift: shiftStr, time: openTime });
        } else if (data.reason === 'NOT_CLOCKED_IN') {
          translatedMsg = t('msgNotClockedIn');
        } else if (data.reason === 'ALREADY_CLOCKED_IN') {
          translatedMsg = t('msgAlreadyClockedIn');
        } else if (data.reason === 'ALREADY_AUTO_OUT') {
          translatedMsg = t('msgAlreadyAutoOut');
        }

        setPopupAlert({
          badge:
            data.reason === 'FACE_MISMATCH'
              ? t('badgeFaceMismatch')
              : data.reason === 'EARLY_OUT'
              ? t('badgeEarlyOut')
              : data.reason === 'OUT_OF_BOUNDS' || data.reason === 'MOCK_LOCATION'
              ? t('badgeAdminAlerted')
              : data.reason === 'OUTSIDE_SHIFT'
              ? t('badgeOutsideShift')
              : t('badgeActionBlocked'),
          title:
            data.reason === 'FACE_MISMATCH'
              ? t('titleFaceMismatch')
              : data.reason === 'EARLY_OUT'
              ? t('titleEarlyOut')
              : data.reason === 'OUT_OF_BOUNDS'
              ? t('titleOutOfBounds')
              : data.reason === 'OUTSIDE_SHIFT'
              ? t('titleOutsideShift')
              : t('titleActionBlocked'),
          message: translatedMsg,
          variant: isDanger ? 'danger' : 'warning',
          showRefreshGps: data.reason === 'OUT_OF_BOUNDS',
        });
        await checkRecentAttendance(guard.id);
      } else {
        setFeedbackMsg({ type: 'error', text: data.message || 'Submission error.' });
      }
    } catch {
      saveToOfflineQueue(payload);
      setFeedbackMsg({
        type: 'warning',
        text: t('msgNetworkQueued'),
      });
      setTodayRecord({
        isClockedIn: actionType === 'CLOCK_IN',
        clockInTime: actionType === 'CLOCK_IN' ? payload.clientTimestamp : undefined,
        clockOutTime: actionType === 'CLOCK_OUT' ? payload.clientTimestamp : undefined,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!guard) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <RefreshCw className="w-8 h-8 text-sky-600 animate-spin" />
      </div>
    );
  }

  const shiftLabel = `${guard.shiftStart} - ${guard.shiftEnd}`;
  const clockInPreview = validateClockInSchedule(nowTick, guard.shiftStart, guard.shiftEnd);
  const clockOutPreview =
    todayRecord.isClockedIn && todayRecord.clockInTime
      ? evaluateClockOutSchedule(nowTick, new Date(todayRecord.clockInTime), guard.shiftStart, guard.shiftEnd)
      : null;
  const patrolAccess = validatePatrolAccess(
    nowTick,
    todayRecord.isClockedIn,
    todayRecord.clockInTime ? new Date(todayRecord.clockInTime) : null,
    guard.shiftStart,
    guard.shiftEnd
  );

  const handleStartPatrolTour = () => {
    const liveCheck = validatePatrolAccess(
      new Date(),
      todayRecord.isClockedIn,
      todayRecord.clockInTime ? new Date(todayRecord.clockInTime) : null,
      guard.shiftStart,
      guard.shiftEnd
    );
    if (!liveCheck.allowed) {
      setPopupAlert({
        badge: liveCheck.reason === 'NOT_CLOCKED_IN' ? t('badgePatrolClockInReq') : t('badgePatrolShiftEnded'),
        title: t('titlePatrolBlocked'),
        message:
          liveCheck.reason === 'NOT_CLOCKED_IN'
            ? t('msgPatrolNotClockedIn')
            : t('msgPatrolShiftEnded', { shift: shiftLabel }),
        variant: 'warning',
      });
      return;
    }
    router.push('/guard/patrol');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between max-w-md mx-auto w-full text-slate-900 shadow-xl">
      <OfflineBanner onSyncComplete={() => checkRecentAttendance(guard.id)} />

      {/* Top Officer Bar */}
      <header className="px-4 py-3 bg-white border-b border-slate-200 sticky top-0 z-20 shadow-xs space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-700 font-extrabold text-xs flex items-center justify-center font-mono border border-sky-100 shrink-0">
              {guard.id.slice(-3)}
            </div>
            <div className="min-w-0">
              <h1 className="text-xs font-bold text-slate-900 leading-tight truncate">{guard.name}</h1>
              <p className="text-[10px] text-slate-500 font-medium truncate">
                {t('postPrefix')}: {guard.postName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <Link
              href="/admin/guide"
              className="p-2 text-slate-500 hover:text-sky-600 hover:bg-slate-50 rounded-xl transition"
              title="System Guide"
            >
              <BookOpen className="w-4 h-4" />
            </Link>
            <button
              onClick={() => router.push('/guard/history')}
              className="p-2 text-slate-500 hover:text-sky-600 hover:bg-slate-50 rounded-xl transition"
              title={t('activityHistory')}
            >
              <History className="w-4 h-4" />
            </button>
            <button
              onClick={handleLogout}
              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-Language Switcher + Shift Alerts Bar */}
        <div className="flex items-center justify-between pt-0.5 gap-2">
          {!insideApk && notifPerm !== 'unsupported' ? (
            notifPerm === 'granted' ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-lg">
                <BellRing className="w-3 h-3" />
                {t('reminderAlertsActive')}
              </span>
            ) : (
              <button
                type="button"
                onClick={handleEnableBrowserAlerts}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2 py-1 rounded-lg transition"
              >
                <Bell className="w-3 h-3" />
                {t('reminderEnableAlerts')}
              </button>
            )
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-lg">
              <BellRing className="w-3 h-3" />
              {t('reminderAlertsActive')}
            </span>
          )}
          <GuardLanguageSwitcher compact />
        </div>
      </header>

      {/* Main Action Workspace */}
      <main className="p-4 flex-1 space-y-4">
        {/* Live Shift Reminder Banner (30m before shift start / 5m before shift end) */}
        {activeReminder && dismissedReminderKey !== activeReminder.reminderKey && (
          <div
            className={`p-4 rounded-2xl border shadow-sm flex items-start gap-3 ${
              activeReminder.type === 'SHIFT_STARTING'
                ? 'bg-sky-50 border-sky-200 text-sky-900'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                activeReminder.type === 'SHIFT_STARTING'
                  ? 'bg-sky-600 text-white'
                  : 'bg-amber-500 text-white'
              }`}
            >
              <BellRing className="w-4 h-4 animate-bounce" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-xs font-extrabold uppercase tracking-wider">
                {activeReminder.type === 'SHIFT_STARTING'
                  ? t('reminderShiftStartingTitle')
                  : t('reminderShiftEndingTitle')}
              </h3>
              <p className="text-xs mt-0.5 leading-relaxed">
                {activeReminder.type === 'SHIFT_STARTING'
                  ? activeReminder.minsRemaining > 0
                    ? t('reminderShiftStartingBody', {
                        shift: activeReminder.shiftLabel,
                        mins: activeReminder.minsRemaining,
                      })
                    : t('reminderShiftStartedBody', { shift: activeReminder.shiftLabel })
                  : activeReminder.minsRemaining > 0
                  ? t('reminderShiftEndingBody', {
                      shift: activeReminder.shiftLabel,
                      mins: activeReminder.minsRemaining,
                    })
                  : t('reminderShiftEndedBody', { shift: activeReminder.shiftLabel })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDismissedReminderKey(activeReminder.reminderKey)}
              className="p-1 rounded-lg opacity-60 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {/* Feedback Alert */}
        {feedbackMsg && (
          <div
            className={`p-3.5 rounded-2xl text-xs font-semibold flex items-start gap-2 shadow-xs ${
              feedbackMsg.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : feedbackMsg.type === 'warning'
                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
          >
            {feedbackMsg.type === 'success' ? (
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 leading-relaxed">{feedbackMsg.text}</div>
          </div>
        )}

        {/* Real GPS Geofence Radar Card */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-sky-600" />
              {t('liveGeofenceRadar')}
            </span>

            <button
              onClick={() => requestRealLocation()}
              disabled={gpsLoading}
              className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 font-semibold text-[11px] flex items-center gap-1 border border-slate-200"
            >
              <RefreshCw className={`w-3 h-3 text-sky-600 ${gpsLoading ? 'animate-spin' : ''}`} />
              {t('refreshGps')}
            </button>
          </div>

          <div className="flex items-center justify-between my-2">
            <div>
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`text-3xl font-black ${
                    distance === null ? 'text-slate-400' : isWithin ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {distance === null ? '--' : `${distance}m`}
                </span>
                <span className="text-xs text-slate-400 font-semibold">{t('fromPostCenter')}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {t('postFenceLimit')}: <b>{guard.postRadius}m</b> • {t('accuracy')}: ±{accuracy}m
              </p>
            </div>

            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold shadow-xs ${
                distance === null
                  ? 'bg-slate-50 text-slate-400 border border-slate-200'
                  : isWithin
                  ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                  : 'bg-rose-50 text-rose-600 border border-rose-200'
              }`}
            >
              {isWithin ? <ShieldCheck className="w-6 h-6" /> : <AlertTriangle className="w-6 h-6" />}
            </div>
          </div>

          {/* Status Badge */}
          <div
            className={`mt-3 py-2 px-3 rounded-xl text-center text-xs font-bold ${
              distance === null
                ? 'bg-slate-100 text-slate-600 border border-slate-200'
                : isWithin
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-rose-50 text-rose-700 border border-rose-200'
            }`}
          >
            {distance === null
              ? t('waitingGps')
              : isWithin
              ? t('insidePerimeter')
              : t('outsidePerimeterBlocked')}
          </div>

          {gpsErrorKey && (
            <p className="text-[10px] text-rose-600 mt-2 text-center font-medium">{t(gpsErrorKey)}</p>
          )}
        </div>

        {/* Primary Attendance Clock In / Out Action */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 gap-2">
            <span className="font-semibold flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              {t('scheduledShift')}: {shiftLabel}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                todayRecord.isClockedIn
                  ? 'bg-emerald-100 text-emerald-800'
                  : todayRecord.status === 'AUTO_OUT'
                  ? 'bg-purple-100 text-purple-800'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {todayRecord.isClockedIn
                ? t('onDuty', { status: todayRecord.status || 'ON_TIME' })
                : todayRecord.status === 'AUTO_OUT'
                ? t('autoClockedOut')
                : t('notClockedIn')}
            </span>
          </div>

          {/* Shift Window Info Helper */}
          {!todayRecord.isClockedIn ? (
            <div
              className={`px-3 py-2 rounded-xl text-[11px] font-medium border ${
                clockInPreview.allowed
                  ? clockInPreview.status === 'ON_TIME'
                    ? 'bg-emerald-50/70 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50/70 text-amber-800 border-amber-200'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              {clockInPreview.allowed
                ? clockInPreview.status === 'ON_TIME'
                  ? t('hintClockInOnTime')
                  : t('hintClockInLate')
                : t('hintClockInClosed', { shift: shiftLabel })}
            </div>
          ) : (
            <div
              className={`px-3 py-2 rounded-xl text-[11px] font-medium border ${
                clockOutPreview?.status === 'ON_TIME'
                  ? 'bg-emerald-50/70 text-emerald-700 border-emerald-200'
                  : clockOutPreview?.status === 'EARLY_OUT'
                  ? 'bg-rose-50/70 text-rose-700 border-rose-200'
                  : 'bg-amber-50/70 text-amber-800 border-amber-200'
              }`}
            >
              {clockOutPreview?.status === 'ON_TIME'
                ? t('hintClockOutOnTime')
                : clockOutPreview?.status === 'EARLY_OUT'
                ? t('hintClockOutEarly', { time: clockOutPreview.allowedFromTime })
                : t('hintClockOutLate')}
            </div>
          )}

          {!todayRecord.isClockedIn ? (
            <button
              onClick={() => handleStartCapture('CLOCK_IN')}
              disabled={isSubmitting}
              className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-extrabold text-sm shadow-md transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <CheckCircle className="w-5 h-5" />
              {isSubmitting ? t('btnChecking') : t('btnClockIn')}
            </button>
          ) : (
            <button
              onClick={() => handleStartCapture('CLOCK_OUT')}
              disabled={isSubmitting}
              className="w-full py-4 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-extrabold text-sm shadow-md transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <LogOut className="w-5 h-5 text-amber-400" />
              {isSubmitting ? t('btnSubmitting') : t('btnClockOut')}
            </button>
          )}
        </div>

        {/* PATROL TOUR CARD */}
        <div
          className={`rounded-3xl p-5 border shadow-xs space-y-3 ${
            patrolAccess.allowed
              ? 'bg-gradient-to-tr from-sky-50 via-white to-emerald-50 border-sky-200'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shadow-xs shrink-0 ${
                  patrolAccess.allowed ? 'bg-sky-600 text-white' : 'bg-slate-300 text-slate-600'
                }`}
              >
                {patrolAccess.allowed ? <Compass className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">{t('patrolTitle')}</h3>
                <p className="text-[11px] text-slate-500">{t('patrolSubtitle')}</p>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                patrolAccess.allowed
                  ? 'bg-sky-100 text-sky-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {patrolAccess.allowed
                ? t('patrolActiveBadge')
                : patrolAccess.reason === 'NOT_CLOCKED_IN'
                ? t('patrolClockInReqBadge')
                : t('patrolShiftEndedBadge')}
            </span>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            {patrolAccess.allowed
              ? t('patrolActiveDesc')
              : patrolAccess.reason === 'NOT_CLOCKED_IN'
              ? t('msgPatrolNotClockedIn')
              : t('msgPatrolShiftEnded', { shift: shiftLabel })}
          </p>

          <button
            onClick={handleStartPatrolTour}
            className={`w-full py-3 rounded-xl font-bold text-xs shadow-sm transition flex items-center justify-center gap-2 ${
              patrolAccess.allowed
                ? 'bg-sky-600 hover:bg-sky-700 active:scale-95 text-white'
                : 'bg-slate-200 hover:bg-slate-300 text-slate-600'
            }`}
          >
            {patrolAccess.allowed ? (
              <>
                <span>{t('btnStartPatrol')}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>{t('btnStartPatrolLocked')}</span>
              </>
            )}
          </button>
        </div>

        {/* SOS EMERGENCY HELP CENTER BUTTON */}
        <GuardSosButton
          guardId={guard.id}
          postId={guard.activePostId}
          latitude={currentLat}
          longitude={currentLng}
          accuracy={accuracy}
          fallbackLat={guard.postLat}
          fallbackLng={guard.postLng}
          source="Guard Check-In"
          onDispatched={(msg) => setFeedbackMsg({ type: 'error', text: msg })}
        />
      </main>

      {/* Footer Info */}
      <footer className="p-4 text-center text-[10px] text-slate-400 border-t border-slate-100 bg-white">
        {t('footerText')}
      </footer>

      {/* Popup Alert Modal */}
      {popupAlert && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPopupAlert(null)}
        >
          <div
            className="bg-white rounded-3xl p-6 max-w-sm w-full border border-slate-200 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                  popupAlert.variant === 'danger'
                    ? 'bg-rose-50 text-rose-600 border border-rose-200'
                    : 'bg-amber-50 text-amber-600 border border-amber-200'
                }`}
              >
                {popupAlert.variant === 'danger' ? (
                  <ShieldAlert className="w-6 h-6" />
                ) : (
                  <AlertTriangle className="w-6 h-6" />
                )}
              </div>
              <button
                onClick={() => setPopupAlert(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              {popupAlert.badge && (
                <span
                  className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                    popupAlert.variant === 'danger'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {popupAlert.badge}
                </span>
              )}
              <h3 className="text-base font-extrabold text-slate-900">{popupAlert.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{popupAlert.message}</p>
            </div>

            <div className="flex gap-2 pt-1">
              {popupAlert.showRefreshGps && (
                <button
                  type="button"
                  onClick={() => {
                    setPopupAlert(null);
                    requestRealLocation();
                  }}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-sky-600" />
                  {t('refreshGps')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPopupAlert(null)}
                className={`flex-1 py-2.5 rounded-xl text-white font-bold text-xs shadow-sm transition ${
                  popupAlert.variant === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-slate-900 hover:bg-slate-800'
                }`}
              >
                {t('btnOkUnderstood')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Camera Capture Modal */}
      {isCameraOpen && (
        <CameraCapture
          title={actionType === 'CLOCK_IN' ? t('cameraTitleClockIn') : t('cameraTitleClockOut')}
          initialFacingMode="user"
          requireFaceDetection={true}
          watermarkData={{
            guardName: guard.name,
            guardId: guard.id,
            postName: guard.postName,
            latitude: currentLat !== null ? currentLat : guard.postLat,
            longitude: currentLng !== null ? currentLng : guard.postLng,
            timestamp: new Date().toISOString(),
            isWithin: isWithin,
            distance: distance ?? 0,
          }}
          onCaptured={handleSubmitAttendance}
          onCancel={() => setIsCameraOpen(false)}
        />
      )}
    </div>
  );
}
