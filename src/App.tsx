import { useEffect, useState } from 'react';
import { BarChart3, BookOpen, Download, FolderCode, Play } from 'lucide-react';
import { SimulatorWorkspace, SavedMistakeItem } from './components/SimulatorWorkspace';
import { ReviewAndTrainer } from './components/ReviewAndTrainer';
import { ExtensionFilesView } from './components/ExtensionFilesView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallPrompt';
import { ExtensionConfig } from './extension/extensionFiles';
import { downloadExtensionZip } from './extension/zipBuilder';

type ActiveTab = 'simulator' | 'review' | 'files' | 'install';

const STORAGE_CONFIG_KEY = 'chesspilot_config_v1';
const STORAGE_MISTAKES_KEY = 'chesspilot_mistakes_v1';

const DEFAULT_CONFIG: ExtensionConfig = {
  enabled: true,
  depth: 3,
  showArrows: true,
  maxCandidates: 2,
  autoExplain: true,
  soundEnabled: true,
  onlyMyTurn: true,
  targetElo: 2000,
  strongestOnly: true,
  autoMove: false,
  autoMoveDelayMs: 900,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('simulator');
  const [config, setConfig] = useState<ExtensionConfig>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
      return raw ? { ...DEFAULT_CONFIG, ...JSON.parse(raw) } : DEFAULT_CONFIG;
    } catch {
      return DEFAULT_CONFIG;
    }
  });

  const [savedMistakes, setSavedMistakes] = useState<SavedMistakeItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_MISTAKES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [reviewGameMoves, setReviewGameMoves] = useState<string[] | null>(null);
  const [downloading, setDownloading] = useState<boolean>(false);
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MISTAKES_KEY, JSON.stringify(savedMistakes));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedMistakes]);

  const handleSendGameToReview = (sanMoves: string[]) => {
    setReviewGameMoves(sanMoves);
    setActiveTab('review');
  };

  const handleSaveMistake = (item: SavedMistakeItem) => {
    setSavedMistakes((prev) => [item, ...prev].slice(0, 50));
  };

  const handleDeleteMistake = (id: string) => {
    setSavedMistakes((prev) => prev.filter((m) => m.id !== id));
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    setDownloadFeedback(null);
    try {
      await downloadExtensionZip(config);
      setDownloadFeedback('Архив chesspilot-extension.zip скачан');
      setTimeout(() => setDownloadFeedback(null), 3500);
    } catch {
      setDownloadFeedback('Не удалось собрать архив');
    } finally {
      setDownloading(false);
    }
  };

  const navItems: { id: ActiveTab; label: string; shortLabel: string; Icon: typeof Play }[] = [
    { id: 'simulator', label: 'Симулятор', shortLabel: 'Игра', Icon: Play },
    { id: 'review', label: 'Разбор и тренажёр', shortLabel: 'Разбор', Icon: BarChart3 },
    { id: 'files', label: 'Файлы расширения', shortLabel: 'Файлы', Icon: FolderCode },
    { id: 'install', label: 'Установка', shortLabel: 'Гид', Icon: BookOpen },
  ];

  return (
    <div className="min-h-screen bg-[#0B111E] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#0B111E]/95 backdrop-blur-md border-b border-slate-800/80 pt-[env(safe-area-inset-top)]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark only */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('simulator');
            }}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            ChessPilot
          </a>

          {/* Zone 2: Single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-white border-emerald-500'
                      : 'text-slate-400 hover:text-slate-100 border-transparent'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={downloading}
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloading ? 'Сборка…' : 'Скачать .ZIP'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-3 sm:px-6 py-5 sm:py-8 pb-24 md:pb-8 space-y-5 sm:space-y-6">
        {/* Visual Chess Studio Hero Banner */}
        <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#131C2E] min-h-[156px] sm:min-h-[172px] flex items-end">
          <img
            src="/src/assets/images/hero_chess_studio_1797012169258.jpg"
            alt="Шахматная доска ChessPilot в студийном освещении"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#0B111E] via-[#0B111E]/85 to-[#0B111E]/35"
            aria-hidden="true"
          />
          <div className="relative z-10 w-full p-5 sm:p-7 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="text-xs font-medium text-emerald-400 mb-1.5">
                Lichess, Chess.com и iPhone PWA · 800–2400 Эло
              </div>
              <h1 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                Онлайн-навигатор и тренировочный спарринг для Chrome и iPhone
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1.5">
                Мгновенные стрелки и поиск бриллиантовых ходов, калибровка силы игры под рейтинг Эло и тренажёр ошибок.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <PWAInstallButton />
              {downloadFeedback && (
                <div className="text-xs font-medium text-emerald-300 bg-[#0B111E]/90 border border-emerald-500/40 rounded-lg px-3.5 py-2">
                  {downloadFeedback}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Active Workspace View */}
        {activeTab === 'simulator' && (
          <SimulatorWorkspace
            config={config}
            onChangeConfig={setConfig}
            onSendGameToReview={handleSendGameToReview}
            onSaveMistake={handleSaveMistake}
          />
        )}

        {activeTab === 'review' && (
          <ReviewAndTrainer
            initialSanMoves={reviewGameMoves}
            savedMistakes={savedMistakes}
            onDeleteMistake={handleDeleteMistake}
            soundEnabled={config.soundEnabled}
          />
        )}

        {(activeTab === 'files' || activeTab === 'install') && (
          <ExtensionFilesView
            config={config}
            onDownloadZip={handleDownloadZip}
            downloading={downloading}
            initialSection={activeTab === 'install' ? 'install' : 'files'}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="hidden md:block border-t border-slate-800/70 py-5 px-4 sm:px-6 mt-8">
        <div className="max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>ChessPilot · Manifest V3 & iOS PWA</span>
          <span>Предназначено для анализа, обучения и разбора сыгранных партий</span>
        </div>
      </footer>

      {/* iPhone / Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Мобильная навигация"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B111E]/95 backdrop-blur-md border-t border-slate-800 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-4 gap-1"
      >
        {navItems.map(({ id, shortLabel, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-medium transition-colors touch-manipulation ${
                isActive
                  ? 'text-emerald-400 bg-emerald-500/10'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
}
