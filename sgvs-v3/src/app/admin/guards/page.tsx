'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  Edit3,
  Save,
  RefreshCw,
  Smartphone,
  Clock,
  ShieldCheck,
  Camera,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ScanFace,
  Trash2,
  X,
} from 'lucide-react';
import {
  extractFaceDescriptor,
  compressFacePhoto,
  loadImageFromDataUrl,
} from '@/lib/face-browser';

interface Guard {
  id: string;
  name: string;
  phone: string;
  pin: string;
  activePostId: string;
  postName?: string;
  shiftStart: string;
  shiftEnd: string;
  status: string;
  lastAction?: string;
  hasFaceProfile?: boolean;
  facePhotoBase64?: string | null;
}

interface Post {
  id: string;
  name: string;
}

export default function GuardsManagement() {
  const [guards, setGuards] = useState<Guard[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formId, setFormId] = useState('');
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formPin, setFormPin] = useState('');
  const [formPostId, setFormPostId] = useState('');
  const [formShiftStart, setFormShiftStart] = useState('08:00');
  const [formShiftEnd, setFormShiftEnd] = useState('20:00');

  // Face Enrollment State
  const [facePhotoPreview, setFacePhotoPreview] = useState<string | null>(null);
  const [faceDescriptor, setFaceDescriptor] = useState<number[] | null>(null);
  const [removeFaceProfile, setRemoveFaceProfile] = useState(false);
  const [faceStatus, setFaceStatus] = useState<{
    type: 'idle' | 'analyzing' | 'ready' | 'existing' | 'error';
    text: string;
  }>({ type: 'idle', text: '' });

  // Live Webcam Enrollment Modal State
  const [isWebcamOpen, setIsWebcamOpen] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [resG, resP] = await Promise.all([fetch('/api/guards'), fetch('/api/posts')]);
      const [dataG, dataP] = await Promise.all([resG.json(), resP.json()]);

      if (dataG.success) setGuards(dataG.guards);
      if (dataP.success) {
        setPosts(dataP.posts);
        if (dataP.posts.length > 0 && !formPostId) {
          setFormPostId(dataP.posts[0].id);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Cleanup webcam on unmount
  useEffect(() => {
    return () => {
      if (webcamStreamRef.current) {
        webcamStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopWebcam = () => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((t) => t.stop());
      webcamStreamRef.current = null;
    }
    setIsWebcamOpen(false);
    setWebcamError(null);
  };

  const openWebcam = async () => {
    setIsWebcamOpen(true);
    setWebcamError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      webcamStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err: any) {
      setWebcamError('Unable to access camera. Please allow camera permission or upload a photo instead.');
    }
  };

  const handleCaptureWebcam = async () => {
    if (!videoRef.current) return;
    setFaceStatus({ type: 'analyzing', text: 'Detecting face and extracting signature...' });

    try {
      const result = await extractFaceDescriptor(videoRef.current);
      if (!result.detected || !result.descriptor) {
        setFaceStatus({
          type: 'error',
          text: 'No clear face detected. Please face the camera in good lighting and try again.',
        });
        return;
      }

      const thumb = compressFacePhoto(videoRef.current, 320);
      setFacePhotoPreview(thumb);
      setFaceDescriptor(result.descriptor);
      setRemoveFaceProfile(false);
      setFaceStatus({
        type: 'ready',
        text: 'Face verified & ready to save (128-point signature extracted).',
      });
      stopWebcam();
    } catch (err: any) {
      setFaceStatus({ type: 'error', text: 'Face analysis failed: ' + err.message });
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFaceStatus({ type: 'analyzing', text: 'Analyzing photo & extracting face signature...' });
    setFaceDescriptor(null);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });

      const img = await loadImageFromDataUrl(dataUrl);
      const result = await extractFaceDescriptor(img);

      if (!result.detected || !result.descriptor) {
        setFacePhotoPreview(null);
        setFaceDescriptor(null);
        setFaceStatus({
          type: 'error',
          text: 'No clear front-facing face found in this photo. Please upload a clearer photo.',
        });
        return;
      }

      const thumb = compressFacePhoto(img, 320);
      setFacePhotoPreview(thumb);
      setFaceDescriptor(result.descriptor);
      setRemoveFaceProfile(false);
      setFaceStatus({
        type: 'ready',
        text: 'Face verified & ready to save (128-point signature extracted).',
      });
    } catch (err: any) {
      setFaceStatus({ type: 'error', text: 'Error reading photo: ' + err.message });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveFace = () => {
    setFacePhotoPreview(null);
    setFaceDescriptor(null);
    setRemoveFaceProfile(true);
    setFaceStatus({ type: 'idle', text: '' });
  };

  const handleEdit = (g: Guard) => {
    setEditingId(g.id);
    setFormId(g.id);
    setFormName(g.name);
    setFormPhone(g.phone || '');
    setFormPin(g.pin);
    setFormPostId(g.activePostId || (posts[0] ? posts[0].id : ''));
    setFormShiftStart(g.shiftStart || '08:00');
    setFormShiftEnd(g.shiftEnd || '20:00');
    setFacePhotoPreview(g.facePhotoBase64 || null);
    setFaceDescriptor(null);
    setRemoveFaceProfile(false);
    setFaceStatus(
      g.hasFaceProfile
        ? { type: 'existing', text: 'Face photo already enrolled. Upload a new photo to replace it.' }
        : { type: 'idle', text: '' }
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resetForm = () => {
    setEditingId(null);
    setFormId('');
    setFormName('');
    setFormPhone('');
    setFormPin('');
    setFormPostId(posts[0] ? posts[0].id : '');
    setFormShiftStart('08:00');
    setFormShiftEnd('20:00');
    setFacePhotoPreview(null);
    setFaceDescriptor(null);
    setRemoveFaceProfile(false);
    setFaceStatus({ type: 'idle', text: '' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formId.trim() || !formName.trim() || !formPin.trim()) {
      setMsg({ type: 'error', text: 'Please complete Officer ID, Full Name, and PIN.' });
      return;
    }

    if (faceStatus.type === 'analyzing') {
      setMsg({ type: 'error', text: 'Please wait for face analysis to finish.' });
      return;
    }

    setIsSaving(true);
    setMsg(null);

    try {
      const res = await fetch('/api/guards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: formId,
          name: formName,
          phone: formPhone,
          pin: formPin,
          activePostId: formPostId,
          shiftStart: formShiftStart,
          shiftEnd: formShiftEnd,
          status: 'ACTIVE',
          facePhotoBase64: faceDescriptor ? facePhotoPreview : undefined,
          faceDescriptor: faceDescriptor || undefined,
          removeFaceProfile,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setMsg({ type: 'success', text: data.message });
        resetForm();
        fetchData();
      } else {
        setMsg({ type: 'error', text: data.message || 'Failed to save guard.' });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            Security Guard Roster
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Manage officer profiles, reference face photos for selfie verification, post assignments, and shifts.
          </p>
        </div>

        <button
          onClick={fetchData}
          disabled={loading}
          className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5 shadow-xs transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-sky-600 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form */}
        <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-600" />
              <h2 className="text-sm font-bold text-slate-900">
                {editingId ? 'Edit Officer Profile' : 'Enroll New Officer'}
              </h2>
            </div>
            {editingId && (
              <button onClick={resetForm} className="text-xs text-slate-400 hover:text-slate-600">
                Cancel
              </button>
            )}
          </div>

          {msg && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold ${
                msg.type === 'success'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {msg.text}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-3.5 text-xs">
            {/* Reference Face Photo Enrollment */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <label className="font-bold text-slate-800 flex items-center gap-1.5">
                  <ScanFace className="w-4 h-4 text-sky-600" />
                  Face Verification Photo
                </label>
                {facePhotoPreview && (
                  <button
                    type="button"
                    onClick={handleRemoveFace}
                    className="text-[11px] text-rose-600 hover:text-rose-700 font-semibold flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                  {facePhotoPreview ? (
                    <img src={facePhotoPreview} alt="Officer face" className="w-full h-full object-cover" />
                  ) : (
                    <ScanFace className="w-7 h-7 text-slate-300" />
                  )}
                </div>

                <div className="flex-1 space-y-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={faceStatus.type === 'analyzing'}
                      className="flex-1 py-2 px-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-[11px] flex items-center justify-center gap-1 transition disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5 text-sky-600" />
                      Upload
                    </button>
                    <button
                      type="button"
                      onClick={openWebcam}
                      disabled={faceStatus.type === 'analyzing'}
                      className="flex-1 py-2 px-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 font-bold text-[11px] flex items-center justify-center gap-1 transition disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Camera
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Upload 1 clear front-facing photo to enable automatic selfie face matching.
                  </p>
                </div>
              </div>

              {faceStatus.text && (
                <div
                  className={`p-2 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 ${
                    faceStatus.type === 'analyzing'
                      ? 'bg-sky-50 text-sky-700 border border-sky-200'
                      : faceStatus.type === 'ready' || faceStatus.type === 'existing'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}
                >
                  {faceStatus.type === 'analyzing' ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : faceStatus.type === 'error' ? (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{faceStatus.text}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Guard ID</label>
                <input
                  type="text"
                  value={formId}
                  disabled={!!editingId}
                  onChange={(e) => setFormId(e.target.value.toUpperCase())}
                  placeholder="e.g. SG-105"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs focus:bg-white focus:border-sky-500 outline-none disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">4-Digit PIN</label>
                <input
                  type="password"
                  maxLength={6}
                  value={formPin}
                  onChange={(e) => setFormPin(e.target.value)}
                  placeholder="••••"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs text-center focus:bg-white focus:border-sky-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Officer Full Name</label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. MOHD KHAIRUL ISMAIL"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-semibold focus:bg-white focus:border-sky-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Phone Contact</label>
              <input
                type="text"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="e.g. +6012-3456789"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:bg-white focus:border-sky-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Assigned Guard Post</label>
              <select
                value={formPostId}
                onChange={(e) => setFormPostId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-semibold focus:bg-white focus:border-sky-500 outline-none"
              >
                {posts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Shift Start</label>
                <input
                  type="time"
                  value={formShiftStart}
                  onChange={(e) => setFormShiftStart(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs focus:bg-white focus:border-sky-500 outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Shift End</label>
                <input
                  type="time"
                  value={formShiftEnd}
                  onChange={(e) => setFormShiftEnd(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 font-mono text-xs focus:bg-white focus:border-sky-500 outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSaving || faceStatus.type === 'analyzing'}
              className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-sm transition flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isSaving ? 'Saving...' : editingId ? 'Update Officer' : 'Enroll Officer'}
            </button>
          </form>
        </div>

        {/* Guards Roster Cards */}
        <div className="lg:col-span-2 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {guards.map((guard) => {
              const isOnDuty = guard.lastAction === 'CLOCK_IN';

              return (
                <div
                  key={guard.id}
                  className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between mb-2 gap-2">
                      <div className="flex items-center gap-2.5">
                        {guard.facePhotoBase64 ? (
                          <img
                            src={guard.facePhotoBase64}
                            alt={guard.name}
                            className="w-10 h-10 rounded-xl object-cover border border-emerald-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 font-mono font-black text-xs flex items-center justify-center shrink-0">
                            {guard.id.slice(-3)}
                          </div>
                        )}
                        <div>
                          <h3 className="text-xs font-bold text-slate-900">{guard.name}</h3>
                          <span className="text-[10px] text-slate-400 font-mono">ID: {guard.id}</span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isOnDuty
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isOnDuty ? '● On-Duty' : '○ Off-Duty'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold flex items-center gap-1 ${
                            guard.hasFaceProfile
                              ? 'bg-sky-50 text-sky-700 border border-sky-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          <ScanFace className="w-2.5 h-2.5" />
                          {guard.hasFaceProfile ? 'Face Enrolled' : 'No Face Photo'}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1 my-3 text-[11px] text-slate-600">
                      <p className="flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-sky-600" />
                        <span>Post: <b>{guard.postName || 'Unassigned'}</b></span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>Shift: {guard.shiftStart} - {guard.shiftEnd}</span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                        <span>{guard.phone || 'No phone'}</span>
                      </p>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-[10px] text-slate-400 font-mono">PIN: ••••</span>
                    <button
                      onClick={() => handleEdit(guard)}
                      className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-[11px] flex items-center gap-1 border border-slate-200"
                    >
                      <Edit3 className="w-3 h-3" />
                      Edit
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Webcam Capture Modal for Guard Face Enrollment */}
      {isWebcamOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={stopWebcam}
        >
          <div
            className="bg-white rounded-3xl max-w-sm w-full overflow-hidden border border-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <ScanFace className="w-4 h-4 text-sky-600" />
                <h3 className="text-xs font-bold text-slate-900">Capture Guard Reference Photo</h3>
              </div>
              <button onClick={stopWebcam} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative bg-black aspect-[4/3] flex items-center justify-center overflow-hidden">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-40 h-48 border-2 border-dashed border-white/70 rounded-full"></div>
              </div>
              {webcamError && (
                <div className="absolute bottom-3 left-3 right-3 bg-rose-600 text-white p-2.5 rounded-xl text-xs">
                  {webcamError}
                </div>
              )}
            </div>

            <div className="p-4 flex gap-2">
              <button
                type="button"
                onClick={stopWebcam}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCaptureWebcam}
                disabled={!!webcamError || faceStatus.type === 'analyzing'}
                className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                {faceStatus.type === 'analyzing' ? 'Analyzing...' : 'Capture Face'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
