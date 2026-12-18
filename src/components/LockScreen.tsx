import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useUniversity } from '../state/UniversityContext';
import { PrimaryButton } from './ui/SharedPrimitives';

export function LockScreen() {
  const { unlockWithPin, db, capabilities } = useUniversity();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await unlockWithPin(pin);
    if (!ok) {
      setError('Code PIN incorrect. Veuillez réessayer.');
      setPin('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 lk-canvas">
      <div
        className="fixed inset-0 backdrop-blur-xl bg-slate-950/35 dark:bg-slate-950/60"
        aria-hidden="true"
      />
      <div className="relative w-full max-w-sm lk-glass-elevated rounded-3xl p-7 lk-panel-enter">
        <div className="flex flex-col items-center text-center mb-6">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3 text-white shadow-lg"
            style={{ background: 'linear-gradient(145deg, var(--lk-accent), var(--lk-accent-hover))' }}
          >
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
            LK University OS
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {db.settings.studentName || 'Espace personnel verrouillé'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="unlock-pin-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5 text-center"
            >
              Saisissez votre code PIN
            </label>
            <input
              id="unlock-pin-input"
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              onChange={(e) => {
                setError('');
                setPin(e.target.value);
              }}
              placeholder="••••"
              className="lk-input px-4 py-3 text-center tracking-[0.45em] font-mono text-xl"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400 text-center" role="alert">
              {error}
            </p>
          )}

          <PrimaryButton type="submit" className="w-full py-3">
            Déverrouiller
          </PrimaryButton>
        </form>

        <p className="mt-5 text-[11px] text-slate-500 dark:text-slate-400 text-center">
          {capabilities?.biometryHardwareCheck === 'webauthn_available'
            ? 'Authentification matérielle détectée · Code PIN requis'
            : 'Chiffrement local actif'}
        </p>
      </div>
    </div>
  );
}
