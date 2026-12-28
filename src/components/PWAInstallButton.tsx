import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 text-xs font-medium text-[#18211C] hover:bg-[#EFF2F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        Instalar app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-[#E1E6E2] bg-white px-3 py-2 text-xs font-medium text-[#18211C] hover:bg-[#EFF2F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Instalar no iPhone
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 border border-[#E1E6E2] shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <h3 id="ios-install-title" className="text-base font-semibold text-[#18211C]">
                  Instalar no iPhone ou iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar instruções"
                  className="p-1.5 rounded-lg text-[#4E5B54] hover:bg-[#EFF2F0] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-[#4E5B54] leading-relaxed">
                <li>
                  1. Toque no ícone <strong className="text-[#18211C] inline-flex items-center gap-1">Compartilhar <Share className="w-3.5 h-3.5" /></strong> na barra do Safari.
                </li>
                <li>
                  2. Role a lista e toque em <strong className="text-[#18211C]">Adicionar à Tela de Início</strong>.
                </li>
                <li>
                  3. Confirme em <strong className="text-[#18211C]">Adicionar</strong> para abrir como aplicativo.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#16523A] py-2.5 text-sm font-medium text-white hover:bg-[#103F2C] transition-colors cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
