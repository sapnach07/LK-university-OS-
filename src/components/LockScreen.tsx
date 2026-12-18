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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-4">
      <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              LK University OS verrouillé
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {db.settings.studentName}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="unlock-pin-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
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
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-center tracking-widest font-mono text-lg"
            />
          </div>

          {error && (
            <p className="text-sm text-rose-600 dark:text-rose-400" role="alert">
              {error}
            </p>
          )}

          <PrimaryButton type="submit" className="w-full">
            Déverrouiller
          </PrimaryButton>
        </form>

        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 text-center">
          {capabilities?.biometryHardwareCheck === 'webauthn_available'
            ? 'Authentificateur matériel détecté · Verrouillage par PIN actif'
            : 'Protection locale active'}
        </p>
      </div>
    </div>
  );
}
