import React, { useState } from 'react';
import { Download, Eye, FileText, Folder, FolderPlus, Share2, Star, Trash2, Upload } from 'lucide-react';
import { shareContentNatively } from '../services/native/capacitorBridge';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
  lkInputClass,
  lkSelectClass,
  lkTextareaClass,
  Panel,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
} from '../components/ui/SharedPrimitives';

export function DocumentsView() {
  const {
    db,
    createFolder,
    addDocument,
    openDocumentInViewer,
    toggleFavorite,
    deleteWithTrash,
    notifyFeedback,
  } = useUniversity();

  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [showNoteComposer, setShowNoteComposer] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteSubjectId, setNoteSubjectId] = useState(db.subjects[0]?.id || '');

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    createFolder(newFolderName.trim(), selectedFolderId);
    setNewFolderName('');
    notifyFeedback('success', 'Dossier créé.');
  };

  const handleCreateTextDoc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) return;
    const filename = noteTitle.trim().endsWith('.md')
      ? noteTitle.trim()
      : `${noteTitle.trim()}.md`;
    addDocument({
      folderId: selectedFolderId,
      subjectId: noteSubjectId || undefined,
      name: filename,
      mimeType: 'text/markdown',
      size: new Blob([noteContent]).size,
      textContent: noteContent,
      tags: ['note'],
    });
    setNoteTitle('');
    setNoteContent('');
    setShowNoteComposer(false);
    notifyFeedback('success', 'Document texte ajouté à la bibliothèque.');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const fileList = Array.from(files);
    let completed = 0;
    let failed = 0;

    fileList.forEach((file) => {
      const isText =
        file.type.startsWith('text/') ||
        file.name.endsWith('.md') ||
        file.name.endsWith('.csv') ||
        file.name.endsWith('.json');
      const reader = new FileReader();
      reader.onload = () => {
        if (isText) {
          addDocument({
            folderId: selectedFolderId,
            subjectId: noteSubjectId || undefined,
            name: file.name,
            mimeType: file.type || 'text/plain',
            size: file.size,
            textContent: typeof reader.result === 'string' ? reader.result : '',
            tags: ['importe'],
          });
        } else {
          const dataUrl = typeof reader.result === 'string' ? reader.result : undefined;
          if (!dataUrl) {
            failed += 1;
          } else {
            addDocument({
              folderId: selectedFolderId,
              subjectId: noteSubjectId || undefined,
              name: file.name,
              mimeType: file.type || 'application/octet-stream',
              size: file.size,
              dataUrl,
              tags: ['importe'],
            });
          }
        }
        completed += 1;
        if (completed === fileList.length) {
          const okCount = completed - failed;
          if (failed > 0) {
            notifyFeedback(
              'error',
              `${okCount} fichier(s) importé(s), ${failed} échec(s) de lecture.`
            );
          } else {
            notifyFeedback(
              'success',
              `${okCount} fichier(s) enregistré(s) dans IndexedDB (stockage binaire).`
            );
          }
        }
      };
      reader.onerror = () => {
        failed += 1;
        completed += 1;
        if (completed === fileList.length) {
          notifyFeedback('error', `Échec de lecture du fichier ${file.name}.`);
        }
      };
      if (isText) reader.readAsText(file);
      else reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const visibleDocs = db.documents.filter((d) =>
    selectedFolderId === null ? true : d.folderId === selectedFolderId
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Ressources"
        title="Bibliothèque documentaire"
        subtitle="Classez vos fiches, PDF, photos de tableau et notes audio par dossiers et matières."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton onClick={() => setShowNoteComposer((v) => !v)}>
              {showNoteComposer ? 'Fermer la fiche' : 'Nouvelle fiche'}
            </SecondaryButton>
            <label className="lk-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-2xl cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-4 h-4" />
              <span>Importer un fichier</span>
              <input
                type="file"
                multiple
                accept="application/pdf,image/*,audio/*,.txt,.md,.json,.csv"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        }
      />

      {showNoteComposer && (
        <Panel variant="elevated" className="lk-panel-enter">
          <h2 className="text-base font-semibold mb-4">Nouvelle fiche Markdown</h2>
          <form onSubmit={handleCreateTextDoc} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Nom du document"
                className={`sm:col-span-2 ${lkInputClass}`}
              />
              <select
                value={noteSubjectId}
                onChange={(e) => setNoteSubjectId(e.target.value)}
                className={lkSelectClass}
              >
                <option value="">Sans matière</option>
                {db.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={5}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Contenu texte / Markdown..."
              className={`w-full ${lkTextareaClass}`}
            />
            <div className="flex justify-end gap-2">
              <SecondaryButton onClick={() => setShowNoteComposer(false)}>Annuler</SecondaryButton>
              <PrimaryButton type="submit">Enregistrer la fiche</PrimaryButton>
            </div>
          </form>
        </Panel>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Finder-style translucent folder rail */}
        <aside className="lg:col-span-3 lk-glass rounded-3xl p-3.5 space-y-4">
          <div>
            <div className="px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              Dossiers
            </div>
            <ul className="space-y-1">
              <li>
                <button
                  type="button"
                  onClick={() => setSelectedFolderId(null)}
                  className={`w-full text-left px-3 py-2 rounded-2xl text-sm flex items-center justify-between gap-2 cursor-pointer transition-all ${
                    selectedFolderId === null ? 'lk-nav-active' : 'lk-glass-hover'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Folder className="w-4 h-4 shrink-0 opacity-75" />
                    <span className="truncate">Tous les fichiers</span>
                  </span>
                  <span className="text-xs font-mono-nums opacity-60">{db.documents.length}</span>
                </button>
              </li>
              {db.folders.map((fol) => {
                const count = db.documents.filter((d) => d.folderId === fol.id).length;
                return (
                  <li key={fol.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedFolderId(fol.id)}
                      className={`w-full text-left px-3 py-2 rounded-2xl text-sm flex items-center justify-between gap-2 cursor-pointer transition-all ${
                        selectedFolderId === fol.id ? 'lk-nav-active' : 'lk-glass-hover'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Folder className="w-4 h-4 shrink-0 opacity-75" />
                        <span className="truncate">{fol.name}</span>
                      </span>
                      <span className="text-xs font-mono-nums opacity-60">{count}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <form onSubmit={handleCreateFolder} className="space-y-2 pt-3 lk-hairline-t">
            <input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Nouveau dossier"
              className={`w-full ${lkInputClass} py-2 text-xs`}
            />
            <SecondaryButton type="submit" className="w-full text-xs py-2">
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Créer le dossier</span>
            </SecondaryButton>
          </form>
        </aside>

        {/* Document grid */}
        <div className="lg:col-span-9">
          {visibleDocs.length === 0 ? (
            <EmptyState
              title="Dossier vide"
              description="Importez un fichier PDF, une image, un enregistrement audio ou créez une fiche Markdown."
              actionLabel={showNoteComposer ? undefined : 'Créer une fiche'}
              onAction={showNoteComposer ? undefined : () => setShowNoteComposer(true)}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleDocs.map((doc) => {
                const sub = db.subjects.find((s) => s.id === doc.subjectId);
                const isFav = db.favorites.some(
                  (f) => f.entityType === 'document' && f.entityId === doc.id
                );
                return (
                  <Panel key={doc.id} className="flex flex-col justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div
                        className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: 'var(--lk-accent-soft)',
                          color: 'var(--lk-accent-text)',
                        }}
                      >
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-all">
                          {doc.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {doc.mimeType} · {Math.max(1, Math.round(doc.size / 1024))} Ko
                          {sub ? ` · ${sub.code}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Favori ${doc.name}`}
                        onClick={() => toggleFavorite('document', doc.id, doc.name)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-amber-500 lk-glass-hover cursor-pointer shrink-0"
                      >
                        <Star className={`w-4 h-4 ${isFav ? 'fill-amber-500 text-amber-500' : ''}`} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 lk-hairline-t">
                      <SecondaryButton
                        className="text-xs py-1.5 px-3"
                        onClick={() => openDocumentInViewer(doc.id)}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Ouvrir</span>
                      </SecondaryButton>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Partager ${doc.name}`}
                          onClick={async () => {
                            const res = await shareContentNatively({
                              title: doc.name,
                              text: doc.textContent || `Document universitaire : ${doc.name}`,
                            });
                            notifyFeedback(
                              'info',
                              res.method === 'native_share'
                                ? 'Partagé via le menu système.'
                                : res.method === 'clipboard'
                                ? 'Contenu copié dans le presse-papiers.'
                                : 'Partage indisponible.'
                            );
                          }}
                          className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white lk-glass-hover cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Supprimer ${doc.name}`}
                          onClick={() => deleteWithTrash('document', doc.id, doc.name)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 lk-glass-hover cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </Panel>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ViewerView() {
  const { db, viewerDocumentId, openDocumentInViewer, setActiveModule } = useUniversity();

  const doc =
    db.documents.find((d) => d.id === viewerDocumentId) || db.documents[0] || null;

  const handleDownload = () => {
    if (!doc) return;
    const href =
      doc.dataUrl ||
      `data:${doc.mimeType};charset=utf-8,${encodeURIComponent(doc.textContent || '')}`;
    const a = document.createElement('a');
    a.href = href;
    a.download = doc.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        kicker="Lecture"
        title="Visionneuse"
        subtitle="Consultez vos fiches texte/Markdown, images, PDF et enregistrements audio hors ligne."
        action={
          <div className="flex items-center gap-2">
            {doc && (
              <SecondaryButton onClick={handleDownload}>
                <Download className="w-4 h-4" />
                <span>Télécharger</span>
              </SecondaryButton>
            )}
            <SecondaryButton onClick={() => setActiveModule('documents')}>
              Bibliothèque
            </SecondaryButton>
          </div>
        }
      />

      {db.documents.length === 0 ? (
        <EmptyState
          title="Aucun document à afficher"
          description="Importez ou créez un document dans la bibliothèque pour le lire ici."
          actionLabel="Aller à la bibliothèque"
          onAction={() => setActiveModule('documents')}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <aside className="lg:col-span-3 lk-glass rounded-3xl p-3 space-y-1">
            <div className="px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              Fichiers ({db.documents.length})
            </div>
            {db.documents.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => openDocumentInViewer(d.id)}
                className={`w-full text-left px-3 py-2 rounded-2xl text-xs cursor-pointer truncate transition-all ${
                  doc?.id === d.id ? 'lk-nav-active font-semibold' : 'lk-glass-hover'
                }`}
              >
                {d.name}
              </button>
            ))}
          </aside>

          <Panel variant="elevated" className="lg:col-span-9">
            {doc && (
              <div>
                <div className="pb-4 mb-5 lk-hairline-b">
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 break-all">
                    {doc.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {doc.mimeType} · {Math.max(1, Math.round(doc.size / 1024))} Ko
                  </p>
                </div>

                {doc.textContent !== undefined ? (
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800 dark:text-slate-200 max-w-3xl overflow-x-auto">
                    {doc.textContent}
                  </pre>
                ) : doc.mimeType.startsWith('image/') && doc.dataUrl ? (
                  <img
                    src={doc.dataUrl}
                    alt={doc.name}
                    referrerPolicy="no-referrer"
                    className="max-h-[650px] w-auto mx-auto rounded-2xl"
                  />
                ) : doc.mimeType.startsWith('audio/') && doc.dataUrl ? (
                  <div className="p-6 lk-glass-subtle rounded-2xl">
                    <audio controls src={doc.dataUrl} className="w-full" />
                  </div>
                ) : doc.mimeType === 'application/pdf' && doc.dataUrl ? (
                  <div className="space-y-3">
                    <iframe
                      title={doc.name}
                      src={doc.dataUrl}
                      className="w-full h-[640px] rounded-2xl"
                    />
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Sur certains appareils Android WebView, l’aperçu PDF intégré peut être indisponible : utilisez le bouton « Télécharger » pour l’ouvrir avec votre lecteur système.
                    </p>
                  </div>
                ) : (
                  <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    {doc.textContent === undefined && !doc.dataUrl
                      ? 'Contenu binaire absent pour ce document.'
                      : `Aperçu direct non pris en charge pour ce format (${doc.mimeType}). Utilisez « Télécharger ».`}
                  </div>
                )}
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
