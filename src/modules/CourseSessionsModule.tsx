import React, { useEffect, useRef, useState } from 'react';
import { Mic, Paperclip, Plus, Square, Trash2, X } from 'lucide-react';
import { CourseSession, MasteryLevel, SessionAttachmentRef } from '../core/types';
import { generateUid } from '../lk-core';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  lkInputClass,
  lkSelectClass,
  lkTextareaClass,
  MASTERY_LABELS,
  MASTERY_TEXT_COLORS,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function CourseSessionsModule() {
  const {
    db,
    activeYearId,
    setActiveModule,
    addCourseSession,
    addDocument,
    deleteWithTrash,
    openDocumentInViewer,
    capabilities,
    notifyFeedback,
  } = useUniversity();

  const yearSubjects = db.subjects.filter((s) => s.yearId === activeYearId);
  const [showComposer, setShowComposer] = useState(db.sessions.length === 0 && db.subjects.length > 0);
  const [filterSubjectId, setFilterSubjectId] = useState<string>('all');

  const [subjectId, setSubjectId] = useState('');
  const effectiveSubjectId = db.subjects.some((s) => s.id === subjectId)
    ? subjectId
    : yearSubjects[0]?.id || db.subjects[0]?.id || '';
  const [professorId, setProfessorId] = useState(db.professors[0]?.id || '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('10:30');
  const [room, setRoom] = useState('');
  const [sessionType, setSessionType] = useState<CourseSession['sessionType']>('CM');
  const [chapterIds, setChapterIds] = useState<string[]>([]);
  const [masteryAtSession, setMasteryAtSession] = useState<MasteryLevel>('moyen');
  const [personalNotes, setPersonalNotes] = useState('');
  const [announcements, setAnnouncements] = useState('');
  const [assignedWork, setAssignedWork] = useState('');
  const [personalSummary, setPersonalSummary] = useState('');
  const [attachments, setAttachments] = useState<SessionAttachmentRef[]>([]);

  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore teardown stop error
        }
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    };
  }, []);

  const subjectChapters = db.chapters.filter((c) => c.subjectId === effectiveSubjectId);

  const handleToggleChapter = (chId: string) => {
    setChapterIds((prev) =>
      prev.includes(chId) ? prev.filter((id) => id !== chId) : [...prev, chId]
    );
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : undefined;
        if (!dataUrl) {
          notifyFeedback('error', `Impossible de lire ${file.name}.`);
          return;
        }
        const doc = addDocument({
          folderId: null,
          subjectId: effectiveSubjectId || undefined,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          dataUrl,
          tags: ['seance-cours'],
        });
        const kind: SessionAttachmentRef['kind'] = file.type.startsWith('image/')
          ? 'photo'
          : file.type === 'application/pdf'
          ? 'pdf'
          : file.type.startsWith('audio/')
          ? 'audio'
          : 'file';
        // Store only the documentId reference here to avoid duplicating binary payloads in IndexedDB and JSON backups.
        setAttachments((prev) => [
          ...prev,
          {
            id: generateUid('att'),
            documentId: doc.id,
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            size: file.size,
            kind,
          },
        ]);
        notifyFeedback('success', `Pièce jointe « ${file.name} » ajoutée à la séance.`);
      };
      reader.onerror = () => {
        notifyFeedback('error', `Échec de lecture du fichier ${file.name}.`);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const startVoiceRecording = async () => {
    if (!capabilities?.microphoneSupported) {
      notifyFeedback('error', 'Microphone non disponible sur cet appareil ou navigateur.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onerror = () => {
        notifyFeedback('error', 'Erreur pendant l’enregistrement audio.');
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : undefined;
          if (!dataUrl) {
            notifyFeedback('error', 'Impossible de sauvegarder la note vocale.');
            return;
          }
          const fileName = `Note_vocale_${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.webm`;
          const doc = addDocument({
            folderId: null,
            subjectId: effectiveSubjectId || undefined,
            name: fileName,
            mimeType: blob.type || 'audio/webm',
            size: blob.size,
            dataUrl,
            tags: ['audio', 'seance'],
          });
          // Store only documentId reference (binary blob lives once in media_blobs via db.documents).
          setAttachments((prev) => [
            ...prev,
            {
              id: generateUid('aud'),
              documentId: doc.id,
              name: fileName,
              mimeType: blob.type || 'audio/webm',
              size: blob.size,
              kind: 'audio',
            },
          ]);
          notifyFeedback('success', `Note vocale « ${fileName} » prête à être enregistrée avec la séance.`);
        };
        reader.onerror = () => {
          notifyFeedback('error', 'Échec de conversion de la note vocale.');
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      notifyFeedback('error', 'Autorisation microphone refusée.');
    }
  };

  const stopVoiceRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  };

  const handleSaveSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveSubjectId) {
      notifyFeedback('error', 'Ajoutez d’abord une matière dans Semestres, UE & EC.');
      return;
    }
    if (!personalNotes.trim()) {
      notifyFeedback('error', 'Saisissez vos notes de séance.');
      return;
    }
    addCourseSession({
      subjectId: effectiveSubjectId,
      professorId: professorId || undefined,
      date,
      startTime,
      endTime,
      room: room.trim() || undefined,
      sessionType,
      chapterIds,
      personalNotes: personalNotes.trim(),
      announcements: announcements.trim(),
      assignedWork: assignedWork.trim(),
      personalSummary: personalSummary.trim(),
      masteryAtSession,
      attachments,
    });
    setPersonalNotes('');
    setAnnouncements('');
    setAssignedWork('');
    setPersonalSummary('');
    setChapterIds([]);
    setAttachments([]);
    setShowComposer(false);
    notifyFeedback('success', 'Séance de cours enregistrée et maîtrise mise à jour.');
  };

  const visibleSessions = db.sessions.filter(
    (s) => filterSubjectId === 'all' || s.subjectId === filterSubjectId
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Carnet de cours"
        title="Journal des séances"
        subtitle="Consignez chaque séance chronologiquement avec chapitres, notes, annonces, fichiers et notes vocales."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            {db.subjects.length > 0 && (
              <select
                aria-label="Filtrer les séances par matière"
                value={filterSubjectId}
                onChange={(e) => setFilterSubjectId(e.target.value)}
                className={lkSelectClass}
              >
                <option value="all">Toutes les matières</option>
                {db.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            )}
            <PrimaryButton onClick={() => setShowComposer((v) => !v)}>
              {showComposer ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showComposer ? 'Fermer' : 'Nouvelle séance'}</span>
            </PrimaryButton>
          </div>
        }
      />

      {showComposer && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold mb-4">Enregistrer une séance</h2>
          <form onSubmit={handleSaveSession} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="lg:col-span-2">
                <label htmlFor="sess-subject" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Matière
                </label>
                <select
                  id="sess-subject"
                  value={effectiveSubjectId}
                  onChange={(e) => {
                    const subId = e.target.value;
                    setSubjectId(subId);
                    setChapterIds([]);
                    const sub = db.subjects.find((s) => s.id === subId);
                    if (sub?.professorId) setProfessorId(sub.professorId);
                  }}
                  className={`w-full ${lkSelectClass}`}
                >
                  {db.subjects.length === 0 ? (
                    <option value="">Aucune matière enregistrée</option>
                  ) : (
                    db.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} · {s.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="sess-prof" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Professeur
                </label>
                <select
                  id="sess-prof"
                  value={professorId}
                  onChange={(e) => setProfessorId(e.target.value)}
                  className={`w-full ${lkSelectClass}`}
                >
                  <option value="">Non précisé</option>
                  {db.professors.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sess-type" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Type
                </label>
                <select
                  id="sess-type"
                  value={sessionType}
                  onChange={(e) => setSessionType(e.target.value as CourseSession['sessionType'])}
                  className={`w-full ${lkSelectClass}`}
                >
                  <option value="CM">CM</option>
                  <option value="TD">TD</option>
                  <option value="TP">TP</option>
                  <option value="Seminaire">Séminaire</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <input
                type="date"
                aria-label="Date de la séance"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={lkInputClass}
              />
              <input
                type="time"
                aria-label="Heure de début"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={lkInputClass}
              />
              <input
                type="time"
                aria-label="Heure de fin"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={lkInputClass}
              />
              <input
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="Salle / Amphi"
                className={lkInputClass}
              />
            </div>

            {subjectChapters.length > 0 && (
              <div className="lk-glass-subtle rounded-2xl p-3.5">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                  Chapitres étudiés (historique conservé)
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {subjectChapters.map((ch) => (
                    <label key={ch.id} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={chapterIds.includes(ch.id)}
                        onChange={() => handleToggleChapter(ch.id)}
                      />
                      <span>
                        {ch.order}. {ch.title}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <textarea
              rows={4}
              value={personalNotes}
              onChange={(e) => setPersonalNotes(e.target.value)}
              placeholder="Notes personnelles du cours..."
              className={`w-full ${lkTextareaClass}`}
            />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                value={announcements}
                onChange={(e) => setAnnouncements(e.target.value)}
                placeholder="Annonces du professeur"
                className={lkInputClass}
              />
              <input
                value={assignedWork}
                onChange={(e) => setAssignedWork(e.target.value)}
                placeholder="Travaux & évaluations annoncés"
                className={lkInputClass}
              />
              <select
                id="sess-mastery"
                aria-label="Niveau de maîtrise ressenti"
                value={masteryAtSession}
                onChange={(e) => setMasteryAtSession(e.target.value as MasteryLevel)}
                className={lkSelectClass}
              >
                {(Object.keys(MASTERY_LABELS) as MasteryLevel[]).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    Maîtrise : {MASTERY_LABELS[lvl]}
                  </option>
                ))}
              </select>
            </div>

            <input
              value={personalSummary}
              onChange={(e) => setPersonalSummary(e.target.value)}
              placeholder="Bilan personnel de fin de séance"
              className={`w-full ${lkInputClass}`}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 lk-hairline-t">
              <div className="flex flex-wrap items-center gap-2">
                <label className="lk-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-2xl cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Photo / PDF / Fichier</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,application/pdf,audio/*,.txt,.md"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>

                {!isRecording ? (
                  <SecondaryButton onClick={startVoiceRecording} className="text-xs py-2 px-3.5">
                    <Mic className="w-3.5 h-3.5" />
                    <span>Note vocale</span>
                  </SecondaryButton>
                ) : (
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-2xl bg-rose-600 text-white cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Arrêter l’audio</span>
                  </button>
                )}
              </div>

              <PrimaryButton type="submit">Enregistrer la séance</PrimaryButton>
            </div>

            {attachments.length > 0 && (
              <ul className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                {attachments.map((att) => (
                  <li key={att.id}>• {att.name}</li>
                ))}
              </ul>
            )}
          </form>
        </Panel>
      )}

      {visibleSessions.length === 0 ? (
        db.subjects.length === 0 ? (
          <EmptyState
            title="Aucune séance ni matière enregistrée"
            description="Créez d’abord une année et vos cours pour consigner vos séances."
            actionLabel="Ajouter un cours"
            onAction={() => setActiveModule('structure')}
          />
        ) : (
          <EmptyState
            title="Aucune séance de cours enregistrée"
            description="Cliquez sur « Nouvelle séance » pour consigner vos notes, annonces et pièces jointes."
            actionLabel={showComposer ? undefined : 'Nouvelle séance'}
            onAction={showComposer ? undefined : () => setShowComposer(true)}
          />
        )
      ) : (
        <div className="space-y-4">
          {visibleSessions.map((sess) => {
            const sub = db.subjects.find((s) => s.id === sess.subjectId);
            const prof = db.professors.find((p) => p.id === sess.professorId);
            const linkedChapters = db.chapters.filter((c) => sess.chapterIds.includes(c.id));
            return (
              <Panel key={sess.id} className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-3 md:pr-4 md:lk-hairline-b md:border-b-0 flex flex-row md:flex-col justify-between md:justify-start gap-1">
                  <div className="font-mono-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {sess.date}
                  </div>
                  <div className="font-mono-nums text-xs text-slate-500 dark:text-slate-400">
                    {sess.startTime} – {sess.endTime}
                  </div>
                  <div className={`text-xs font-medium mt-1 ${MASTERY_TEXT_COLORS[sess.masteryAtSession]}`}>
                    {MASTERY_LABELS[sess.masteryAtSession]}
                  </div>
                </div>

                <div className="md:col-span-9 space-y-2.5 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {sub?.code} · {sub?.name} · {sess.sessionType}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {[sess.room, prof?.name].filter(Boolean).join(' · ') || 'Séance enregistrée'}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Supprimer séance du ${sess.date}`}
                      onClick={() => deleteWithTrash('session', sess.id, `Séance ${sub?.code} ${sess.date}`)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {linkedChapters.length > 0 && (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Chapitres : {linkedChapters.map((c) => `${c.order}. ${c.title}`).join(' · ')}
                    </div>
                  )}

                  <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                    {sess.personalNotes}
                  </p>

                  {(sess.announcements || sess.assignedWork || sess.personalSummary) && (
                    <div className="pt-3 lk-hairline-t space-y-1 text-xs text-slate-600 dark:text-slate-400">
                      {sess.announcements && (
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">Annonces : </span>
                          {sess.announcements}
                        </div>
                      )}
                      {sess.assignedWork && (
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">Travaux : </span>
                          {sess.assignedWork}
                        </div>
                      )}
                      {sess.personalSummary && (
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">Bilan : </span>
                          {sess.personalSummary}
                        </div>
                      )}
                    </div>
                  )}

                  {sess.attachments.length > 0 && (
                    <div className="pt-2.5 lk-hairline-t flex flex-wrap gap-3">
                      {sess.attachments.map((att) => {
                        const linkedDoc = att.documentId
                          ? db.documents.find((d) => d.id === att.documentId)
                          : undefined;
                        const resolvedAudioUrl = linkedDoc?.dataUrl || att.dataUrl;
                        return (
                          <div key={att.id} className="text-xs">
                            {att.kind === 'audio' && resolvedAudioUrl ? (
                              <audio controls src={resolvedAudioUrl} className="h-8" />
                            ) : att.documentId && linkedDoc ? (
                              <button
                                type="button"
                                onClick={() => openDocumentInViewer(att.documentId!)}
                                className="font-medium hover:underline cursor-pointer"
                                style={{ color: 'var(--lk-accent-text)' }}
                              >
                                Ouvrir {att.name}
                              </button>
                            ) : (
                              <span className="text-slate-500">{att.name}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
