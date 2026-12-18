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
  GlassGroup,
  lkInputClass,
  lkSelectClass,
  lkTextareaClass,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  SegmentedControl,
} from '../components/ui/SharedPrimitives';

const ACCENT_OPTIONS: {
  id: AppSettings['accentColor'];
  label: string;
  swatch: string;
}[] = [
  { id: 'cobalt', label: 'Cobalt', swatch: '#0a66ff' },
  { id: 'emerald', label: 'Émeraude', swatch: '#059669' },
  { id: 'indigo', label: 'Indigo', swatch: '#5856d6' },
  { id: 'amber', label: 'Ambre', swatch: '#d97706' },
  { id: 'crimson', label: 'Carmin', swatch: '#e11d48' },
];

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
    <div className="space-y-6">
      <SectionHeader
        kicker="Optionnel"
        title="Assistant LK AI"
        subtitle="Architecture multi-fournisseurs avec gestion des priorités, quotas et bascule de secours. L’application reste 100 % autonome sans IA."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Panel variant="elevated" className="lg:col-span-8 space-y-5">
          <SegmentedControl
            ariaLabel="Mode de l’assistant LK AI"
            value={mode}
            onChange={setMode}
            options={(Object.keys(AI_MODE_LABELS) as AIAssistantMode[]).map((m) => ({
              value: m,
              label: AI_MODE_LABELS[m].label,
            }))}
          />

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {AI_MODE_LABELS[mode].description}
          </p>

          <form onSubmit={handleSend} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                aria-label="Associer une matière en contexte"
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className={`${lkSelectClass} text-xs`}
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
                className={`${lkSelectClass} text-xs`}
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
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Posez votre question, demandez un résumé, un plan de révision ou un QCM..."
              className={`w-full ${lkTextareaClass}`}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Proxy Gemini :{' '}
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
            <div className="lk-panel-enter p-4 rounded-2xl bg-amber-500/10 text-sm text-amber-800 dark:text-amber-200 whitespace-pre-line">
              {errorText}
            </div>
          )}

          {responseText && (
            <div className="lk-panel-enter p-5 rounded-2xl lk-glass-subtle text-sm whitespace-pre-wrap leading-relaxed">
              {responseText}
            </div>
          )}
        </Panel>

        <GlassGroup
          title="Fournisseurs & Quotas"
          description="Ordre de priorité et limites quotidiennes."
          className="lg:col-span-4"
        >
          {db.settings.ai.providers.map((prov) => (
            <div key={prov.id} className="px-4 py-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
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
                <span className="text-xs font-mono-nums text-slate-500 dark:text-slate-400">
                  {prov.dailyQuotaUsed}/{prov.dailyQuotaLimit}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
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
                  className={`${lkInputClass} px-2.5 py-1.5 text-xs`}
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
                  className={`${lkInputClass} px-2.5 py-1.5 text-xs`}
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
                  className={`w-full ${lkInputClass} px-2.5 py-1.5 text-xs`}
                />
              )}
            </div>
          ))}

          <div className="px-4 py-3.5 space-y-2">
            <label className="block text-xs text-slate-500 dark:text-slate-400">
              Jeton de session tiers (non stocké en clair)
            </label>
            <input
              type="password"
              value={customBearer}
              onChange={(e) => setCustomBearer(e.target.value)}
              placeholder="Optionnel (compatible OpenAI)"
              className={`w-full ${lkInputClass} py-1.5 text-xs`}
            />
            <button
              type="button"
              onClick={() => notifyFeedback('info', 'Les quotas et priorités sont appliqués localement.')}
              className="flex items-center gap-1.5 text-xs font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--lk-accent-text)' }}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>À propos des quotas et secours</span>
            </button>
          </div>
        </GlassGroup>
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
    <div className="max-w-4xl mx-auto space-y-7">
      <SectionHeader
        kicker="Préférences"
        title="Paramètres & APK"
        subtitle="Apparence LK Liquid Glass, règles universitaires configurables et mises à jour Android."
      />

      {/* System Settings-style grouped appearance */}
      <GlassGroup
        title="Apparence & Identité"
        description="Les teintes ambiantes du verre dépoli s’adaptent instantanément à votre thème et couleur d’accent."
      >
        <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">Nom affiché</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Optionnel, visible dans votre espace</div>
          </div>
          <input
            value={db.settings.studentName}
            placeholder="Votre nom ou profil"
            onChange={(e) =>
              updateSettings((prev) => ({ ...prev, studentName: e.target.value }))
            }
            className={`sm:w-64 ${lkInputClass}`}
          />
        </div>

        <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">Mode visuel</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Quartz clair ou Verre obsidienne sombre</div>
          </div>
          <SegmentedControl
            ariaLabel="Choisir le thème visuel"
            value={db.settings.theme}
            onChange={(val) => updateSettings((prev) => ({ ...prev, theme: val }))}
            options={[
              { value: 'light', label: 'Clair' },
              { value: 'dark', label: 'Sombre' },
            ]}
          />
        </div>

        <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">Couleur d’accent</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Teinte active et reflets atmosphériques</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENT_OPTIONS.map((acc) => {
              const selected = db.settings.accentColor === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  title={acc.label}
                  aria-label={`Accent ${acc.label}`}
                  aria-pressed={selected}
                  onClick={() =>
                    updateSettings((prev) => ({ ...prev, accentColor: acc.id }))
                  }
                  className={`w-8 h-8 rounded-full transition-transform cursor-pointer flex items-center justify-center ${
                    selected ? 'scale-110 ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900' : 'hover:scale-105 opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: acc.swatch }}
                />
              );
            })}
          </div>
        </div>

        <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">Page de démarrage</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Module affiché à l’ouverture</div>
          </div>
          <select
            value={db.settings.startPage}
            onChange={(e) =>
              updateSettings((prev) => ({
                ...prev,
                startPage: e.target.value as ModuleId,
              }))
            }
            className={`sm:w-64 shrink-0 ${lkSelectClass}`}
          >
            <option value="dashboard">Tableau de bord</option>
            <option value="schedule">Emploi du temps</option>
            <option value="sessions">Séances de cours</option>
            <option value="activities">Évaluations & Travaux</option>
            <option value="revisions">Planificateur révisions</option>
          </select>
        </div>
      </GlassGroup>

      {/* Academic Rules */}
      <GlassGroup
        title="Règles universitaires configurables"
        description="Adaptez les calculs de moyennes, crédits, compensations et rattrapages à votre établissement."
      >
        <div className="px-5 sm:px-6 py-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">Semestres / an</label>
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
              className={`w-full ${lkInputClass} font-mono-nums`}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">Crédits / année</label>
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
              className={`w-full ${lkInputClass} font-mono-nums`}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">Seuil annuel</label>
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
              className={`w-full ${lkInputClass} font-mono-nums`}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">Barème max.</label>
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
              className={`w-full ${lkInputClass} font-mono-nums`}
            />
          </div>
        </div>

        <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 min-w-0 text-sm font-medium text-slate-900 dark:text-slate-100">
            Mode de compensation
          </div>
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
            className={`sm:w-64 shrink-0 ${lkSelectClass}`}
          >
            <option value="none">Aucune compensation</option>
            <option value="within_ue">Au sein de l’UE</option>
            <option value="within_semester">Au sein du semestre</option>
            <option value="annual">Annuelle</option>
          </select>
        </div>

        <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 min-w-0 text-sm font-medium text-slate-900 dark:text-slate-100">
            Calcul après rattrapage
          </div>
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
            className={`sm:w-64 shrink-0 ${lkSelectClass}`}
          >
            <option value="best">Meilleure note conservée</option>
            <option value="latest">Note de rattrapage remplace</option>
            <option value="average">Moyenne des deux sessions</option>
          </select>
        </div>
      </GlassGroup>

      {/* Notifications & Storage */}
      <GlassGroup title="Notifications & Stockage local">
        <div className="px-5 sm:px-6 py-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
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
        <div className="px-5 sm:px-6 py-4 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
          <span>Moteur : {storageBackend} ({storageInfo?.backendLabel || 'actif'})</span>
          <span>
            Plateforme : {capabilities?.platform || 'web'} (
            {capabilities?.isNativeCapacitor ? 'Capacitor Android' : 'Web / PWA'})
          </span>
          {storageInfo?.usedBytes !== null && storageInfo?.usedBytes !== undefined && (
            <span className="font-mono-nums">
              Utilisé : {(storageInfo.usedBytes / (1024 * 1024)).toFixed(2)} Mo
            </span>
          )}
        </div>
      </GlassGroup>

      {/* Android APK Updates */}
      <GlassGroup title="APK Android & Mises à jour manuelles">
        <div className="px-5 sm:px-6 py-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>
              Version <strong className="font-mono-nums">{db.settings.updates.currentVersion}</strong> · ID{' '}
              <span className="font-mono">com.lk.universityos</span> · Conservation intégrale des données
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={db.settings.updates.manifestUrl}
              onChange={(e) =>
                updateSettings((p) => ({
                  ...p,
                  updates: { ...p.updates, manifestUrl: e.target.value },
                }))
              }
              placeholder="https://votre-domaine/releases/lk-university-os.json"
              className={`flex-1 ${lkInputClass} text-xs`}
            />
            <SecondaryButton onClick={handleCheckApkUpdate} disabled={checkingUpdate}>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{checkingUpdate ? 'Vérification...' : 'Vérifier'}</span>
            </SecondaryButton>
            {db.settings.updates.apkDownloadUrl && (
              <a
                href={db.settings.updates.apkDownloadUrl}
                target="_blank"
                rel="noreferrer"
                className="lk-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-2xl whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Télécharger ({db.settings.updates.availableVersion})</span>
              </a>
            )}
          </div>
          {db.settings.updates.releaseNotes && (
            <p className="text-xs text-slate-600 dark:text-slate-400 pt-2 lk-hairline-t">
              <strong>Nouveautés :</strong> {db.settings.updates.releaseNotes}
            </p>
          )}
        </div>
      </GlassGroup>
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
    <div className="max-w-3xl mx-auto space-y-6">
      <SectionHeader
        kicker="Protection"
        title="Centre de sécurité"
        subtitle="Verrouillage local par code PIN haché, délai d’inactivité et détection biométrique matérielle."
        action={
          db.settings.security.pinEnabled ? (
            <PrimaryButton onClick={lockNow}>
              <Lock className="w-4 h-4" />
              <span>Verrouiller maintenant</span>
            </PrimaryButton>
          ) : undefined
        }
      />

      <GlassGroup
        title={`Code PIN local (${db.settings.security.pinEnabled ? 'Activé' : 'Désactivé'})`}
      >
        <form onSubmit={handleSetPin} className="px-5 sm:px-6 py-5 space-y-3.5">
          <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Hachage SHA-256 salé stocké localement sur l’appareil.</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="password"
              inputMode="numeric"
              value={pin1}
              onChange={(e) => setPin1(e.target.value)}
              placeholder="Nouveau code PIN (min. 4 chiffres)"
              className={lkInputClass}
            />
            <input
              type="password"
              inputMode="numeric"
              value={pin2}
              onChange={(e) => setPin2(e.target.value)}
              placeholder="Confirmer le code PIN"
              className={lkInputClass}
            />
          </div>
          <div className="flex flex-wrap gap-2">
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
      </GlassGroup>

      <GlassGroup title="Verrouillage automatique & Biométrie">
        <div className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Inactivité avant verrouillage
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Minutes (0 = désactivé)</div>
          </div>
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
            className={`sm:w-28 ${lkInputClass} font-mono-nums`}
          />
        </div>
        <div className="px-5 sm:px-6 py-4 text-xs text-slate-600 dark:text-slate-400 space-y-1">
          <div>
            Biométrie appareil :{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {capabilities?.biometryHardwareCheck === 'webauthn_available'
                ? 'Détectée (WebAuthn / Android Biometric)'
                : capabilities?.biometryHardwareCheck === 'capacitor_plugin_required'
                ? 'Plugin Capacitor BiometricAuth requis sur build APK'
                : 'Non détectée sur ce navigateur'}
            </strong>
          </div>
          <div>Aucune clé secrète ou mot de passe n’est stocké en clair dans le code client.</div>
        </div>
      </GlassGroup>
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
    <div className="max-w-4xl mx-auto space-y-6">
      <SectionHeader
        kicker="Données & Cloud"
        title="Sauvegarde & Sync"
        subtitle="Export JSON vérifié localement et synchronisation optionnelle multi-appareils via Cloudflare Workers, D1, R2 et KV."
      />

      <GlassGroup
        title="Sauvegarde locale"
        description="Toutes vos années, notes, séances, documents, flashcards et paramètres dans un fichier JSON vérifié."
      >
        <div className="px-5 sm:px-6 py-5 flex flex-wrap items-center gap-3">
          <PrimaryButton onClick={handleExport}>
            <Download className="w-4 h-4" />
            <span>Exporter (.json)</span>
          </PrimaryButton>
          <label className="lk-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-2xl cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>Restaurer une sauvegarde</span>
            <input type="file" accept="application/json,.json" onChange={handleImport} className="hidden" />
          </label>
        </div>

        <div className="px-5 sm:px-6 py-4">
          {!confirmReset ? (
            <SecondaryButton onClick={() => setConfirmReset(true)} className="text-xs">
              Réinitialiser à une base vierge
            </SecondaryButton>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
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
      </GlassGroup>

      <GlassGroup
        title="Synchronisation Cloudflare (D1 / R2 / KV)"
        description={`${isOnline ? 'Réseau disponible' : 'Hors ligne'} · ${
          db.settings.sync.workerUrl.trim()
            ? 'Endpoint configuré'
            : 'Mode local autonome'
        }`}
      >
        <div className="px-5 sm:px-6 py-5 space-y-3">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Cloud className="w-4 h-4" />
            <span>File hors ligne : {db.syncQueue.length} opération(s)</span>
          </div>
          <input
            value={db.settings.sync.workerUrl}
            onChange={(e) =>
              updateSettings((p) => ({
                ...p,
                sync: { ...p.sync, workerUrl: e.target.value },
              }))
            }
            placeholder="URL du Worker (ex. https://lk-university-os-sync.votre-compte.workers.dev)"
            className={`w-full ${lkInputClass} text-xs`}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={db.settings.sync.namespace}
              onChange={(e) =>
                updateSettings((p) => ({
                  ...p,
                  sync: { ...p.sync, namespace: e.target.value },
                }))
              }
              placeholder="Espace (namespace)"
              className={`${lkInputClass} text-xs`}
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
              className={`${lkSelectClass} text-xs`}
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
            className={`w-full ${lkInputClass} text-xs`}
          />
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <PrimaryButton onClick={handleSync} disabled={syncing}>
              <RefreshCw className="w-4 h-4" />
              <span>{syncing ? 'Synchronisation...' : 'Synchroniser maintenant'}</span>
            </PrimaryButton>
            {conflictsCount > 0 && (
              <>
                <SecondaryButton onClick={() => resolveAllSyncConflicts('keep_local')}>
                  Garder local
                </SecondaryButton>
                <SecondaryButton onClick={() => resolveAllSyncConflicts('discard_queue')}>
                  Vider la file
                </SecondaryButton>
              </>
            )}
          </div>
        </div>
      </GlassGroup>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <GlassGroup title={`File hors ligne (${db.syncQueue.length})`}>
          {db.syncQueue.length === 0 ? (
            <div className="px-5 py-4 text-sm text-slate-500 dark:text-slate-400">
              Aucune opération en attente d’envoi.
            </div>
          ) : (
            db.syncQueue.map((item) => (
              <div key={item.id} className="px-5 py-2.5 flex items-center justify-between text-xs">
                <span>
                  {item.operation} · {item.entityType} ({item.entityId})
                </span>
                <span className="font-mono-nums text-slate-500">{item.status}</span>
              </div>
            ))
          )}
        </GlassGroup>

        <GlassGroup title={`Historique sync (${db.syncHistory.length})`}>
          {db.syncHistory.length === 0 ? (
            <div className="px-5 py-4 text-sm text-slate-500 dark:text-slate-400">
              Aucune synchronisation exécutée.
            </div>
          ) : (
            db.syncHistory.map((h) => (
              <div key={h.id} className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="truncate">{h.message}</span>
                <span className="font-mono-nums text-slate-500 shrink-0">
                  {h.status} · {h.timestamp.slice(11, 19)}
                </span>
              </div>
            ))
          )}
        </GlassGroup>
      </div>
    </div>
  );
}
