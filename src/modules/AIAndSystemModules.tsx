import React, { useEffect, useState } from 'react';
import {
  Bot,
  Cloud,
  Download,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Upload,
} from 'lucide-react';
import { createBackupEnvelope, parseAndValidateBackup } from '../core/backup';
import { AppSettings, ModuleId, NotificationCategory } from '../core/types';
import {
  AI_MODE_LABELS,
  AIAssistantMode,
  checkServerGeminiStatus,
  runLKAIRequest,
} from '../services/ai/aiOrchestrator';
import { downloadTextFile } from '../services/native/capacitorBridge';
import { estimateStorageUsage } from '../services/storage/indexedDbAdapter';
import { useUniversity } from '../state/UniversityContext';
import {
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function AIView() {
  const { db, updateSettings, notifyFeedback } = useUniversity();

  const [mode, setMode] = useState<AIAssistantMode>('cours');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [prompt, setPrompt] = useState('');
  const [customBearer, setCustomBearer] = useState('');
  const [loading, setLoading] = useState(false);
  const [responseText, setResponseText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [serverGeminiAvailable, setServerGeminiAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    checkServerGeminiStatus().then((st) => setServerGeminiAvailable(st.available));
  }, []);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    setErrorText(null);
    setResponseText(null);

    const contextParts: string[] = [];
    if (selectedSubjectId) {
      const sub = db.subjects.find((s) => s.id === selectedSubjectId);
      const chs = db.chapters.filter((c) => c.subjectId === selectedSubjectId);
      if (sub) {
        contextParts.push(
          `Matière : ${sub.code} ${sub.name} (${sub.credits} crédits). Chapitres : ${chs
            .map((c) => `${c.title} [${c.mastery}]`)
            .join(', ')}`
        );
      }
    }
    if (selectedDocId) {
      const doc = db.documents.find((d) => d.id === selectedDocId);
      if (doc?.textContent) {
        contextParts.push(`Document "${doc.name}" :\n${doc.textContent.slice(0, 6000)}`);
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    const res = await runLKAIRequest({
      mode,
      prompt: prompt.trim(),
      contextSummary: contextParts.join('\n\n') || undefined,
      providers: db.settings.ai.providers,
      customApiKey: customBearer,
      onQuotaIncrement: (providerId) => {
        updateSettings((prev) => ({
          ...prev,
          ai: {
            ...prev.ai,
            providers: prev.ai.providers.map((p) => {
              if (p.id !== providerId) return p;
              const reset = p.lastQuotaResetDate !== today;
              return {
                ...p,
                lastQuotaResetDate: today,
                dailyQuotaUsed: (reset ? 0 : p.dailyQuotaUsed) + 1,
              };
            }),
          },
        }));
      },
    });

    setLoading(false);
    if (res.ok && res.text) {
      setResponseText(`${res.text}\n\n— Source : ${res.providerUsed} (${res.modelUsed})`);
    } else {
      setErrorText(res.error || 'Aucune réponse obtenue.');
    }
  };

  return (
    <div>
      <SectionHeader
        title="Assistant LK AI (Architecture multi-fournisseurs)"
        subtitle="Module optionnel avec gestion des priorités, quotas et bascule de secours. L’application complète reste 100 % fonctionnelle sans IA."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Panel>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
              {(Object.keys(AI_MODE_LABELS) as AIAssistantMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-3 py-2 text-left rounded-lg border text-xs cursor-pointer transition-colors ${
                    mode === m
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border-transparent font-semibold'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {AI_MODE_LABELS[m].label}
                </button>
              ))}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {AI_MODE_LABELS[mode].description}
            </p>

            <form onSubmit={handleSend} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  aria-label="Associer une matière en contexte"
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">Contexte matière (optionnel)</option>
                  {db.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Associer un document personnel"
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="">Document personnel (optionnel)</option>
                  {db.documents
                    .filter((d) => Boolean(d.textContent))
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                </select>
              </div>

              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Posez votre question, demandez un résumé, un plan de révision ou un QCM..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500">
                  Proxy serveur Gemini :{' '}
                  {serverGeminiAvailable === null
                    ? 'vérification...'
                    : serverGeminiAvailable
                    ? 'clé détectée côté serveur'
                    : 'non configuré côté serveur'}
                </span>
                <PrimaryButton type="submit" disabled={loading}>
                  <Send className="w-4 h-4" />
                  <span>{loading ? 'Traitement...' : 'Envoyer'}</span>
                </PrimaryButton>
              </div>
            </form>

            {errorText && (
              <div className="mt-4 p-4 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-sm text-amber-900 dark:text-amber-200 whitespace-pre-line">
                {errorText}
              </div>
            )}

            {responseText && (
              <div className="mt-4 p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm whitespace-pre-wrap">
                {responseText}
              </div>
            )}
          </Panel>
        </div>

        <Panel className="space-y-4">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4" />
            <h2 className="text-base font-semibold">Fournisseurs & Quotas</h2>
          </div>

          <div className="space-y-3">
            {db.settings.ai.providers.map((prov) => (
              <div
                key={prov.id}
                className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prov.enabled}
                      onChange={(e) =>
                        updateSettings((prev) => ({
                          ...prev,
                          ai: {
                            ...prev.ai,
                            providers: prev.ai.providers.map((p) =>
                              p.id === prov.id ? { ...p, enabled: e.target.checked } : p
                            ),
                          },
                        }))
                      }
                    />
                    <span>{prov.name}</span>
                  </label>
                  <span className="text-xs font-mono-nums text-slate-500">
                    {prov.dailyQuotaUsed}/{prov.dailyQuotaLimit}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <input
                    type="number"
                    min={1}
                    aria-label={`Priorité ${prov.name}`}
                    value={prov.priority}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        ai: {
                          ...prev.ai,
                          providers: prev.ai.providers.map((p) =>
                            p.id === prov.id ? { ...p, priority: Number(e.target.value) || 1 } : p
                          ),
                        },
                      }))
                    }
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    placeholder="Priorité"
                  />
                  <input
                    value={prov.modelName}
                    aria-label={`Modèle ${prov.name}`}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        ai: {
                          ...prev.ai,
                          providers: prev.ai.providers.map((p) =>
                            p.id === prov.id ? { ...p, modelName: e.target.value } : p
                          ),
                        },
                      }))
                    }
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    placeholder="Modèle"
                  />
                </div>

                {prov.id !== 'gemini_server' && (
                  <input
                    value={prov.endpointUrl || ''}
                    onChange={(e) =>
                      updateSettings((prev) => ({
                        ...prev,
                        ai: {
                          ...prev.ai,
                          providers: prev.ai.providers.map((p) =>
                            p.id === prov.id ? { ...p, endpointUrl: e.target.value } : p
                          ),
                        },
                      }))
                    }
                    placeholder="URL endpoint (ex. http://localhost:11434/v1/chat/completions)"
                    className="w-full px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                )}
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">
              Jeton de session fournisseur tiers (non stocké en clair)
            </label>
            <input
              type="password"
              value={customBearer}
              onChange={(e) => setCustomBearer(e.target.value)}
              placeholder="Optionnel pour endpoint compatible OpenAI"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <button
              type="button"
              onClick={() => notifyFeedback('info', 'Les quotas et priorités sont appliqués localement.')}
              className="mt-2 text-xs text-blue-700 dark:text-blue-400 underline cursor-pointer"
            >
              À propos des quotas et secours
            </button>
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function SettingsView() {
  const { db, updateSettings, storageBackend, capabilities, notifyFeedback } = useUniversity();
  const [storageInfo, setStorageInfo] = useState<{
    usedBytes: number | null;
    quotaBytes: number | null;
    backendLabel: string;
  } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  useEffect(() => {
    estimateStorageUsage().then(setStorageInfo);
  }, []);

  const rules = db.settings.academicRules;

  const handleCheckApkUpdate = async () => {
    const url = db.settings.updates.manifestUrl.trim();
    if (!url) {
      notifyFeedback(
        'info',
        'Aucune URL de manifeste APK configurée. Renseignez l’URL JSON de votre dépôt pour vérifier les mises à jour manuelles.'
      );
      return;
    }
    setCheckingUpdate(true);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        version?: string;
        apkUrl?: string;
        releaseNotes?: string;
      };
      updateSettings((prev) => ({
        ...prev,
        updates: {
          ...prev.updates,
          lastCheckedAt: new Date().toISOString(),
          availableVersion: data.version || prev.updates.currentVersion,
          apkDownloadUrl: data.apkUrl || '',
          releaseNotes: data.releaseNotes || '',
        },
      }));
      notifyFeedback('success', `Version vérifiée : ${data.version || 'à jour'}.`);
    } catch (err) {
      notifyFeedback(
        'error',
        `Impossible de vérifier le manifeste APK : ${err instanceof Error ? err.message : 'Erreur'}`
      );
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <div>
      <SectionHeader
        title="Paramètres complets & Mises à jour APK"
        subtitle="Personnalisez l’apparence, les règles universitaires configurables, le stockage et les mises à jour Android manuelles."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel className="space-y-4">
          <h2 className="text-base font-semibold">Apparence, profil & démarrage</h2>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Nom affiché</label>
            <input
              value={db.settings.studentName}
              placeholder="Votre nom ou intitulé de profil (optionnel)"
              onChange={(e) =>
                updateSettings((prev) => ({ ...prev, studentName: e.target.value }))
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Thème</label>
              <select
                value={db.settings.theme}
                onChange={(e) =>
                  updateSettings((prev) => ({
                    ...prev,
                    theme: e.target.value as AppSettings['theme'],
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="light">Clair</option>
                <option value="dark">Sombre</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Couleur d’accent</label>
              <select
                value={db.settings.accentColor}
                onChange={(e) =>
                  updateSettings((prev) => ({
                    ...prev,
                    accentColor: e.target.value as AppSettings['accentColor'],
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="cobalt">Bleu Cobalt</option>
                <option value="emerald">Émeraude</option>
                <option value="indigo">Indigo</option>
                <option value="amber">Ambre</option>
                <option value="crimson">Carmin</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">Page de démarrage</label>
            <select
              value={db.settings.startPage}
              onChange={(e) =>
                updateSettings((prev) => ({
                  ...prev,
                  startPage: e.target.value as ModuleId,
                }))
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="dashboard">Tableau de bord</option>
              <option value="schedule">Emploi du temps</option>
              <option value="sessions">Séances de cours</option>
              <option value="activities">Évaluations & Travaux</option>
              <option value="revisions">Planificateur révisions</option>
            </select>
          </div>
        </Panel>

        <Panel className="space-y-4">
          <h2 className="text-base font-semibold">Règles universitaires configurables</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Semestres / an</label>
              <input
                type="number"
                min={1}
                max={4}
                value={rules.semestersPerYear}
                onChange={(e) =>
                  updateSettings((p) => ({
                    ...p,
                    academicRules: { ...p.academicRules, semestersPerYear: Number(e.target.value) || 2 },
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Crédits / année</label>
              <input
                type="number"
                min={10}
                value={rules.creditsPerYear}
                onChange={(e) =>
                  updateSettings((p) => ({
                    ...p,
                    academicRules: { ...p.academicRules, creditsPerYear: Number(e.target.value) || 60 },
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Seuil de passage annuel (crédits)</label>
              <input
                type="number"
                min={1}
                value={rules.passingCreditsThreshold}
                onChange={(e) =>
                  updateSettings((p) => ({
                    ...p,
                    academicRules: {
                      ...p.academicRules,
                      passingCreditsThreshold: Number(e.target.value) || 45,
                    },
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Barème maximal des notes</label>
              <input
                type="number"
                min={5}
                value={rules.gradeScaleMax}
                onChange={(e) =>
                  updateSettings((p) => ({
                    ...p,
                    academicRules: { ...p.academicRules, gradeScaleMax: Number(e.target.value) || 20 },
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Compensation</label>
              <select
                value={rules.compensationMode}
                onChange={(e) =>
                  updateSettings((p) => ({
                    ...p,
                    academicRules: {
                      ...p.academicRules,
                      compensationMode: e.target.value as AppSettings['academicRules']['compensationMode'],
                    },
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="none">Aucune compensation</option>
                <option value="within_ue">Au sein de l’UE</option>
                <option value="within_semester">Au sein du semestre</option>
                <option value="annual">Annuelle</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Calcul après rattrapage</label>
              <select
                value={rules.retakeReplacesOriginal}
                onChange={(e) =>
                  updateSettings((p) => ({
                    ...p,
                    academicRules: {
                      ...p.academicRules,
                      retakeReplacesOriginal: e.target.value as 'best' | 'latest' | 'average',
                    },
                  }))
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="best">Meilleure note conservée</option>
                <option value="latest">Note de rattrapage remplace</option>
                <option value="average">Moyenne des deux sessions</option>
              </select>
            </div>
          </div>
        </Panel>

        <Panel className="space-y-3">
          <h2 className="text-base font-semibold">Notifications par catégorie & Stockage</h2>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(db.settings.notificationsByCategory) as NotificationCategory[]).map((cat) => (
              <label key={cat} className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={db.settings.notificationsByCategory[cat]}
                  onChange={(e) =>
                    updateSettings((p) => ({
                      ...p,
                      notificationsByCategory: {
                        ...p.notificationsByCategory,
                        [cat]: e.target.checked,
                      },
                    }))
                  }
                />
                <span className="capitalize">{cat}</span>
              </label>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <div>Moteur local : {storageBackend} ({storageInfo?.backendLabel || 'actif'})</div>
            <div>
              Plateforme détectée : {capabilities?.platform || 'web'} (
              {capabilities?.isNativeCapacitor ? 'Capacitor natif Android' : 'Navigateur Web / PWA'})
            </div>
            {storageInfo?.usedBytes !== null && storageInfo?.usedBytes !== undefined && (
              <div className="font-mono-nums">
                Stockage utilisé : {(storageInfo.usedBytes / (1024 * 1024)).toFixed(2)} Mo
              </div>
            )}
          </div>
        </Panel>

        <Panel className="space-y-3">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4" />
            <h2 className="text-base font-semibold">APK Android & Mises à jour manuelles</h2>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <div>
              Version installée : <span className="font-mono-nums font-semibold">{db.settings.updates.currentVersion}</span>
            </div>
            <div>ID Capacitor : <span className="font-mono">com.lk.universityos</span></div>
            <div>
              Politique : mises à jour manuelles uniquement — conservation intégrale des données IndexedDB/SQLite lors de la réinstallation.
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">
              URL du manifeste de versions APK (JSON)
            </label>
            <input
              value={db.settings.updates.manifestUrl}
              onChange={(e) =>
                updateSettings((p) => ({
                  ...p,
                  updates: { ...p.updates, manifestUrl: e.target.value },
                }))
              }
              placeholder="https://votre-domaine/releases/lk-university-os.json"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton onClick={handleCheckApkUpdate} disabled={checkingUpdate}>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{checkingUpdate ? 'Vérification...' : 'Vérifier manuellement'}</span>
            </SecondaryButton>

            {db.settings.updates.apkDownloadUrl && (
              <a
                href={db.settings.updates.apkDownloadUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white rounded-lg"
                style={{ backgroundColor: 'var(--lk-accent)' }}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Télécharger l’APK ({db.settings.updates.availableVersion})</span>
              </a>
            )}
          </div>

          {db.settings.updates.releaseNotes && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs">
              <strong>Nouveautés :</strong> {db.settings.updates.releaseNotes}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

export function SecurityView() {
  const { db, configurePin, updateSettings, lockNow, capabilities, notifyFeedback } = useUniversity();
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');

  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin1.length < 4) {
      notifyFeedback('error', 'Le code PIN doit contenir au moins 4 chiffres.');
      return;
    }
    if (pin1 !== pin2) {
      notifyFeedback('error', 'Les deux saisies de code PIN ne correspondent pas.');
      return;
    }
    await configurePin(pin1);
    setPin1('');
    setPin2('');
    notifyFeedback('success', 'Code PIN configuré (hachage SHA-256 salé).');
  };

  return (
    <div>
      <SectionHeader
        title="Centre de sécurité"
        subtitle="Protégez vos données académiques par code PIN local, verrouillage automatique et contrôle des capacités matérielles."
        action={
          db.settings.security.pinEnabled ? (
            <PrimaryButton onClick={lockNow}>
              <Lock className="w-4 h-4" />
              <span>Verrouiller maintenant</span>
            </PrimaryButton>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel className="space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <h2 className="text-base font-semibold">
              Verrouillage par code PIN ({db.settings.security.pinEnabled ? 'Activé' : 'Désactivé'})
            </h2>
          </div>

          <form onSubmit={handleSetPin} className="space-y-3">
            <input
              type="password"
              inputMode="numeric"
              value={pin1}
              onChange={(e) => setPin1(e.target.value)}
              placeholder="Nouveau code PIN (min. 4 chiffres)"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <input
              type="password"
              inputMode="numeric"
              value={pin2}
              onChange={(e) => setPin2(e.target.value)}
              placeholder="Confirmer le code PIN"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <div className="flex gap-2">
              <PrimaryButton type="submit">
                {db.settings.security.pinEnabled ? 'Mettre à jour le PIN' : 'Activer le PIN'}
              </PrimaryButton>
              {db.settings.security.pinEnabled && (
                <SecondaryButton
                  onClick={() => {
                    configurePin(null);
                    notifyFeedback('info', 'Verrouillage par code PIN désactivé.');
                  }}
                >
                  Désactiver
                </SecondaryButton>
              )}
            </div>
          </form>
        </Panel>

        <Panel className="space-y-4">
          <h2 className="text-base font-semibold">Verrouillage automatique & Biométrie</h2>
          <div>
            <label className="block text-xs text-slate-500 mb-1">
              Verrouiller après inactivité (minutes, 0 = désactivé)
            </label>
            <input
              type="number"
              min={0}
              max={120}
              value={db.settings.security.autoLockMinutes}
              onChange={(e) =>
                updateSettings((p) => ({
                  ...p,
                  security: { ...p.security, autoLockMinutes: Number(e.target.value) || 0 },
                }))
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>

          <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              Authentification biométrique appareil :{' '}
              <strong>
                {capabilities?.biometryHardwareCheck === 'webauthn_available'
                  ? 'Détectée (WebAuthn / Android Biometric)'
                  : capabilities?.biometryHardwareCheck === 'capacitor_plugin_required'
                  ? 'Plugin Capacitor BiometricAuth requis sur build APK'
                  : 'Non détectée sur ce navigateur'}
              </strong>
            </div>
            <div>Aucune clé secrète ou mot de passe n’est stocké en clair dans le code client.</div>
          </div>
        </Panel>
      </div>
    </div>
  );
}

export function BackupAndSyncView() {
  const {
    db,
    isOnline,
    updateSettings,
    replaceFullDatabase,
    resetToEmptyDatabase,
    triggerSyncNow,
    resolveAllSyncConflicts,
    notifyFeedback,
  } = useUniversity();

  const [bearerToken, setBearerToken] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleExport = () => {
    const envelope = createBackupEnvelope(db, new Date().toISOString());
    downloadTextFile(
      `lk-university-os-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(envelope, null, 2)
    );
    notifyFeedback('success', 'Sauvegarde JSON exportée avec somme de contrôle.');
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseAndValidateBackup(raw);
      if (!parsed.ok) {
        notifyFeedback('error', parsed.error);
        return;
      }
      replaceFullDatabase(parsed.database, `Sauvegarde restaurée (${file.name})`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSync = async () => {
    setSyncing(true);
    const res = await triggerSyncNow(bearerToken || undefined);
    setSyncing(false);
    notifyFeedback(
      res.status === 'synced' ? 'success' : res.status === 'error' ? 'error' : 'info',
      res.message
    );
  };

  const conflictsCount = db.syncQueue.filter((q) => q.status === 'conflict').length;

  return (
    <div>
      <SectionHeader
        title="Sauvegarde, Restauration & Synchronisation Cloudflare"
        subtitle="Exportez vos données localement à tout moment et configurez la synchronisation multi-appareils Android ↔ Windows via Cloudflare Workers, D1, R2 et KV."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <Panel className="space-y-4">
          <h2 className="text-base font-semibold">Sauvegarde & Restauration locale</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Exporte l’intégralité de vos années, notes, séances, documents, flashcards et paramètres dans un fichier JSON vérifié par somme de contrôle.
          </p>
          <div className="flex flex-wrap gap-3">
            <PrimaryButton onClick={handleExport}>
              <Download className="w-4 h-4" />
              <span>Exporter la sauvegarde (.json)</span>
            </PrimaryButton>
            <label className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              <Upload className="w-4 h-4" />
              <span>Restaurer une sauvegarde</span>
              <input type="file" accept="application/json,.json" onChange={handleImport} className="hidden" />
            </label>
          </div>
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            {!confirmReset ? (
              <SecondaryButton onClick={() => setConfirmReset(true)} className="text-xs">
                Réinitialiser à une base vierge
              </SecondaryButton>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-rose-700 dark:text-rose-400">
                  Confirmer la suppression de toutes les données locales ?
                </span>
                <SecondaryButton
                  onClick={() => {
                    resetToEmptyDatabase();
                    setConfirmReset(false);
                  }}
                  className="text-xs text-rose-700 dark:text-rose-400"
                >
                  Oui, vider la base
                </SecondaryButton>
                <SecondaryButton onClick={() => setConfirmReset(false)} className="text-xs">
                  Annuler
                </SecondaryButton>
              </div>
            )}
          </div>
        </Panel>

        <Panel className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4" />
              <h2 className="text-base font-semibold">Adaptateur Cloudflare (D1 / R2 / KV)</h2>
            </div>
            <span className="text-xs text-slate-500">
              {isOnline ? 'Réseau disponible' : 'Hors ligne'} · File : {db.syncQueue.length}
            </span>
          </div>

          <div className="text-xs text-slate-600 dark:text-slate-400">
            Statut :{' '}
            <strong>
              {db.settings.sync.workerUrl.trim()
                ? 'Endpoint Cloudflare configuré'
                : 'Mode local autonome (Cloudflare non configuré)'}
            </strong>
          </div>

          <div className="space-y-2.5">
            <input
              value={db.settings.sync.workerUrl}
              onChange={(e) =>
                updateSettings((p) => ({
                  ...p,
                  sync: { ...p.sync, workerUrl: e.target.value },
                }))
              }
              placeholder="URL du Worker (ex. https://lk-university-os-sync.votre-compte.workers.dev)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={db.settings.sync.namespace}
                onChange={(e) =>
                  updateSettings((p) => ({
                    ...p,
                    sync: { ...p.sync, namespace: e.target.value },
                  }))
                }
                placeholder="Espace (namespace)"
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <select
                value={db.settings.sync.conflictStrategy}
                onChange={(e) =>
                  updateSettings((p) => ({
                    ...p,
                    sync: {
                      ...p.sync,
                      conflictStrategy: e.target.value as 'ask' | 'prefer_local' | 'prefer_remote',
                    },
                  }))
                }
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="ask">Demander en cas de conflit</option>
                <option value="prefer_local">Priorité appareil local</option>
                <option value="prefer_remote">Priorité cloud distant</option>
              </select>
            </div>
            <input
              type="password"
              value={bearerToken}
              onChange={(e) => setBearerToken(e.target.value)}
              placeholder="Jeton Bearer SYNC_BEARER_TOKEN (session uniquement)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PrimaryButton onClick={handleSync} disabled={syncing}>
              <RefreshCw className="w-4 h-4" />
              <span>{syncing ? 'Synchronisation...' : 'Synchroniser maintenant'}</span>
            </PrimaryButton>
            {conflictsCount > 0 && (
              <>
                <SecondaryButton onClick={() => resolveAllSyncConflicts('keep_local')}>
                  Résoudre : garder local
                </SecondaryButton>
                <SecondaryButton onClick={() => resolveAllSyncConflicts('discard_queue')}>
                  Vider la file
                </SecondaryButton>
              </>
            )}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel>
          <h2 className="text-base font-semibold mb-3">
            File d’attente hors ligne ({db.syncQueue.length})
          </h2>
          {db.syncQueue.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune opération en attente d’envoi.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {db.syncQueue.map((item) => (
                <li key={item.id} className="py-2 flex items-center justify-between text-xs">
                  <span>
                    {item.operation} · {item.entityType} ({item.entityId})
                  </span>
                  <span className="font-mono-nums text-slate-500">{item.status}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <h2 className="text-base font-semibold mb-3">
            Historique de synchronisation ({db.syncHistory.length})
          </h2>
          {db.syncHistory.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune synchronisation exécutée.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {db.syncHistory.map((h) => (
                <li key={h.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <span>{h.message}</span>
                  <span className="font-mono-nums text-slate-500 shrink-0">
                    {h.status} · {h.timestamp.slice(11, 19)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
