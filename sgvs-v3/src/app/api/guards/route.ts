import { NextResponse } from 'next/server';
import {
  getGuards,
  saveGuard,
  processAutoClockOuts,
  saveGuardFaceProfile,
  deleteGuardFaceProfile,
} from '@/lib/data-service';
import { isValidFaceDescriptor } from '@/lib/face-match';

export async function GET() {
  try {
    await processAutoClockOuts();
    const guards = await getGuards();
    return NextResponse.json({ success: true, guards });
  } catch (error: any) {
    console.error('Error fetching guards:', error);
    return NextResponse.json({ success: false, message: 'Failed to retrieve guard roster.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      id,
      name,
      phone,
      pin,
      activePostId,
      shiftStart,
      shiftEnd,
      status,
      facePhotoBase64,
      faceDescriptor,
      removeFaceProfile,
    } = body;

    if (!id || !name || !pin) {
      return NextResponse.json({ success: false, message: 'ID, Name, and PIN are required.' }, { status: 400 });
    }

    const normalizedId = id.toUpperCase().trim();

    await saveGuard({
      id: normalizedId,
      name: name.trim(),
      phone: phone?.trim(),
      pin: pin.trim(),
      activePostId: activePostId || undefined,
      shiftStart: shiftStart || '08:00',
      shiftEnd: shiftEnd || '20:00',
      status: status || 'ACTIVE',
    });

    if (removeFaceProfile) {
      await deleteGuardFaceProfile(normalizedId);
    } else if (facePhotoBase64 && isValidFaceDescriptor(faceDescriptor)) {
      await saveGuardFaceProfile(normalizedId, facePhotoBase64, faceDescriptor);
    }

    return NextResponse.json({ success: true, message: 'Guard profile saved successfully.' });
  } catch (error: any) {
    console.error('Error saving guard:', error);
    return NextResponse.json({ success: false, message: 'Failed to save guard: ' + error.message }, { status: 500 });
  }
}
