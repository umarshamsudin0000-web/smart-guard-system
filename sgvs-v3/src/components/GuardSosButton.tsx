'use client';

import React, { useState, useEffect } from 'react';
import { PhoneCall, ShieldAlert, X } from 'lucide-react';
import { useGuardLanguage } from '@/lib/guard-i18n';
import { dialEmergencyPhone } from '@/lib/shift-notifications';

interface GuardSosButtonProps {
  guardId: string;
  postId: string;
  latitude: number | null;
  longitude: number | null;
  accuracy?: number;
  fallbackLat?: number;
  fallbackLng?: number;
  source?: string;
  compact?: boolean;
  onDispatched?: (message: string) => void;
}

export default function GuardSosButton({
  guardId,
  postId,
  latitude,
  longitude,
  accuracy = 10,
  fallbackLat = 0,
  fallbackLng = 0,
  source = 'Guard App',
  compact = false,
  onDispatched,
}: GuardSosButtonProps) {
  const { t } = useGuardLanguage();
  const [sosPhone, setSosPhone] = useState('0123456789');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    fetch('/api/sos')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.sosPhoneNumber) {
          setSosPhone(data.sosPhoneNumber);
        }
      })
      .catch(() => {});
  }, []);

  const handleConfirmSos = async () => {
    if (sending) return;
    setSending(true);

    const latToSend = latitude !== null ? latitude : fallbackLat;
    const lngToSend = longitude !== null ? longitude : fallbackLng;
    let targetPhone = sosPhone;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);

      const res = await fetch('/api/sos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          guardId,
          postId,
          latitude: latToSend,
          longitude: lngToSend,
          accuracy,
          source,
        }),
      });
      clearTimeout(timeout);

      const data = await res.json();
      if (data.sosPhoneNumber) {
        targetPhone = data.sosPhoneNumber;
        setSosPhone(data.sosPhoneNumber);
      }
    } catch {
      // Even if offline/slow network, ALWAYS dial the Help Center immediately!
    } finally {
      setSending(false);
      setConfirmOpen(false);
      if (onDispatched) {
        onDispatched(t('sosDispatchedToast', { phone: targetPhone }));
      }
      dialEmergencyPhone(targetPhone);
    }
  };

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-extrabold text-[11px] shadow-sm flex items-center gap-1.5 transition"
        >
          <PhoneCall className="w-3.5 h-3.5" />
          <span>SOS</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="w-full p-4 rounded-3xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 active:scale-[0.98] text-white shadow-md shadow-rose-600/20 border border-rose-500 transition flex items-center justify-between gap-3 text-left"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <PhoneCall className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <span className="block text-sm font-black tracking-wide">{t('sosBtnTitle')}</span>
              <span className="block text-[11px] text-rose-100 leading-snug">
                {t('sosBtnSub', { phone: sosPhone })}
              </span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-white text-rose-700 font-black text-xs shrink-0 shadow-xs">
            SOS
          </span>
        </button>
      )}

      {/* SOS Confirmation Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !sending && setConfirmOpen(false)}
        >
          <div
            className="bg-white rounded-3xl p-6 max-w-sm w-full border-2 border-rose-200 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="w-12 h-12 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirmOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-rose-100 text-rose-700">
                {t('sosModalBadge')}
              </span>
              <h3 className="text-base font-extrabold text-slate-900">{t('sosModalTitle')}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {t('sosModalDesc', { phone: sosPhone })}
              </p>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={sending}
                onClick={handleConfirmSos}
                className="w-full py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-extrabold text-xs shadow-md transition flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <PhoneCall className="w-4 h-4" />
                {sending ? t('sosDispatching') : t('sosBtnConfirm', { phone: sosPhone })}
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirmOpen(false)}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition"
              >
                {t('sosBtnCancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
