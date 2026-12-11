import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderOpen } from 'lucide-react';
import { buildExtensionFiles, ExtensionConfig } from '../extension/extensionFiles';

interface ExtensionFilesViewProps {
  config: ExtensionConfig;
  onDownloadZip: () => void;
  downloading: boolean;
  initialSection?: 'files' | 'install';
}

export const ExtensionFilesView: React.FC<ExtensionFilesViewProps> = ({
  config,
  onDownloadZip,
  downloading,
  initialSection = 'files',
}) => {
  const files = useMemo(() => buildExtensionFiles(config), [config]);
  const [selectedPath, setSelectedPath] = useState<string>(files[0].path);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedPath(activeFile.path);
      setTimeout(() => setCopiedPath(null), 1600);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  return (
    <section className="space-y-8">
      {/* Install Steps Banner */}
      <div
        id="install-guide"
        className={`rounded-xl border p-6 transition-colors ${
          initialSection === 'install'
            ? 'bg-[#131C2E] border-emerald-500/40'
            : 'bg-[#131C2E] border-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              Установка расширения в Chrome за 1 минуту
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Архив содержит Manifest V3, локальный анализатор, скрипт досок и сгенерированные PNG-иконки.
            </p>
          </div>
          <button
            type="button"
            onClick={onDownloadZip}
            disabled={downloading}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>{downloading ? 'Сборка архива…' : 'Скачать chesspilot-extension.zip'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              step: '01. Скачайте архив',
              desc: 'Нажмите кнопку скачивания и распакуйте ZIP-папку на компьютер.',
            },
            {
              step: '02. Откройте расширения',
              desc: 'Перейдите в Chrome по адресу chrome://extensions в новой вкладке.',
            },
            {
              step: '03. Включите режим разработчика',
              desc: 'Активируйте тумблер «Режим разработчика» в правом верхнем углу.',
            },
            {
              step: '04. Загрузите папку',
              desc: 'Нажмите «Загрузить распакованное расширение» и выберите папку.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-lg bg-[#0B111E] border border-slate-800 p-4"
            >
              <div className="font-display text-sm font-bold text-emerald-400 mb-1.5">
                {item.step}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Visual Feature Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#131C2E] min-h-[210px] flex items-end">
          <img
            src="/src/assets/images/visual_tactical_vision_1797012170195.jpg"
            alt="Тактические стрелки и анализ на доске"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#0B111E] via-[#0B111E]/75 to-transparent"
            aria-hidden="true"
          />
          <div className="relative z-10 p-5">
            <div className="text-xs font-medium text-emerald-400 mb-1">
              Lichess · Chess.com · Любой сайт
            </div>
            <h3 className="font-display text-lg font-bold text-white">
              Автоматическое чтение онлайн-доски
            </h3>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Расширение отслеживает каждый ход соперника через MutationObserver и мгновенно рисует стрелки поверх доски.
            </p>
          </div>
        </div>

        <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#131C2E] min-h-[210px] flex items-end">
          <img
            src="/src/assets/images/visual_elo_engine_1797012170061.jpg"
            alt="Настройка уровня Эло и разбор партий"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#0B111E] via-[#0B111E]/75 to-transparent"
            aria-hidden="true"
          />
          <div className="relative z-10 p-5">
            <div className="text-xs font-medium text-emerald-400 mb-1">
              800 · 1200 · 1600 · 2000 · 2400 Эло
            </div>
            <h3 className="font-display text-lg font-bold text-white">
              Калибровка силы и база ошибок
            </h3>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Выбирайте нужный рейтинг подсказок в окне расширения и сохраняйте сложные позиции в личный тренажёр.
            </p>
          </div>
        </div>
      </div>

      {/* File Explorer + Code Viewer */}
      <div className="rounded-xl bg-[#131C2E] border border-slate-800 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Sidebar Tree */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-800 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 mb-3 px-2">
            <FolderOpen className="w-4 h-4 text-emerald-400" />
            <span>chesspilot-extension/</span>
          </div>
          <div className="space-y-1">
            {files.map((file) => {
              const active = file.path === activeFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-xs font-mono transition-colors ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-300 hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                  <span className="truncate">{file.path}</span>
                </button>
              );
            })}
            <div className="px-3 py-2 text-xs font-mono text-slate-500">
              icons/icon16.png, 48.png, 128.png (автогенерация в ZIP)
            </div>
          </div>
        </aside>

        {/* Source Code Viewer */}
        <div className="lg:col-span-8 flex flex-col min-w-0 bg-[#0B111E]">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-[#131C2E] border-b border-slate-800">
            <div className="min-w-0">
              <div className="font-mono text-sm font-semibold text-white">
                {activeFile.path}
              </div>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                {activeFile.description}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B111E] border border-slate-700 hover:border-slate-500 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              {copiedPath === activeFile.path ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Скопировано</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Копировать код</span>
                </>
              )}
            </button>
          </div>

          <pre className="p-5 text-xs font-mono text-slate-200 overflow-x-auto max-h-[520px] leading-relaxed">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>
    </section>
  );
};
