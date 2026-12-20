import { NextResponse } from 'next/server';
import {
  getGuards,
  getGuardPosts,
  getSettingsMap,
  insertAttendanceLog,
} from '@/lib/data-service';
import { calculateDistance } from '@/lib/geofence';
import { sendTelegramAlert } from '@/lib/telegram';

export const DEFAULT_SOS_PHONE = '0123456789';

export async function GET() {
  try {
    const settings = await getSettingsMap();
    const sosPhoneNumber = (settings.sos_phone_number || '').trim() || DEFAULT_SOS_PHONE;
    return NextResponse.json({ success: true, sosPhoneNumber });
  } catch (error: any) {
    console.error('Error fetching SOS config:', error);
    return NextResponse.json({
      success: true,
      sosPhoneNumber: DEFAULT_SOS_PHONE,
    });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      guardId,
      postId,
      latitude,
      longitude,
      accuracy = 10,
      source = 'Guard Check-In',
    } = body;

    if (!guardId) {
      return NextResponse.json(
        { success: false, message: 'Guard ID is required for SOS alert.' },
        { status: 400 }
      );
    }

    const [allGuards, allPosts, settings] = await Promise.all([
      getGuards(),
      getGuardPosts(),
      getSettingsMap(),
    ]);

    const guard = allGuards.find((g: any) => g.id.toUpperCase() === guardId.toUpperCase());
    if (!guard) {
      return NextResponse.json({ success: false, message: 'Guard record not found.' }, { status: 404 });
    }

    const targetPostId = postId || guard.activePostId;
    const post = allPosts.find((p: any) => p.id === targetPostId) || allPosts[0];
    const sosPhoneNumber = (settings.sos_phone_number || '').trim() || DEFAULT_SOS_PHONE;

    const userLat = latitude !== undefined && latitude !== null ? parseFloat(latitude) : post?.latitude || 0;
    const userLng = longitude !== undefined && longitude !== null ? parseFloat(longitude) : post?.longitude || 0;
    const userAcc = parseFloat(accuracy) || 10;

    const distance = post
      ? calculateDistance(userLat, userLng, post.latitude, post.longitude)
      : 0;
    const isWithin = post ? distance <= post.radius : true;

    const timestamp = new Date().toISOString();
    const alertId = `SOS-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const mapsLink = `https://maps.google.com/?q=${userLat},${userLng}`;
    const reviewNotes = `SOS EMERGENCY triggered from ${source}. Help Center dialed: ${sosPhoneNumber}. GPS: ${userLat.toFixed(6)}, ${userLng.toFixed(6)} (${Math.round(distance)}m from post). Map: ${mapsLink}`;

    if (post) {
      await insertAttendanceLog({
        id: alertId,
        guardId: guard.id,
        postId: post.id,
        type: 'SOS_ALERT',
        timestamp,
        latitude: userLat,
        longitude: userLng,
        accuracy: userAcc,
        distanceFromCenter: distance,
        isWithinGeofence: isWithin ? 1 : 0,
        status: 'SOS_EMERGENCY',
        selfieBase64: null,
        isMockLocation: 0,
        isOfflineSync: 0,
        reviewStatus: 'PENDING',
        reviewNotes,
      });
    }

    const alertMsg = `🆘 *SOS EMERGENCY ALERT — IMMEDIATE ACTION REQUIRED*\nOfficer: ${guard.name} (${guard.id})\nPhone: ${guard.phone || 'N/A'}\nPost: ${post?.name || 'Unassigned'}\nHelp Center Dialed: ${sosPhoneNumber}\nDistance from Post: ${Math.round(distance)}m\nLive GPS: ${userLat.toFixed(6)}, ${userLng.toFixed(6)}\nGoogle Maps: ${mapsLink}`;
    sendTelegramAlert(alertMsg).catch(() => {});

    return NextResponse.json({
      success: true,
      alertId,
      sosPhoneNumber,
      message: `SOS emergency alert sent to Admin. Calling Help Center (${sosPhoneNumber})...`,
    });
  } catch (error: any) {
    console.error('Error dispatching SOS alert:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to dispatch SOS alert: ' + error.message },
      { status: 500 }
    );
  }
}
