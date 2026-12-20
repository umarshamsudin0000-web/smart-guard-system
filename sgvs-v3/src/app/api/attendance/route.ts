import { NextResponse } from 'next/server';
import {
  getAttendanceLogs,
  insertAttendanceLog,
  getGuardPosts,
  getGuards,
  getLatestValidAttendanceForGuard,
  processAutoClockOuts,
  getGuardFaceProfile,
} from '@/lib/data-service';
import { calculateDistance } from '@/lib/geofence';
import { sendTelegramAlert } from '@/lib/telegram';
import { validateClockInSchedule, evaluateClockOutSchedule } from '@/lib/shift-rules';
import { isValidFaceDescriptor, compareFaceDescriptors } from '@/lib/face-match';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || undefined;
    const guardId = searchParams.get('guardId') || undefined;
    const postId = searchParams.get('postId') || undefined;
    const limit = parseInt(searchParams.get('limit') || '100');

    // Automatically close any open shifts that passed 4 hours after shift end (AUTO_OUT)
    await processAutoClockOuts(guardId);

    const logs = await getAttendanceLogs({ status, guardId, postId, limit });
    return NextResponse.json({ success: true, logs });
  } catch (error: any) {
    console.error('Error fetching attendance logs:', error);
    return NextResponse.json({ success: false, message: 'Failed to retrieve attendance logs.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      guardId,
      postId,
      type = 'CLOCK_IN',
      latitude,
      longitude,
      accuracy = 10,
      selfieBase64,
      liveFaceDescriptor,
      isMockLocation = 0,
      isOfflineSync = 0,
      clientTimestamp,
    } = body;

    if (!guardId || !postId || latitude === undefined || longitude === undefined) {
      return NextResponse.json(
        {
          success: false,
          message: 'Guard ID, Post ID, and GPS coordinates are required.',
        },
        { status: 400 }
      );
    }

    if (type !== 'CLOCK_IN' && type !== 'CLOCK_OUT') {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid attendance action type.',
        },
        { status: 400 }
      );
    }

    const [allGuards, allPosts] = await Promise.all([
      getGuards(),
      getGuardPosts(),
    ]);

    const guard = allGuards.find((g: any) => g.id.toUpperCase() === guardId.toUpperCase());
    if (!guard) {
      return NextResponse.json({ success: false, message: 'Guard record not found.' }, { status: 404 });
    }

    const post = allPosts.find((p: any) => p.id === postId);
    if (!post) {
      return NextResponse.json({ success: false, message: 'Guard post not found.' }, { status: 404 });
    }

    // 0. Run auto clock-out check for this guard before evaluating new actions
    await processAutoClockOuts(guard.id);

    const latestValid = await getLatestValidAttendanceForGuard(guard.id);
    const isCurrentlyClockedIn = latestValid?.type === 'CLOCK_IN';
    const faceProfile = await getGuardFaceProfile(guard.id);

    // 1. Strict Geofence Distance Validation
    const userLat = parseFloat(latitude);
    const userLng = parseFloat(longitude);
    const userAcc = parseFloat(accuracy);
    const distance = calculateDistance(userLat, userLng, post.latitude, post.longitude);
    const isWithin = distance <= post.radius;

    // 2. Timestamp (use server time unless offline sync)
    const timestamp = isOfflineSync && clientTimestamp ? clientTimestamp : new Date().toISOString();
    const logTime = new Date(timestamp);

    // =========================================================================
    // CLOCK IN RULES (1, 2, 3, 4)
    // =========================================================================
    if (type === 'CLOCK_IN') {
      if (isCurrentlyClockedIn) {
        return NextResponse.json(
          {
            success: false,
            blocked: true,
            reason: 'ALREADY_CLOCKED_IN',
            message: 'You are already clocked in for your current shift. Please clock out first.',
          },
          { status: 400 }
        );
      }

      // Rule 1: Block clock-in outside post perimeter & alert Admin
      if (isMockLocation || !isWithin) {
        const alertId = `ALERT-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
        const roundedDist = Math.round(distance);
        const reviewNotes = isMockLocation
          ? 'Blocked clock-in attempt: Mock GPS / location spoofing detected on device'
          : `Blocked out-of-bounds clock-in attempt: ${roundedDist}m from post center (allowed limit: ${post.radius}m)`;

        await insertAttendanceLog({
          id: alertId,
          guardId: guard.id,
          postId: post.id,
          type: 'CLOCK_IN_ATTEMPT',
          timestamp,
          latitude: userLat,
          longitude: userLng,
          accuracy: userAcc,
          distanceFromCenter: distance,
          isWithinGeofence: 0,
          status: 'FLAGGED_OUT_OF_BOUNDS',
          selfieBase64: selfieBase64 || null,
          isMockLocation: isMockLocation ? 1 : 0,
          isOfflineSync: isOfflineSync ? 1 : 0,
          reviewStatus: 'PENDING',
          reviewNotes,
        });

        const alertMsg = `🚨 *OUT-OF-BOUNDS CLOCK-IN ATTEMPT BLOCKED*\nGuard: ${guard.name} (${guard.id})\nPost: ${post.name}\nDistance: ${roundedDist}m from post center (Fence: ${post.radius}m)\nAction: Clock-in rejected by system`;
        sendTelegramAlert(alertMsg).catch(() => {});

        return NextResponse.json(
          {
            success: false,
            blocked: true,
            reason: isMockLocation ? 'MOCK_LOCATION' : 'OUT_OF_BOUNDS',
            alertSent: true,
            distance: roundedDist,
            radius: post.radius,
            message: isMockLocation
              ? 'Clock-in blocked! Mock location was detected on your device. Admin has been alerted.'
              : `Clock-in blocked! You are ${roundedDist}m away from ${post.name} (must be within ${post.radius}m). Please move inside the post area. Admin has been alerted.`,
          },
          { status: 403 }
        );
      }

      // Rules 2, 3, 4: Shift schedule validation (30m early -> ON_TIME, +5m grace -> ON_TIME, >5m during shift -> LATE_IN, outside -> BLOCKED)
      const scheduleResult = validateClockInSchedule(logTime, guard.shiftStart, guard.shiftEnd);
      if (!scheduleResult.allowed) {
        return NextResponse.json(
          {
            success: false,
            blocked: true,
            reason: 'OUTSIDE_SHIFT',
            message: scheduleResult.message,
          },
          { status: 403 }
        );
      }

      // Face Verification Rule: if officer has an enrolled face photo, verify 128-D signature matches
      let faceMatchNote = '';
      if (faceProfile) {
        const hasValidLive = isValidFaceDescriptor(liveFaceDescriptor);
        const faceCheck = hasValidLive
          ? compareFaceDescriptors(liveFaceDescriptor, faceProfile.descriptor)
          : null;

        if (!faceCheck || !faceCheck.isMatch) {
          const alertId = `ALERT-FACE-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
          const simText = faceCheck ? `${faceCheck.similarityPct}%` : '0%';
          const reviewNotes = faceCheck
            ? `Blocked clock-in: Face verification mismatch (Similarity: ${faceCheck.similarityPct}%, distance: ${faceCheck.distance})`
            : 'Blocked clock-in: No valid face detected in selfie photo';

          await insertAttendanceLog({
            id: alertId,
            guardId: guard.id,
            postId: post.id,
            type: 'CLOCK_IN_ATTEMPT',
            timestamp,
            latitude: userLat,
            longitude: userLng,
            accuracy: userAcc,
            distanceFromCenter: distance,
            isWithinGeofence: 1,
            status: 'FACE_MISMATCH',
            selfieBase64: selfieBase64 || null,
            isMockLocation: 0,
            isOfflineSync: isOfflineSync ? 1 : 0,
            reviewStatus: 'PENDING',
            reviewNotes,
          });

          const alertMsg = `🚨 *FACE VERIFICATION FAILED (FACE_MISMATCH)*\nGuard: ${guard.name} (${guard.id})\nPost: ${post.name}\nAction: CLOCK_IN\nSimilarity: ${simText}\nResult: Clock-in blocked and flagged for Admin review`;
          sendTelegramAlert(alertMsg).catch(() => {});

          return NextResponse.json(
            {
              success: false,
              blocked: true,
              reason: 'FACE_MISMATCH',
              alertSent: true,
              similarityPct: faceCheck?.similarityPct ?? 0,
              message: `Face verification failed! Your selfie does not match the registered photo for ${guard.name} (match: ${simText}). Clock-in is blocked and Admin has been alerted.`,
            },
            { status: 403 }
          );
        }

        faceMatchNote = ` | Face Verified (${faceCheck.similarityPct}% match)`;
      }

      const logId = `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

      await insertAttendanceLog({
        id: logId,
        guardId: guard.id,
        postId: post.id,
        type: 'CLOCK_IN',
        timestamp,
        latitude: userLat,
        longitude: userLng,
        accuracy: userAcc,
        distanceFromCenter: distance,
        isWithinGeofence: 1,
        status: scheduleResult.status, // 'ON_TIME' | 'LATE_IN'
        selfieBase64: selfieBase64 || null,
        isMockLocation: 0,
        isOfflineSync: isOfflineSync ? 1 : 0,
        reviewStatus: 'APPROVED',
        reviewNotes: `${scheduleResult.notes}${faceMatchNote}`,
      });

      return NextResponse.json({
        success: true,
        message: scheduleResult.message,
        log: {
          id: logId,
          guardName: guard.name,
          postName: post.name,
          type: 'CLOCK_IN',
          timestamp,
          distanceFromCenter: distance,
          isWithinGeofence: true,
          status: scheduleResult.status,
          reviewStatus: 'APPROVED',
        },
      });
    }

    // =========================================================================
    // CLOCK OUT RULES (5, 6)
    // =========================================================================
    // Rule 5: Cannot clock out without clocking in first
    if (!isCurrentlyClockedIn) {
      const wasAutoOut = latestValid?.type === 'CLOCK_OUT' && latestValid?.status === 'AUTO_OUT';
      return NextResponse.json(
        {
          success: false,
          blocked: true,
          reason: wasAutoOut ? 'ALREADY_AUTO_OUT' : 'NOT_CLOCKED_IN',
          message: wasAutoOut
            ? 'Your previous shift was already automatically clocked out (AUTO_OUT) 4 hours after shift end.'
            : 'You cannot clock out because you have not clocked in yet.',
        },
        { status: 400 }
      );
    }

    // Rule 6: Clock-out window evaluation
    // Before (shiftEnd - 5m) -> BLOCKED & flagged as EARLY_OUT (alert Admin)
    // [shiftEnd - 5m, shiftEnd + 30m] -> ON_TIME
    // (shiftEnd + 30m, shiftEnd + 4h) -> LATE_OUT
    // >= (shiftEnd + 4h) -> AUTO_OUT
    const clockOutEval = evaluateClockOutSchedule(
      logTime,
      new Date(latestValid.timestamp),
      guard.shiftStart,
      guard.shiftEnd
    );

    if (!clockOutEval.allowed && clockOutEval.status === 'EARLY_OUT') {
      const alertId = `ALERT-OUT-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

      await insertAttendanceLog({
        id: alertId,
        guardId: guard.id,
        postId: post.id,
        type: 'CLOCK_OUT_ATTEMPT',
        timestamp,
        latitude: userLat,
        longitude: userLng,
        accuracy: userAcc,
        distanceFromCenter: distance,
        isWithinGeofence: isWithin ? 1 : 0,
        status: 'EARLY_OUT',
        selfieBase64: selfieBase64 || null,
        isMockLocation: isMockLocation ? 1 : 0,
        isOfflineSync: isOfflineSync ? 1 : 0,
        reviewStatus: 'PENDING',
        reviewNotes: clockOutEval.notes,
      });

      const alertMsg = `🚨 *EARLY CLOCK-OUT ATTEMPT BLOCKED (EARLY_OUT)*\nGuard: ${guard.name} (${guard.id})\nPost: ${post.name}\nShift: ${guard.shiftStart} - ${guard.shiftEnd}\nDetails: ${clockOutEval.notes}\nAction: Clock-out rejected; officer remains on duty`;
      sendTelegramAlert(alertMsg).catch(() => {});

      return NextResponse.json(
        {
          success: false,
          blocked: true,
          reason: 'EARLY_OUT',
          alertSent: true,
          allowedFromTime: clockOutEval.allowedFromTime,
          message: clockOutEval.message,
        },
        { status: 403 }
      );
    }

    // Face Verification on Clock-Out as well (when guard has an enrolled face photo)
    let outFaceMatchNote = '';
    if (faceProfile) {
      const hasValidLive = isValidFaceDescriptor(liveFaceDescriptor);
      const faceCheck = hasValidLive
        ? compareFaceDescriptors(liveFaceDescriptor, faceProfile.descriptor)
        : null;

      if (!faceCheck || !faceCheck.isMatch) {
        const alertId = `ALERT-FACE-OUT-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
        const simText = faceCheck ? `${faceCheck.similarityPct}%` : '0%';
        const reviewNotes = faceCheck
          ? `Blocked clock-out: Face verification mismatch (Similarity: ${faceCheck.similarityPct}%, distance: ${faceCheck.distance})`
          : 'Blocked clock-out: No valid face detected in selfie photo';

        await insertAttendanceLog({
          id: alertId,
          guardId: guard.id,
          postId: post.id,
          type: 'CLOCK_OUT_ATTEMPT',
          timestamp,
          latitude: userLat,
          longitude: userLng,
          accuracy: userAcc,
          distanceFromCenter: distance,
          isWithinGeofence: isWithin ? 1 : 0,
          status: 'FACE_MISMATCH',
          selfieBase64: selfieBase64 || null,
          isMockLocation: isMockLocation ? 1 : 0,
          isOfflineSync: isOfflineSync ? 1 : 0,
          reviewStatus: 'PENDING',
          reviewNotes,
        });

        const alertMsg = `🚨 *FACE VERIFICATION FAILED ON CLOCK-OUT (FACE_MISMATCH)*\nGuard: ${guard.name} (${guard.id})\nPost: ${post.name}\nAction: CLOCK_OUT\nSimilarity: ${simText}\nResult: Clock-out blocked and flagged for Admin review`;
        sendTelegramAlert(alertMsg).catch(() => {});

        return NextResponse.json(
          {
            success: false,
            blocked: true,
            reason: 'FACE_MISMATCH',
            alertSent: true,
            similarityPct: faceCheck?.similarityPct ?? 0,
            message: `Face verification failed! Your selfie does not match the registered photo for ${guard.name} (match: ${simText}). Clock-out is blocked and Admin has been alerted.`,
          },
          { status: 403 }
        );
      }

      outFaceMatchNote = ` | Face Verified (${faceCheck.similarityPct}% match)`;
    }

    const logId = `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    await insertAttendanceLog({
      id: logId,
      guardId: guard.id,
      postId: post.id,
      type: 'CLOCK_OUT',
      timestamp: clockOutEval.shouldAutoClockOut ? clockOutEval.autoClockOutAt.toISOString() : timestamp,
      latitude: userLat,
      longitude: userLng,
      accuracy: userAcc,
      distanceFromCenter: distance,
      isWithinGeofence: isWithin ? 1 : 0,
      status: clockOutEval.status, // 'ON_TIME' | 'LATE_OUT' | 'AUTO_OUT'
      selfieBase64: selfieBase64 || null,
      isMockLocation: isMockLocation ? 1 : 0,
      isOfflineSync: isOfflineSync ? 1 : 0,
      reviewStatus: 'APPROVED',
      reviewNotes: `${clockOutEval.notes}${outFaceMatchNote}`,
    });

    return NextResponse.json({
      success: true,
      message: clockOutEval.message,
      log: {
        id: logId,
        guardName: guard.name,
        postName: post.name,
        type: 'CLOCK_OUT',
        timestamp: clockOutEval.shouldAutoClockOut ? clockOutEval.autoClockOutAt.toISOString() : timestamp,
        distanceFromCenter: distance,
        isWithinGeofence: isWithin,
        status: clockOutEval.status,
        reviewStatus: 'APPROVED',
      },
    });
  } catch (error: any) {
    console.error('Error logging attendance:', error);
    return NextResponse.json(
      { success: false, message: 'Server error processing attendance: ' + error.message },
      { status: 500 }
    );
  }
}
