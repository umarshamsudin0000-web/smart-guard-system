'use client';

import { useState, useEffect, useCallback } from 'react';

export type GuardLang = 'en' | 'ms' | 'ne';

const STORAGE_KEY = 'sgvs_guard_lang';
const LANG_EVENT = 'sgvs-guard-lang-change';

export const GUARD_LANGUAGES: { code: GuardLang; shortLabel: string; nativeLabel: string }[] = [
  { code: 'en', shortLabel: 'EN', nativeLabel: 'English' },
  { code: 'ms', shortLabel: 'BM', nativeLabel: 'Melayu' },
  { code: 'ne', shortLabel: 'नेपाली', nativeLabel: 'नेपाली' },
];

const translations = {
  en: {
    // Login
    appTitle: 'SMART GUARD',
    appSubtitle: 'Field Attendance & Waypoint Patrol Portal',
    officerIdLabel: 'Officer ID',
    officerIdPlaceholder: 'e.g. SG-101',
    pinLabel: 'Security PIN',
    rememberDevice: 'Remember this device',
    signIn: 'Sign In',
    authenticating: 'Authenticating...',
    opsPortalLink: 'Operations & Supervisor Portal →',
    errEnterId: 'Please enter your Officer ID.',
    errEnterPin: 'Please enter your 4-digit PIN.',
    errAuthFailed: 'Authentication failed. Please verify credentials.',
    errConnection: 'Connection error: {msg}',

    // Check-In Header & Radar
    postPrefix: 'Post',
    liveGeofenceRadar: 'Live Geofence Radar',
    refreshGps: 'Refresh GPS',
    fromPostCenter: 'from post center',
    postFenceLimit: 'Post Fence Limit',
    accuracy: 'Accuracy',
    waitingGps: '⏳ Waiting for GPS signal...',
    insidePerimeter: '● Inside Post Geofence Perimeter',
    outsidePerimeterBlocked: '⛔ Outside Post Area (Clock-In Blocked & Admin Alerted)',
    gpsUnavailable: 'GPS signal unavailable. Please enable Location on your device and tap Refresh GPS.',
    gpsUnsupported: 'Geolocation is not supported by your browser.',

    // Shift & Clock In/Out Card
    scheduledShift: 'Scheduled Shift',
    onDuty: 'On Duty ({status})',
    autoClockedOut: 'Auto Clocked Out',
    notClockedIn: 'Not Clocked In',
    hintClockInOnTime: '✓ Shift clock-in is open — clocking in now counts as ON_TIME.',
    hintClockInLate: '⏰ Past 5-minute grace period — clocking in now counts as LATE_IN.',
    hintClockInClosed: '🔒 Clock-in opens 30 minutes before shift start ({shift}).',
    hintClockOutOnTime: '✓ On-time clock-out window active (5m before to 30m after shift end).',
    hintClockOutEarly: '🔒 Clock-out opens 5 minutes before shift end (at {time}). Trying earlier will be blocked & flagged as EARLY_OUT.',
    hintClockOutLate: '⏰ Past 30-minute clock-out window — clocking out now counts as LATE_OUT. Auto clock-out triggers 4 hours after shift end.',
    btnClockIn: 'CLOCK IN (START SHIFT)',
    btnClockOut: 'CLOCK OUT (END SHIFT)',
    btnChecking: 'CHECKING...',
    btnSubmitting: 'SUBMITTING...',

    // Patrol Card on Check-In
    patrolTitle: 'Waypoint Patrol Rounds',
    patrolSubtitle: 'Scheduled perimeter checks & inspections',
    patrolActiveBadge: 'Active Module',
    patrolClockInReqBadge: 'Clock-In Required',
    patrolShiftEndedBadge: 'Shift Ended',
    patrolActiveDesc: 'Verify assigned waypoints sequentially, audit inspection tasks, and capture geotagged photo proof.',
    btnStartPatrol: 'Start Patrol Tour',
    btnStartPatrolLocked: 'Start Patrol Tour (Locked)',
    footerText: 'SGVS Real-Time Guard Client • High-Accuracy GPS Enabled',

    // Popups & Feedback
    badgeGpsRequired: 'GPS REQUIRED',
    titleGpsRequired: 'Location Signal Needed',
    msgGpsRequired: 'Unable to detect your GPS location. Please turn on Location Services and tap Refresh GPS before clocking in.',
    badgeAdminAlerted: 'ADMIN ALERTED',
    badgeOutOfBounds: 'OUTSIDE POST AREA',
    titleOutOfBounds: 'Outside Post Area — Clock-In Blocked',
    msgOutOfBounds: 'You must be inside {post} (within {radius}m) to clock in. You are currently {distance}m away. Admin has been alerted about your out-of-bounds attempt.',
    badgeOutsideShift: 'OUTSIDE SHIFT HOURS',
    titleOutsideShift: 'Clock-In Not Allowed',
    msgOutsideShift: 'Clock-in is only allowed during your scheduled shift ({shift}) or up to 30 minutes before it starts (from {time}).',
    badgeNotClockedIn: 'NOT CLOCKED IN',
    titleNotClockedIn: 'Clock-Out Not Allowed',
    msgNotClockedIn: 'You cannot clock out because you have not clocked in yet.',
    badgeEarlyOut: 'ADMIN ALERTED • EARLY_OUT',
    titleEarlyOut: 'Early Clock-Out Blocked',
    msgEarlyOut: 'You can only clock out 5 minutes before your shift ends (from {time}). Admin has been alerted about this EARLY_OUT attempt.',
    badgePatrolClockInReq: 'CLOCK IN REQUIRED',
    badgePatrolShiftEnded: 'SHIFT ENDED',
    titlePatrolBlocked: 'Start Patrol Tour Blocked',
    msgPatrolNotClockedIn: 'You must clock in first before starting a patrol tour.',
    msgPatrolShiftEnded: 'Your scheduled shift ({shift}) has ended. You cannot start a patrol tour after shift end — please clock out.',
    badgeActionBlocked: 'ACTION BLOCKED',
    titleActionBlocked: 'Attendance Action Blocked',
    msgAlreadyClockedIn: 'You are already clocked in for your current shift. Please clock out first.',
    msgAlreadyAutoOut: 'Your previous shift was already automatically clocked out (AUTO_OUT) 4 hours after shift end.',
    msgMockLocation: 'Clock-in blocked! Mock location was detected on your device. Admin has been alerted.',
    btnOkUnderstood: 'OK, Understood',
    msgOfflineQueued: 'Device is offline. Attendance record saved locally and will auto-sync once connected.',
    msgNetworkQueued: 'Network error. Attendance queued locally on your phone.',
    msgClockInSuccessOnTime: 'Clock-in verified (ON_TIME).',
    msgClockInSuccessLate: 'Clock-in recorded as LATE_IN.',
    msgClockOutSuccessOnTime: 'Clock-out verified (ON_TIME).',
    msgClockOutSuccessLate: 'Clock-out recorded as LATE_OUT.',
    msgClockOutSuccessAuto: 'Shift recorded as AUTO_OUT.',
    cameraTitleClockIn: 'Clock-In Selfie Proof',
    cameraTitleClockOut: 'Clock-Out Selfie Proof',

    // Patrol Screen
    exitTour: 'Exit Tour',
    activePatrolTour: 'ACTIVE PATROL TOUR',
    verifiedCount: '{done} / {total} Verified',
    tourProgress: 'Tour Progress',
    currentTargetWaypoint: 'CURRENT TARGET WAYPOINT',
    distanceAway: 'distance away',
    waypointGeofence: 'Waypoint Geofence: {radius}m',
    withinRange: 'Within Range',
    approachPoint: 'Approach Point',
    requiredChecks: 'Required Inspection Checks:',
    btnVerifyCheckpoint: 'VERIFY CHECKPOINT WITH PHOTO',
    patrolRouteCheckpoints: 'Patrol Route Checkpoints ({count})',
    inspectionTasksCount: '{count} inspection task(s)',
    statusVerified: 'Verified',
    statusActive: 'Active',
    statusPending: 'Pending',
    btnReportAnomaly: 'Report Anomaly',
    btnFinishTour: 'Finish Tour',
    verifyWaypointTitle: 'Verify Waypoint #{seq}',
    waypointVerifiedToast: 'Waypoint #{seq} verified!',
    incidentLoggedToast: 'Incident logged and supervisor notified.',
    modalAnomalyTitle: 'Report Anomaly or Issue',
    modalAnomalyDesc: 'Describe any security breach, damaged equipment, broken locks, or hazards encountered.',
    modalAnomalyPlaceholder: 'e.g. Fire exit door lock broken, water pipe leak in utility hallway...',
    btnDispatchAlert: 'Dispatch Incident Alert',
    modalTourCompleteTitle: 'Patrol Tour Concluded',
    modalTourCompleteDesc: 'Completed {done} of {total} waypoints in {duration}.',
    labelOfficer: 'Officer',
    labelGuardPost: 'Guard Post',
    labelStatus: 'Status',
    allTimestampsUploaded: 'All audited timestamps uploaded to server',
    btnConcludeTour: 'Conclude Tour & Return to Check-In',
    patrolBlockedBadge: 'Patrol Tour Blocked',
    patrolBlockedHeading: 'Cannot Start Patrol Tour',
    btnReturnCheckIn: 'Return to Check-In',

    // History Screen
    back: 'Back',
    activityHistory: 'Activity History',
    tabAttendance: 'Attendance ({count})',
    tabPatrols: 'Patrol Tours ({count})',
    loadingHistory: 'Loading activity records...',
    noAttendanceTitle: 'No Attendance Records',
    noAttendanceDesc: 'Perform your first Clock-In on the check-in screen.',
    typeClockIn: 'Shift Clock In',
    typeClockOut: 'Shift Clock Out',
    typeBlockedClockIn: 'Blocked Clock-In',
    typeBlockedEarlyOut: 'Blocked Early Out',
    withinFence: '• Within Fence',
    outsideFence: '• Outside Fence',
    noPatrolsTitle: 'No Patrol Tours Yet',
    noPatrolsDesc: 'Start your first waypoint tour on the check-in screen.',
    statusCompleted: 'Completed',
    statusInProgress: 'In Progress',
    waypointsVerified: 'Waypoints Verified:',
    photoProofTitle: 'Security Verification Proof',
    close: 'Close ✕',

    // Camera Capture
    cameraWatermarkSub: 'Live timestamp & GPS watermark overlay',
    cameraAlignGuide: 'Align face / inspection target within circle',
    cameraBtnRetake: 'Retake',
    cameraBtnConfirm: 'Confirm & Submit',
    cameraBtnTakePhoto: 'Take Verification Photo',
    cameraBtnWatermarking: 'Watermarking...',
    cameraBtnVerifyingFace: 'Detecting Face...',
    cameraFaceDetectedBadge: '✓ Face Detected — Ready to Verify',
    cameraErrNoFace: 'No clear face detected. Please align your face inside the circle with good lighting and try again.',
    cameraErrUnsupported: 'Camera API is not supported on this browser.',
    cameraErrPermission: 'Please allow camera permissions in your device/browser settings.',
    badgeFaceMismatch: 'ADMIN ALERTED • FACE MISMATCH',
    titleFaceMismatch: 'Face Verification Failed',
    msgFaceMismatch: 'Your selfie does not match the registered photo for {name} (match: {score}%). Clock-in is blocked and Admin has been alerted.',
    reminderShiftStartingTitle: 'Shift Starting Soon',
    reminderShiftStartingBody: 'Your shift ({shift}) starts in {mins} min. Clock-in is now open!',
    reminderShiftStartedBody: 'Your shift ({shift}) is starting now — please clock in!',
    reminderShiftEndingTitle: 'Shift Ending Soon',
    reminderShiftEndingBody: 'Your shift ({shift}) ends in {mins} min. Clock-out is now open!',
    reminderShiftEndedBody: 'Your shift ({shift}) has ended — please clock out now!',
    reminderEnableAlerts: 'Enable Shift Alerts',
    reminderAlertsActive: 'Shift Alerts On',

    // Offline Banner
    offlineModeActive: 'Offline Mode Active',
    offlineModeDesc: 'Records are queued locally on your device and will auto-sync once connected.',
    offlineQueuedCount: '{count} queued',
    connectionRestored: 'Connection Restored ({count} pending)',
    btnSyncNow: 'Sync Now',
    btnSyncing: 'Syncing...',
    syncSuccessMsg: '{count} offline record(s) synced successfully!',
  },

  ms: {
    // Login
    appTitle: 'SMART GUARD',
    appSubtitle: 'Portal Kehadiran & Rondaan Pengawal',
    officerIdLabel: 'ID Pengawal',
    officerIdPlaceholder: 'cth. SG-101',
    pinLabel: 'PIN Keselamatan',
    rememberDevice: 'Ingat peranti ini',
    signIn: 'Log Masuk',
    authenticating: 'Mengesahkan...',
    opsPortalLink: 'Portal Operasi & Penyelia →',
    errEnterId: 'Sila masukkan ID Pengawal anda.',
    errEnterPin: 'Sila masukkan PIN 4-digit anda.',
    errAuthFailed: 'Pengesahan gagal. Sila semak ID dan PIN anda.',
    errConnection: 'Ralat sambungan: {msg}',

    // Check-In Header & Radar
    postPrefix: 'Pos',
    liveGeofenceRadar: 'Radar Geofence Langsung',
    refreshGps: 'Muat Semula GPS',
    fromPostCenter: 'dari pusat pos',
    postFenceLimit: 'Had Radius Pos',
    accuracy: 'Ketepatan',
    waitingGps: '⏳ Menunggu isyarat GPS...',
    insidePerimeter: '● Di Dalam Kawasan Pos',
    outsidePerimeterBlocked: '⛔ Di Luar Kawasan Pos (Clock-In Disekat & Admin Dimaklumkan)',
    gpsUnavailable: 'Isyarat GPS tidak tersedia. Sila aktifkan Lokasi pada telefon anda dan tekan Muat Semula GPS.',
    gpsUnsupported: 'Pelayar ini tidak menyokong lokasi GPS.',

    // Shift & Clock In/Out Card
    scheduledShift: 'Syif Dijadualkan',
    onDuty: 'Sedang Bertugas ({status})',
    autoClockedOut: 'Auto Clock-Out',
    notClockedIn: 'Belum Clock-In',
    hintClockInOnTime: '✓ Clock-in syif dibuka — clock-in sekarang dikira ON_TIME.',
    hintClockInLate: '⏰ Melebihi tempoh 5 minit — clock-in sekarang dikira LATE_IN.',
    hintClockInClosed: '🔒 Clock-in dibuka 30 minit sebelum syif bermula ({shift}).',
    hintClockOutOnTime: '✓ Tempoh clock-out tepat masa aktif (5 minit sebelum hingga 30 minit selepas tamat syif).',
    hintClockOutEarly: '🔒 Clock-out dibuka 5 minit sebelum syif tamat (jam {time}). Percubaan awal akan disekat & direkodkan sebagai EARLY_OUT.',
    hintClockOutLate: '⏰ Melebihi 30 minit selepas tamat syif — clock-out sekarang dikira LATE_OUT. Auto clock-out berlaku selepas 4 jam tamat syif.',
    btnClockIn: 'CLOCK IN (MULA SYIF)',
    btnClockOut: 'CLOCK OUT (TAMAT SYIF)',
    btnChecking: 'MENYEMAK...',
    btnSubmitting: 'MENGHANTAR...',

    // Patrol Card on Check-In
    patrolTitle: 'Rondaan Titik Semakan',
    patrolSubtitle: 'Pemeriksaan & rondaan perimeter berjadual',
    patrolActiveBadge: 'Modul Aktif',
    patrolClockInReqBadge: 'Perlu Clock-In',
    patrolShiftEndedBadge: 'Syif Tamat',
    patrolActiveDesc: 'Sahkan titik semakan secara berurutan, semak senarai tugas, dan ambil foto bukti berlokasi GPS.',
    btnStartPatrol: 'Mula Rondaan',
    btnStartPatrolLocked: 'Mula Rondaan (Dikunci)',
    footerText: 'Klien Pengawal SGVS • GPS Ketepatan Tinggi Aktif',

    // Popups & Feedback
    badgeGpsRequired: 'GPS DIPERLUKAN',
    titleGpsRequired: 'Isyarat Lokasi Diperlukan',
    msgGpsRequired: 'Lokasi GPS tidak dapat dikesan. Sila hidupkan Perkhidmatan Lokasi dan tekan Muat Semula GPS sebelum clock-in.',
    badgeAdminAlerted: 'ADMIN DIMAKLUMKAN',
    badgeOutOfBounds: 'LUAR KAWASAN POS',
    titleOutOfBounds: 'Luar Kawasan Pos — Clock-In Disekat',
    msgOutOfBounds: 'Anda mesti berada di dalam kawasan {post} (dalam radius {radius}m) untuk clock-in. Jarak anda sekarang ialah {distance}m. Admin telah dimaklumkan tentang percubaan luar kawasan ini.',
    badgeOutsideShift: 'LUAR WAKTU SYIF',
    titleOutsideShift: 'Clock-In Tidak Dibenarkan',
    msgOutsideShift: 'Clock-in hanya dibenarkan semasa waktu syif anda ({shift}) atau sehingga 30 minit sebelum syif bermula (mulai {time}).',
    badgeNotClockedIn: 'BELUM CLOCK-IN',
    titleNotClockedIn: 'Clock-Out Tidak Dibenarkan',
    msgNotClockedIn: 'Anda tidak boleh clock-out kerana anda belum clock-in lagi.',
    badgeEarlyOut: 'ADMIN DIMAKLUMKAN • EARLY_OUT',
    titleEarlyOut: 'Clock-Out Awal Disekat',
    msgEarlyOut: 'Anda hanya boleh clock-out 5 minit sebelum syif tamat (mulai {time}). Admin telah dimaklumkan tentang percubaan EARLY_OUT ini.',
    badgePatrolClockInReq: 'PERLU CLOCK-IN',
    badgePatrolShiftEnded: 'SYIF TAMAT',
    titlePatrolBlocked: 'Mula Rondaan Disekat',
    msgPatrolNotClockedIn: 'Anda mesti clock-in terlebih dahulu sebelum memulakan rondaan.',
    msgPatrolShiftEnded: 'Syif anda ({shift}) telah tamat. Anda tidak boleh memulakan rondaan selepas tamat syif — sila clock-out.',
    badgeActionBlocked: 'TINDAKAN DISEKAT',
    titleActionBlocked: 'Tindakan Kehadiran Disekat',
    msgAlreadyClockedIn: 'Anda sudah clock-in untuk syif semasa. Sila clock-out terlebih dahulu.',
    msgAlreadyAutoOut: 'Syif sebelumnya telah di-clock-out secara automatik (AUTO_OUT) selepas 4 jam tamat syif.',
    msgMockLocation: 'Clock-in disekat! Lokasi palsu (Mock GPS) dikesan pada peranti anda. Admin telah dimaklumkan.',
    btnOkUnderstood: 'OK, Faham',
    msgOfflineQueued: 'Peranti tiada internet. Rekod kehadiran disimpan dan akan disegerakkan secara automatik apabila sambungan pulih.',
    msgNetworkQueued: 'Ralat rangkaian. Rekod kehadiran disimpan sementara pada telefon anda.',
    msgClockInSuccessOnTime: 'Clock-in disahkan (ON_TIME).',
    msgClockInSuccessLate: 'Clock-in direkodkan sebagai LATE_IN.',
    msgClockOutSuccessOnTime: 'Clock-out disahkan (ON_TIME).',
    msgClockOutSuccessLate: 'Clock-out direkodkan sebagai LATE_OUT.',
    msgClockOutSuccessAuto: 'Syif direkodkan sebagai AUTO_OUT.',
    cameraTitleClockIn: 'Foto Pengesahan Clock-In',
    cameraTitleClockOut: 'Foto Pengesahan Clock-Out',

    // Patrol Screen
    exitTour: 'Keluar Rondaan',
    activePatrolTour: 'RONDAAN AKTIF',
    verifiedCount: '{done} / {total} Disahkan',
    tourProgress: 'Kemajuan Rondaan',
    currentTargetWaypoint: 'TITIK SEMAKAN SEMASA',
    distanceAway: 'jarak dari titik',
    waypointGeofence: 'Radius Titik Semakan: {radius}m',
    withinRange: 'Dalam Jarak',
    approachPoint: 'Dekati Titik',
    requiredChecks: 'Senarai Semakan Diperlukan:',
    btnVerifyCheckpoint: 'SAHKAN TITIK DENGAN FOTO',
    patrolRouteCheckpoints: 'Titik Semakan Laluan Rondaan ({count})',
    inspectionTasksCount: '{count} tugas pemeriksaan',
    statusVerified: 'Disahkan',
    statusActive: 'Aktif',
    statusPending: 'Menunggu',
    btnReportAnomaly: 'Lapor Insiden',
    btnFinishTour: 'Tamat Rondaan',
    verifyWaypointTitle: 'Sahkan Titik #{seq}',
    waypointVerifiedToast: 'Titik #{seq} berjaya disahkan!',
    incidentLoggedToast: 'Insiden direkodkan dan penyelia telah dimaklumkan.',
    modalAnomalyTitle: 'Lapor Insiden atau Masalah',
    modalAnomalyDesc: 'Nyatakan sebarang pencerobohan, kerosakan peralatan, kunci rosak, atau bahaya yang ditemui.',
    modalAnomalyPlaceholder: 'cth. Kunci pintu kecemasan rosak, paip air bocor di koridor...',
    btnDispatchAlert: 'Hantar Amaran Insiden',
    modalTourCompleteTitle: 'Rondaan Selesai',
    modalTourCompleteDesc: 'Menyelesaikan {done} daripada {total} titik semakan dalam {duration}.',
    labelOfficer: 'Pengawal',
    labelGuardPost: 'Pos Kawalan',
    labelStatus: 'Status',
    allTimestampsUploaded: 'Semua masa dan bukti telah dimuat naik ke pelayan',
    btnConcludeTour: 'Tamatkan Rondaan & Kembali',
    patrolBlockedBadge: 'Rondaan Disekat',
    patrolBlockedHeading: 'Tidak Boleh Mulakan Rondaan',
    btnReturnCheckIn: 'Kembali ke Skrin Kehadiran',

    // History Screen
    back: 'Kembali',
    activityHistory: 'Rekod Aktiviti',
    tabAttendance: 'Kehadiran ({count})',
    tabPatrols: 'Rondaan ({count})',
    loadingHistory: 'Memuatkan rekod aktiviti...',
    noAttendanceTitle: 'Tiada Rekod Kehadiran',
    noAttendanceDesc: 'Lakukan Clock-In pertama anda pada skrin kehadiran.',
    typeClockIn: 'Clock-In Syif',
    typeClockOut: 'Clock-Out Syif',
    typeBlockedClockIn: 'Clock-In Disekat',
    typeBlockedEarlyOut: 'Clock-Out Awal Disekat',
    withinFence: '• Dalam Kawasan',
    outsideFence: '• Luar Kawasan',
    noPatrolsTitle: 'Belum Ada Rondaan',
    noPatrolsDesc: 'Mulakan rondaan pertama anda pada skrin kehadiran.',
    statusCompleted: 'Selesai',
    statusInProgress: 'Sedang Berjalan',
    waypointsVerified: 'Titik Disahkan:',
    photoProofTitle: 'Foto Bukti Pengesahan',
    close: 'Tutup ✕',

    // Camera Capture
    cameraWatermarkSub: 'Tanda masa & lokasi GPS langsung',
    cameraAlignGuide: 'Selaraskan wajah / sasaran dalam bulatan',
    cameraBtnRetake: 'Ambil Semula',
    cameraBtnConfirm: 'Sahkan & Hantar',
    cameraBtnTakePhoto: 'Ambil Foto Pengesahan',
    cameraBtnWatermarking: 'Memproses Foto...',
    cameraBtnVerifyingFace: 'Mengesan Wajah...',
    cameraFaceDetectedBadge: '✓ Wajah Dikesan — Sedia Disahkan',
    cameraErrNoFace: 'Tiada wajah jelas dikesan. Sila pastikan wajah anda berada di dalam bulatan dengan pencahayaan baik dan cuba lagi.',
    cameraErrUnsupported: 'Kamera tidak disokong pada pelayar ini.',
    cameraErrPermission: 'Sila benarkan kebenaran kamera pada tetapan telefon/pelayar anda.',
    badgeFaceMismatch: 'ADMIN DIMAKLUMKAN • WAJAH TIDAK SEPADAN',
    titleFaceMismatch: 'Pengesahan Wajah Gagal',
    msgFaceMismatch: 'Swafoto anda tidak sepadan dengan foto berdaftar bagi {name} (padanan: {score}%). Tindakan disekat dan Admin telah dimaklumkan.',
    reminderShiftStartingTitle: 'Syif Akan Bermula',
    reminderShiftStartingBody: 'Syif anda ({shift}) bermula dalam {mins} minit. Clock-in kini dibuka!',
    reminderShiftStartedBody: 'Syif anda ({shift}) bermula sekarang — sila clock-in!',
    reminderShiftEndingTitle: 'Syif Hampir Tamat',
    reminderShiftEndingBody: 'Syif anda ({shift}) tamat dalam {mins} minit. Clock-out kini dibuka!',
    reminderShiftEndedBody: 'Syif anda ({shift}) telah tamat — sila clock-out sekarang!',
    reminderEnableAlerts: 'Aktifkan Peringatan',
    reminderAlertsActive: 'Peringatan Aktif',

    // Offline Banner
    offlineModeActive: 'Mod Luar Talian Aktif',
    offlineModeDesc: 'Rekod disimpan sementara pada peranti dan akan disegerakkan secara automatik apabila ada internet.',
    offlineQueuedCount: '{count} menunggu',
    connectionRestored: 'Internet Pulih ({count} menunggu)',
    btnSyncNow: 'Segerak Sekarang',
    btnSyncing: 'Menyegerak...',
    syncSuccessMsg: '{count} rekod luar talian berjaya disegerakkan!',
  },

  ne: {
    // Login
    appTitle: 'SMART GUARD',
    appSubtitle: 'सुरक्षा हाजिरी तथा गस्ती पोर्टल',
    officerIdLabel: 'अधिकृत आईडी (ID)',
    officerIdPlaceholder: 'जस्तै: SG-101',
    pinLabel: 'सुरक्षा पिन (PIN)',
    rememberDevice: 'यो डिभाइस याद राख्नुहोस्',
    signIn: 'लग-इन गर्नुहोस्',
    authenticating: 'प्रमाणित हुँदैछ...',
    opsPortalLink: 'सञ्चालन तथा सुपरभाइजर पोर्टल →',
    errEnterId: 'कृपया आफ्नो अफिसर आईडी (ID) लेख्नुहोस्।',
    errEnterPin: 'कृपया आफ्नो ४-अंकको पिन (PIN) लेख्नुहोस्।',
    errAuthFailed: 'लग-इन असफल भयो। कृपया आईडी र पिन जाँच गर्नुहोस्।',
    errConnection: 'जडान त्रुटि: {msg}',

    // Check-In Header & Radar
    postPrefix: 'पोस्ट',
    liveGeofenceRadar: 'लाइभ जीपीएस क्षेत्र (Geofence)',
    refreshGps: 'GPS रिफ्रेस',
    fromPostCenter: 'पोस्ट केन्द्रबाट',
    postFenceLimit: 'पोस्ट सीमा',
    accuracy: 'सटीकता',
    waitingGps: '⏳ GPS सिग्नलको प्रतीक्षा गर्दै...',
    insidePerimeter: '● पोस्ट क्षेत्र भित्र हुनुहुन्छ',
    outsidePerimeterBlocked: '⛔ पोस्ट क्षेत्र बाहिर (क्लक-इन रोकियो र एडमिनलाई खबर पठाइयो)',
    gpsUnavailable: 'GPS सिग्नल उपलब्ध छैन। कृपया फोनको लोकेसन अन गरी GPS रिफ्रेस थिच्नुहोस्।',
    gpsUnsupported: 'तपाईंको ब्राउजरले GPS लोकेसन समर्थन गर्दैन।',

    // Shift & Clock In/Out Card
    scheduledShift: 'तोकिएको सिफ्ट',
    onDuty: 'ड्युटीमा ({status})',
    autoClockedOut: 'अटो क्लक-आउट',
    notClockedIn: 'क्लक-इन भएको छैन',
    hintClockInOnTime: '✓ सिफ्ट क्लक-इन खुला छ — अहिले क्लक-इन गर्दा ON_TIME गनिनेछ।',
    hintClockInLate: '⏰ ५ मिनेट भन्दा ढिला भयो — अहिले क्लक-इन गर्दा LATE_IN गनिनेछ।',
    hintClockInClosed: '🔒 सिफ्ट सुरु हुनुभन्दा ३० मिनेट अगाडि मात्र क्लक-इन खुल्छ ({shift})।',
    hintClockOutOnTime: '✓ समयमै क्लक-आउट खुला छ (सिफ्ट सकिनु ५ मिनेट अगाडि देखि ३० मिनेट पछाडिसम्म)।',
    hintClockOutEarly: '🔒 सिफ्ट सकिनु ५ मिनेट अगाडि ({time} बजे) मात्र क्लक-आउट खुल्छ। अगाडि प्रयास गरेमा रोकिनेछ र EARLY_OUT को रूपमा एडमिनलाई खबर जानेछ।',
    hintClockOutLate: '⏰ ३० मिनेट नाघिसक्यो — अहिले क्लक-आउट गर्दा LATE_OUT गनिनेछ। ४ घण्टा पछि स्वतः AUTO_OUT हुनेछ।',
    btnClockIn: 'क्लक-इन (ड्युटी सुरु)',
    btnClockOut: 'क्लक-आउट (ड्युटी समाप्त)',
    btnChecking: 'जाँच हुँदैछ...',
    btnSubmitting: 'पठाइँदैछ...',

    // Patrol Card on Check-In
    patrolTitle: 'गस्ती तथा चेकपोइन्ट जाँच',
    patrolSubtitle: 'नियमित क्षेत्र जाँच र फोटो प्रमाण',
    patrolActiveBadge: 'सक्रिय',
    patrolClockInReqBadge: 'क्लक-इन आवश्यक',
    patrolShiftEndedBadge: 'सिफ्ट सकियो',
    patrolActiveDesc: 'क्रमशः सबै चेकपोइन्टहरू जाँच गर्नुहोस्, कामहरू टिक लगाउनुहोस् र GPS फोटो प्रमाण खिच्नुहोस्।',
    btnStartPatrol: 'गस्ती सुरु गर्नुहोस्',
    btnStartPatrolLocked: 'गस्ती सुरु गर्नुहोस् (बन्द)',
    footerText: 'SGVS सुरक्षा गार्ड एप • उच्च सटीक GPS सक्रिय',

    // Popups & Feedback
    badgeGpsRequired: 'GPS आवश्यक छ',
    titleGpsRequired: 'लोकेसन सिग्नल आवश्यक',
    msgGpsRequired: 'तपाईंको GPS लोकेसन पत्ता लागेन। कृपया लोकेसन अन गरी GPS रिफ्रेस थिच्नुहोस्।',
    badgeAdminAlerted: 'एडमिनलाई खबर पठाइयो',
    badgeOutOfBounds: 'पोस्ट क्षेत्र बाहिर',
    titleOutOfBounds: 'क्षेत्र बाहिर — क्लक-इन रोकियो',
    msgOutOfBounds: 'क्लक-इन गर्न तपाईं {post} क्षेत्र भित्र ({radius}m भित्र) हुनुपर्छ। तपाईं अहिले {distance}m टाढा हुनुहुन्छ। यसबारे एडमिनलाई खबर पठाइएको छ।',
    badgeOutsideShift: 'सिफ्ट समय बाहिर',
    titleOutsideShift: 'क्लक-इन अनुमति छैन',
    msgOutsideShift: 'तपाईंको सिफ्ट समय ({shift}) वा सिफ्ट सुरु हुनुभन्दा ३० मिनेट अगाडि ({time} बजे) देखि मात्र क्लक-इन गर्न मिल्छ।',
    badgeNotClockedIn: 'क्लक-इन भएको छैन',
    titleNotClockedIn: 'क्लक-आउट अनुमति छैन',
    msgNotClockedIn: 'पहिले क्लक-इन नगरी क्लक-आउट गर्न मिल्दैन।',
    badgeEarlyOut: 'एडमिनलाई खबर • EARLY_OUT',
    titleEarlyOut: 'छिटो क्लक-आउट रोकियो',
    msgEarlyOut: 'सिफ्ट सकिनुभन्दा ५ मिनेट अगाडि ({time} बजे) मात्र क्लक-आउट गर्न मिल्छ। छिटो क्लक-आउट प्रयास (EARLY_OUT) बारे एडमिनलाई खबर पठाइएको छ।',
    badgePatrolClockInReq: 'क्लक-इन आवश्यक',
    badgePatrolShiftEnded: 'सिफ्ट सकियो',
    titlePatrolBlocked: 'गस्ती सुरु गर्न रोकियो',
    msgPatrolNotClockedIn: 'गस्ती सुरु गर्नुअघि कृपया पहिले क्लक-इन गर्नुहोस्।',
    msgPatrolShiftEnded: 'तपाईंको सिफ्ट ({shift}) सकिइसकेको छ। सिफ्ट सकिएपछि गस्ती सुरु गर्न मिल्दैन — कृपया क्लक-आउट गर्नुहोस्।',
    badgeActionBlocked: 'कार्य रोकियो',
    titleActionBlocked: 'हाजिरी अनुमति छैन',
    msgAlreadyClockedIn: 'तपाईं पहिले नै क्लक-इन भइसक्नुभएको छ। कृपया पहिले क्लक-आउट गर्नुहोस्।',
    msgAlreadyAutoOut: 'तपाईंको अघिल्लो सिफ्ट ४ घण्टा नाघेपछि स्वतः क्लक-आउट (AUTO_OUT) भइसकेको छ।',
    msgMockLocation: 'क्लक-इन रोकियो! फोनमा नक्कली लोकेसन (Mock GPS) फेला पर्यो। एडमिनलाई खबर पठाइएको छ।',
    btnOkUnderstood: 'ठीक छ, बुझें',
    msgOfflineQueued: 'इन्टरनेट छैन। हाजिरी फोनमा सुरक्षित गरियो र इन्टरनेट आएपछि स्वतः पठाइनेछ।',
    msgNetworkQueued: 'नेटवर्क समस्या। हाजिरी फोनमा सुरक्षित गरिएको छ।',
    msgClockInSuccessOnTime: 'क्लक-इन सफल भयो (ON_TIME)।',
    msgClockInSuccessLate: 'क्लक-इन LATE_IN को रूपमा दर्ता भयो।',
    msgClockOutSuccessOnTime: 'क्लक-आउट सफल भयो (ON_TIME)।',
    msgClockOutSuccessLate: 'क्लक-आउट LATE_OUT को रूपमा दर्ता भयो।',
    msgClockOutSuccessAuto: 'सिफ्ट AUTO_OUT को रूपमा दर्ता भयो।',
    cameraTitleClockIn: 'क्लक-इन सेल्फी प्रमाण',
    cameraTitleClockOut: 'क्लक-आउट सेल्फी प्रमाण',

    // Patrol Screen
    exitTour: 'बाहिर जानुहोस्',
    activePatrolTour: 'सक्रिय गस्ती',
    verifiedCount: '{done} / {total} प्रमाणित',
    tourProgress: 'गस्ती प्रगति',
    currentTargetWaypoint: 'हालको चेकपोइन्ट',
    distanceAway: 'टाढा',
    waypointGeofence: 'चेकपोइन्ट सीमा: {radius}m',
    withinRange: 'दायरा भित्र',
    approachPoint: 'नजिक जानुहोस्',
    requiredChecks: 'आवश्यक जाँच सूची:',
    btnVerifyCheckpoint: 'फोटो सहित प्रमाणित गर्नुहोस्',
    patrolRouteCheckpoints: 'गस्ती मार्गका चेकपोइन्टहरू ({count})',
    inspectionTasksCount: '{count} जाँच कार्यहरू',
    statusVerified: 'प्रमाणित',
    statusActive: 'सक्रिय',
    statusPending: 'बाँकी',
    btnReportAnomaly: 'समस्या रिपोर्ट',
    btnFinishTour: 'गस्ती समाप्त',
    verifyWaypointTitle: 'चेकपोइन्ट #{seq} प्रमाणित',
    waypointVerifiedToast: 'चेकपोइन्ट #{seq} प्रमाणित भयो!',
    incidentLoggedToast: 'घटना दर्ता भयो र सुपरभाइजरलाई खबर पठाइयो।',
    modalAnomalyTitle: 'घटना वा समस्या रिपोर्ट गर्नुहोस्',
    modalAnomalyDesc: 'सुरक्षा समस्या, फुटेको ताल्चा, बिग्रिएको उपकरण वा खतराको विवरण लेख्नुहोस्।',
    modalAnomalyPlaceholder: 'जस्तै: आपतकालीन ढोकाको ताल्चा फुटेको छ, पानी चुहिएको छ...',
    btnDispatchAlert: 'रिपोर्ट पठाउनुहोस्',
    modalTourCompleteTitle: 'गस्ती सम्पन्न भयो',
    modalTourCompleteDesc: '{duration} मा {total} मध्ये {done} चेकपोइन्टहरू सम्पन्न भयो।',
    labelOfficer: 'अधिकृत',
    labelGuardPost: 'सुरक्षा पोस्ट',
    labelStatus: 'स्थिति',
    allTimestampsUploaded: 'सबै समय र फोटो प्रमाण सर्भरमा अपलोड भयो',
    btnConcludeTour: 'गस्ती समाप्त गरी फर्कनुहोस्',
    patrolBlockedBadge: 'गस्ती रोकियो',
    patrolBlockedHeading: 'गस्ती सुरु गर्न मिल्दैन',
    btnReturnCheckIn: 'हाजिरी स्क्रिनमा फर्कनुहोस्',

    // History Screen
    back: 'पछाडि',
    activityHistory: 'गतिविधि इतिहास',
    tabAttendance: 'हाजिरी ({count})',
    tabPatrols: 'गस्ती ({count})',
    loadingHistory: 'रेकर्ड लोड हुँदैछ...',
    noAttendanceTitle: 'कुनै हाजिरी रेकर्ड छैन',
    noAttendanceDesc: 'हाजिरी स्क्रिनबाट आफ्नो पहिलो क्लक-इन गर्नुहोस्।',
    typeClockIn: 'सिफ्ट क्लक-इन',
    typeClockOut: 'सिफ्ट क्लक-आउट',
    typeBlockedClockIn: 'रोकिएको क्लक-इन',
    typeBlockedEarlyOut: 'रोकिएको छिटो क्लक-आउट',
    withinFence: '• क्षेत्र भित्र',
    outsideFence: '• क्षेत्र बाहिर',
    noPatrolsTitle: 'अहिलेसम्म कुनै गस्ती छैन',
    noPatrolsDesc: 'हाजिरी स्क्रिनबाट आफ्नो पहिलो गस्ती सुरु गर्नुहोस्।',
    statusCompleted: 'सम्पन्न',
    statusInProgress: 'जारी छ',
    waypointsVerified: 'प्रमाणित चेकपोइन्ट:',
    photoProofTitle: 'सुरक्षा प्रमाण फोटो',
    close: 'बन्द ✕',

    // Camera Capture
    cameraWatermarkSub: 'लाइभ समय र GPS वाटरमार्क',
    cameraAlignGuide: 'अनुहार वा वस्तुलाई घेरा भित्र राख्नुहोस्',
    cameraBtnRetake: 'फेरि खिच्नुहोस्',
    cameraBtnConfirm: 'पक्का गरी पठाउनुहोस्',
    cameraBtnTakePhoto: 'प्रमाण फोटो खिच्नुहोस्',
    cameraBtnWatermarking: 'प्रशोधन हुँदैछ...',
    cameraBtnVerifyingFace: 'अनुहार जाँच हुँदैछ...',
    cameraFaceDetectedBadge: '✓ अनुहार पहिचान भयो — पठाउन तयार',
    cameraErrNoFace: 'स्पष्ट अनुहार फेला परेन। कृपया उज्यालोमा अनुहार घेरा भित्र राखी फेरि प्रयास गर्नुहोस्।',
    cameraErrUnsupported: 'यो ब्राउजरमा क्यामेरा उपलब्ध छैन।',
    cameraErrPermission: 'कृपया फोन/ब्राउजर सेटिङमा क्यामेरा अनुमति दिनुहोस्।',
    badgeFaceMismatch: 'एडमिनलाई खबर • अनुहार मिलेन',
    titleFaceMismatch: 'अनुहार प्रमाणीकरण असफल',
    msgFaceMismatch: 'तपाईंको सेल्फी {name} को दर्ता गरिएको फोटोसँग मिलेन (मिलान: {score}%)। कार्य रोकियो र एडमिनलाई खबर पठाइएको छ।',
    reminderShiftStartingTitle: 'सिफ्ट सुरु हुन लागेको छ',
    reminderShiftStartingBody: 'तपाईंको सिफ्ट ({shift}) {mins} मिनेटमा सुरु हुँदैछ। क्लक-इन खुला छ!',
    reminderShiftStartedBody: 'तपाईंको सिफ्ट ({shift}) सुरु भइसक्यो — कृपया क्लक-इन गर्नुहोस्!',
    reminderShiftEndingTitle: 'सिफ्ट सकिन लागेको छ',
    reminderShiftEndingBody: 'तपाईंको सिफ्ट ({shift}) {mins} मिनेटमा सकिँदैछ। क्लक-आउट खुला छ!',
    reminderShiftEndedBody: 'तपाईंको सिफ्ट ({shift}) सकियो — कृपया क्लक-आउट गर्नुहोस्!',
    reminderEnableAlerts: 'अलर्ट अन गर्नुहोस्',
    reminderAlertsActive: 'अलर्ट सक्रिय',

    // Offline Banner
    offlineModeActive: 'अफलाइन मोड सक्रिय',
    offlineModeDesc: 'रेकर्ड फोनमा सुरक्षित गरिएको छ र इन्टरनेट आएपछि स्वतः अपलोड हुनेछ।',
    offlineQueuedCount: '{count} बाँकी',
    connectionRestored: 'इन्टरनेट फर्कियो ({count} बाँकी)',
    btnSyncNow: 'अहिले सिंक गर्नुहोस्',
    btnSyncing: 'सिंक हुँदैछ...',
    syncSuccessMsg: '{count} अफलाइन रेकर्ड सफलतापूर्वक पठाइयो!',
  },
} as const;

