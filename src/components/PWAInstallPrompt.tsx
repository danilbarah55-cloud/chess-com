import React, { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      {isInstallable ? (
        <button
          type="button"
          onClick={install}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0B111E]/90 border border-cyan-400/50 hover:border-cyan-300 text-cyan-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-cyan-400" />
          <span>Установить приложение</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0B111E]/90 border border-cyan-400/45 hover:border-cyan-300 text-cyan-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
          <span>{isIOS ? 'Добавить на iPhone' : 'Версия для iPhone'}</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-[#131C2E] border border-slate-700 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-lg bg-[#0B111E] border border-cyan-400/40 flex items-center justify-center">
                  <Smartphone className="w-4 h-4 text-cyan-300" />
                </span>
                <div>
                  <h3 id="ios-install-title" className="font-display text-base font-bold text-white">
                    Установка на iPhone
                  </h3>
                  <p className="text-xs text-slate-400">Полноэкранный режим без браузерных рамок</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Закрыть"
                className="p-1.5 rounded-lg bg-[#0B111E] border border-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-slate-200">
              <div className="flex items-start gap-3 p-3 rounded-lg bg-[#0B111E] border border-slate-800">
                <Share className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-white">1. Откройте сайт в Safari на iPhone</div>
                  <p className="text-slate-400 mt-0.5 leading-relaxed">
                    Нажмите кнопку <span className="text-slate-200 font-medium">«Поделиться»</span> на нижней панели Safari.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-lg bg-[#0B111E] border border-slate-800">
                <PlusSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-white">2. Выберите «На экран „Домой“»</div>
                  <p className="text-slate-400 mt-0.5 leading-relaxed">
                    Прокрутите меню вниз, нажмите <span className="text-slate-200 font-medium">«На экран „Домой“»</span> и подтвердите «Добавить».
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors"
            >
              Понятно
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-500/95 px-3 py-2 text-xs font-semibold text-slate-950 shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Офлайн-режим · Движок работает локально</span>
    </div>
  );
};
