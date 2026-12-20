'use client';

import React, { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle, XCircle, Eye, RefreshCw, MapPin, ShieldAlert } from 'lucide-react';
import LeafletMap from '@/components/LeafletMap';

export default function FlaggedInquiriesPage() {
  const [flaggedLogs, setFlaggedLogs] = useState<any[]>([]);
  const [guardPhotoMap, setGuardPhotoMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [selectedLog, setSelectedLog] = useState<any | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchFlagged = async () => {
    setLoading(true);
    try {
      const [res, resGuards] = await Promise.all([
        fetch('/api/attendance?status=FLAGGED_OUT_OF_BOUNDS,EARLY_OUT,FACE_MISMATCH,SOS_EMERGENCY&limit=50'),
        fetch('/api/guards'),
      ]);
      const [data, dataGuards] = await Promise.all([res.json(), resGuards.json()]);
      if (dataGuards.success && Array.isArray(dataGuards.guards)) {
        const photoMap: Record<string, string> = {};
        dataGuards.guards.forEach((g: any) => {
          if (g.facePhotoBase64) photoMap[g.id.toUpperCase()] = g.facePhotoBase64;
        });
        setGuardPhotoMap(photoMap);
      }
      if (data.success) {
        setFlaggedLogs(data.logs);
        if (data.logs.length > 0 && !selectedLog) {
          setSelectedLog(data.logs[0]);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFlagged();
  }, []);

  const handleReviewAction = async (action: 'APPROVED' | 'REJECTED') => {
    if (!selectedLog) return;
    setIsSubmitting(true);
    setActionMsg(null);

    try {
      const res = await fetch('/api/attendance/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logId: selectedLog.id,
          action,
          notes: reviewNotes,
          reviewedBy: 'OPERATIONS_SUPERVISOR',
        }),
      });

      const data = await res.json();
      if (data.success) {
        setActionMsg({ type: 'success', text: `Log marked as ${action}.` });
        setReviewNotes('');
        fetchFlagged();
      } else {
        setActionMsg({ type: 'error', text: data.message || 'Action failed.' });
      }
    } catch (e: any) {
      setActionMsg({ type: 'error', text: e.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-rose-600" />
            Integrity & Flagged Incident Inquiries
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Audit SOS emergency alerts, face mismatch blocks (FACE_MISMATCH), out-of-bounds clock-ins, and early clock-outs (EARLY_OUT).
          </p>
        </div>

        <button
          onClick={fetchFlagged}
          disabled={loading}
          className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5 shadow-xs transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-sky-600 ${loading ? 'animate-spin' : ''}`} />
          Refresh Queue
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Flagged Queue List */}
        <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Pending Audit ({flaggedLogs.length})
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                Action Required
              </span>
            </div>

            <div className="space-y-2 overflow-y-auto max-h-[500px] pr-1">
              {flaggedLogs.length === 0 ? (
                <div className="py-16 text-center text-slate-400">
                  <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700">Zero Integrity Breaches</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">All officer check-ins are within post fences.</p>
                </div>
              ) : (
                flaggedLogs.map((log) => {
                  const isSelected = selectedLog?.id === log.id;
                  const dateObj = new Date(log.timestamp);
                  const timeFormatted = dateObj.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

                  return (
                    <div
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className={`p-3 rounded-2xl border cursor-pointer transition ${
                        isSelected
                          ? 'bg-rose-50/70 border-rose-300 shadow-xs'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100/70'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold text-slate-900">{log.guardName}</span>
                        <span className="text-[10px] font-mono text-slate-500">{timeFormatted}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-600 truncate max-w-[140px]">{log.postName}</span>
                        <span className="text-rose-600 font-bold font-mono">
                          {log.status === 'SOS_EMERGENCY'
                            ? '🆘 SOS'
                            : log.status === 'FACE_MISMATCH'
                            ? 'FACE_MISMATCH'
                            : log.status === 'EARLY_OUT'
                            ? 'EARLY_OUT'
                            : `${Math.round(log.distanceFromCenter)}m away`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-1.5">
                        <span className="text-[10px] font-semibold text-rose-700">
                          {log.status === 'SOS_EMERGENCY'
                            ? 'SOS Emergency Alert'
                            : log.status === 'FACE_MISMATCH'
                            ? 'Blocked Face Mismatch'
                            : log.type === 'CLOCK_IN_ATTEMPT'
                            ? 'Blocked Clock-In Attempt'
                            : log.type === 'CLOCK_OUT_ATTEMPT' || log.status === 'EARLY_OUT'
                            ? 'Blocked Early Clock-Out'
                            : log.type}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                            log.reviewStatus === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-700'
                              : log.reviewStatus === 'REJECTED'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {log.reviewStatus || 'PENDING'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Selected Log Forensic Detail */}
        <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
          {selectedLog ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
                <div>
                  <span className="text-[10px] font-mono font-bold text-rose-700 uppercase tracking-wider block">
                    INCIDENT REF: {selectedLog.id}
                  </span>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {selectedLog.guardName} ({selectedLog.guardId})
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                      selectedLog.status === 'SOS_EMERGENCY'
                        ? 'bg-red-600 text-white'
                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                    }`}
                  >
                    {selectedLog.status === 'SOS_EMERGENCY'
                      ? '🆘 SOS EMERGENCY ALERT'
                      : selectedLog.status === 'FACE_MISMATCH'
                      ? 'FACE_MISMATCH (Blocked Selfie)'
                      : selectedLog.status === 'EARLY_OUT' || selectedLog.type === 'CLOCK_OUT_ATTEMPT'
                      ? 'EARLY_OUT (Blocked Early Clock-Out)'
                      : selectedLog.type === 'CLOCK_IN_ATTEMPT'
                      ? `Blocked Out-of-Bounds Clock-In (${Math.round(selectedLog.distanceFromCenter)}m)`
                      : `Out of Bounds (${Math.round(selectedLog.distanceFromCenter)}m)`}
                  </span>
                </div>
              </div>

              {actionMsg && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold ${
                    actionMsg.type === 'success'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                  }`}
                >
                  {actionMsg.text}
                </div>
              )}

              {/* Forensic Details Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Photo & Metadata */}
                <div className="space-y-3">
                  {selectedLog.status === 'FACE_MISMATCH' && guardPhotoMap[selectedLog.guardId?.toUpperCase()] ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold text-emerald-700 uppercase block text-center">
                          Registered Photo
                        </span>
                        <div className="aspect-[3/4] bg-black rounded-2xl overflow-hidden border-2 border-emerald-200">
                          <img
                            src={guardPhotoMap[selectedLog.guardId.toUpperCase()]}
                            alt="Registered officer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold text-rose-700 uppercase block text-center">
                          Rejected Selfie
                        </span>
                        <div className="aspect-[3/4] bg-black rounded-2xl overflow-hidden border-2 border-rose-300 flex items-center justify-center">
                          {selectedLog.selfieBase64 ? (
                            <img
                              src={selectedLog.selfieBase64}
                              alt="Rejected selfie"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-[10px] text-slate-400 px-2 text-center">No selfie</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="aspect-[4/3] bg-black rounded-2xl overflow-hidden border border-slate-200 flex items-center justify-center">
                      {selectedLog.selfieBase64 ? (
                        <img
                          src={selectedLog.selfieBase64}
                          alt="Security proof"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-center px-4">
                          <ShieldAlert className="w-7 h-7 text-rose-400 mx-auto mb-1.5" />
                          <span className="text-xs text-slate-300 font-semibold block">
                            {selectedLog.status === 'SOS_EMERGENCY'
                              ? 'Emergency SOS dispatched with live GPS pin'
                              : selectedLog.type === 'CLOCK_IN_ATTEMPT'
                              ? 'Clock-in blocked before selfie capture'
                              : selectedLog.type === 'CLOCK_OUT_ATTEMPT' || selectedLog.status === 'EARLY_OUT'
                              ? 'Early clock-out blocked before selfie capture'
                              : 'No photo captured'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1 text-slate-600">
                    <p><b>Target Post:</b> {selectedLog.postName} (Radius: {selectedLog.postRadius || 35}m)</p>
                    <p><b>Actual Distance:</b> <span className="text-rose-600 font-bold">{Math.round(selectedLog.distanceFromCenter)} meters</span></p>
                    <p><b>GPS Accuracy:</b> ±{selectedLog.accuracy || 8}m</p>
                    <p><b>Flag Heuristic:</b> {selectedLog.reviewNotes || 'Location exceeded allowed boundary'}</p>
                  </div>
                </div>

                {/* Map & Resolution Form */}
                <div className="space-y-3 flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-rose-600" />
                      Geofence Breach Map
                    </h4>
                    <LeafletMap
                      userLocation={{ latitude: selectedLog.latitude, longitude: selectedLog.longitude }}
                      selectedLocation={{
                        latitude: selectedLog.latitude,
                        longitude: selectedLog.longitude,
                        radius: selectedLog.postRadius || 35,
                      }}
                      height="200px"
                      zoom={17}
                    />
                    <a
                      href={`https://maps.google.com/?q=${selectedLog.latitude},${selectedLog.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-600 hover:text-sky-700 underline underline-offset-2"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Open Guard GPS Location in Google Maps →
                    </a>
                  </div>

                  {/* Resolution Input */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <label className="block text-xs font-bold text-slate-700">Supervisor Audit Decision</label>
                    <input
                      type="text"
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="Add justification or reason (e.g. Officer was guiding emergency vehicles)..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:bg-white focus:border-sky-500 outline-none"
                    />

                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => handleReviewAction('REJECTED')}
                        className="flex-1 py-2.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-95"
                      >
                        <XCircle className="w-4 h-4" />
                        Reject & Penalize
                      </button>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => handleReviewAction('APPROVED')}
                        className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95"
                      >
                        <CheckCircle className="w-4 h-4" />
                        Approve Exception
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="py-24 text-center text-slate-400">
              <AlertTriangle className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-semibold">Select an incident from the queue to inspect telemetry.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