export type TranslationKey = keyof typeof translations.en;

export function getSavedGuardLang(): GuardLang {
  if (typeof window === 'undefined') return 'en';
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'en' || saved === 'ms' || saved === 'ne') return saved;
  return 'en';
}

export function setSavedGuardLang(lang: GuardLang) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, lang);
  window.dispatchEvent(new CustomEvent(LANG_EVENT, { detail: lang }));
}

export function translateGuard(
  lang: GuardLang,
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  const dict = translations[lang] || translations.en;
  let text: string = dict[key] || translations.en[key] || key;
  if (vars) {
    Object.entries(vars).forEach(([k, v]) => {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    });
  }
  return text;
}

export function useGuardLanguage() {
  const [lang, setLangState] = useState<GuardLang>('en');

  useEffect(() => {
    setLangState(getSavedGuardLang());

    const handleLangChange = (e: Event) => {
      const custom = e as CustomEvent<GuardLang>;
      if (custom.detail === 'en' || custom.detail === 'ms' || custom.detail === 'ne') {
        setLangState(custom.detail);
      } else {
        setLangState(getSavedGuardLang());
      }
    };

    window.addEventListener(LANG_EVENT, handleLangChange);
    window.addEventListener('storage', handleLangChange);
    return () => {
      window.removeEventListener(LANG_EVENT, handleLangChange);
      window.removeEventListener('storage', handleLangChange);
    };
  }, []);

  const setLang = useCallback((nextLang: GuardLang) => {
    setLangState(nextLang);
    setSavedGuardLang(nextLang);
  }, []);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => translateGuard(lang, key, vars),
    [lang]
  );

  return { lang, setLang, t };
}
