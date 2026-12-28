import React, { useState } from 'react';
import { Lock, RotateCcw, ShoppingBasket } from 'lucide-react';

interface LockScreenProps {
  onUnlock: (passphrase: string) => Promise<void>;
  onResetVault: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ onUnlock, onResetVault }) => {
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase) return;
    setLoading(true);
    setError('');
    try {
      await onUnlock(passphrase);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Senha incorreta.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F7] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-[#E1E6E2] p-8">
        <div className="flex items-center gap-3 text-[#16523A]">
          <div className="h-10 w-10 rounded-xl bg-[#EAF2EE] flex items-center justify-center">
            <ShoppingBasket className="w-5 h-5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-[#18211C]">Despensa Clara</span>
        </div>

        <h1 className="mt-6 text-xl font-semibold text-[#18211C]">Cofre local protegido</h1>
        <p className="mt-1.5 text-sm text-[#4E5B54] leading-relaxed">
          Seus registros financeiros estão criptografados neste dispositivo com AES-GCM-256. Digite sua senha para desbloquear.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="unlock-pass" className="block text-xs font-medium text-[#4E5B54] mb-1.5">
              Senha do cofre
            </label>
            <input
              id="unlock-pass"
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              autoFocus
              placeholder="Digite sua senha"
              className="w-full rounded-lg border border-[#E1E6E2] bg-white px-3.5 py-2.5 text-sm text-[#18211C] focus:outline-none focus:ring-2 focus:ring-[#16523A]/25 focus:border-[#16523A]"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-[#B91C1C]" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !passphrase}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#16523A] px-4 py-3 text-sm font-medium text-white hover:bg-[#103F2C] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            {loading ? 'Desbloqueando...' : 'Desbloquear cofre'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#E1E6E2]">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="text-xs text-[#4E5B54] hover:text-[#18211C] underline underline-offset-4 cursor-pointer"
            >
              Esqueci a senha (apagar dados locais)
            </button>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[#B91C1C] leading-relaxed">
                Atenção: como a chave nunca sai do dispositivo, apagar o cofre remove permanentemente os dados salvos localmente.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onResetVault}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#B91C1C] px-3 py-2 text-xs font-medium text-white hover:bg-[#991B1B] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Confirmar limpeza
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-[#E1E6E2] px-3 py-2 text-xs font-medium text-[#4E5B54] hover:bg-[#EFF2F0] cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
