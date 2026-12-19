'use client';

import React from 'react';
import { Globe } from 'lucide-react';
import { GUARD_LANGUAGES, useGuardLanguage } from '@/lib/guard-i18n';

export default function GuardLanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { lang, setLang } = useGuardLanguage();

  return (
    <div
      className={`inline-flex items-center bg-slate-100 border border-slate-200 rounded-xl p-0.5 ${
        compact ? 'gap-0.5' : 'gap-1'
      }`}
      role="group"
      aria-label="Select Language"
    >
      {!compact && <Globe className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5 shrink-0" />}
      {GUARD_LANGUAGES.map((item) => {
        const active = lang === item.code;
        return (
          <button
            key={item.code}
            type="button"
            onClick={() => setLang(item.code)}
            className={`rounded-lg font-bold transition ${
              compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1 text-[11px]'
            } ${
              active
                ? 'bg-sky-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            {item.shortLabel}
          </button>
        );
      })}
    </div>
  );
}
