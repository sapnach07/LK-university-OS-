import React, { useState } from 'react';
import { Download, Eye, FolderPlus, Share2, Star, Trash2, Upload } from 'lucide-react';
import { shareContentNatively } from '../services/native/capacitorBridge';
import { useUniversity } from '../state/UniversityContext';
import {
  EmptyState,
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
    notifyFeedback('success', 'Document texte ajouté à la bibliothèque.');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach((file) => {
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
          addDocument({
            folderId: selectedFolderId,
            subjectId: noteSubjectId || undefined,
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            size: file.size,
            dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
            tags: ['importe'],
          });
        }
      };
      if (isText) reader.readAsText(file);
      else reader.readAsDataURL(file);
    });
    notifyFeedback('success', 'Fichier(s) importé(s) dans votre bibliothèque locale.');
    e.target.value = '';
  };

  const visibleDocs = db.documents.filter((d) =>
    selectedFolderId === null ? true : d.folderId === selectedFolderId
  );

  return (
    <div>
      <SectionHeader
        title="Bibliothèque documentaire"
        subtitle="Classez vos fiches, PDF, photos de tableau et notes audio par dossiers et matières."
        action={
          <label className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white rounded-lg cursor-pointer" style={{ backgroundColor: 'var(--lk-accent)' }}>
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
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <Panel className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-500 mb-2">Dossiers</h2>
            <ul className="space-y-1">
              <li>
                <button
                  type="button"
                  onClick={() => setSelectedFolderId(null)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm cursor-pointer ${
                    selectedFolderId === null
                      ? 'bg-slate-100 dark:bg-slate-800 font-semibold'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  Tous les documents ({db.documents.length})
                </button>
              </li>
              {db.folders.map((fol) => {
                const count = db.documents.filter((d) => d.folderId === fol.id).length;
                return (
                  <li key={fol.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedFolderId(fol.id)}
                      className={`w-full text-left px-3 py-2 rounded-lg text-sm cursor-pointer flex items-center justify-between ${
                        selectedFolderId === fol.id
                          ? 'bg-slate-100 dark:bg-slate-800 font-semibold'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <span className="truncate">{fol.name}</span>
                      <span className="text-xs font-mono-nums text-slate-400">{count}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <form onSubmit={handleCreateFolder} className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Nouveau dossier"
              className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <SecondaryButton type="submit" className="w-full text-xs">
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Créer le dossier</span>
            </SecondaryButton>
          </form>

          <form onSubmit={handleCreateTextDoc} className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-500">Nouvelle fiche Markdown</h3>
            <select
              value={noteSubjectId}
              onChange={(e) => setNoteSubjectId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="">Sans matière</option>
              {db.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
            <input
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Nom du document"
              className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <textarea
              rows={3}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Contenu texte / Markdown..."
              className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <PrimaryButton type="submit" className="w-full text-xs">
              Enregistrer la fiche
            </PrimaryButton>
          </form>
        </Panel>

        <div className="lg:col-span-3">
          {visibleDocs.length === 0 ? (
            <EmptyState
              title="Dossier vide"
              description="Importez un fichier PDF, une image, un enregistrement ou créez une fiche."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleDocs.map((doc) => {
                const sub = db.subjects.find((s) => s.id === doc.subjectId);
                const isFav = db.favorites.some(
                  (f) => f.entityType === 'document' && f.entityId === doc.id
                );
                return (
                  <Panel key={doc.id} className="flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-all">
                          {doc.name}
                        </h3>
                        <button
                          type="button"
                          aria-label={`Favori ${doc.name}`}
                          onClick={() => toggleFavorite('document', doc.id, doc.name)}
                          className="p-1 text-slate-400 hover:text-amber-500 cursor-pointer shrink-0"
                        >
                          <Star className={`w-4 h-4 ${isFav ? 'fill-amber-500 text-amber-500' : ''}`} />
                        </button>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {doc.mimeType} · {Math.max(1, Math.round(doc.size / 1024))} Ko
                        {sub ? ` · ${sub.code}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <SecondaryButton
                        className="text-xs py-1.5 px-2.5"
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
                          className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Supprimer ${doc.name}`}
                          onClick={() => deleteWithTrash('document', doc.id, doc.name)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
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
    <div>
      <SectionHeader
        title="Visionneuse de documents"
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
          description="Importez ou créez un document dans la bibliothèque."
          actionLabel="Aller à la bibliothèque"
          onAction={() => setActiveModule('documents')}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <Panel className="space-y-1">
            <h2 className="text-xs font-semibold text-slate-500 mb-2">
              Documents disponibles ({db.documents.length})
            </h2>
            {db.documents.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => openDocumentInViewer(d.id)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs cursor-pointer truncate ${
                  doc?.id === d.id
                    ? 'bg-slate-100 dark:bg-slate-800 font-semibold'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                {d.name}
              </button>
            ))}
          </Panel>

          <Panel className="lg:col-span-3">
            {doc && (
              <div>
                <div className="pb-3 mb-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold">{doc.name}</h2>
                    <p className="text-xs text-slate-500">
                      {doc.mimeType} · {Math.max(1, Math.round(doc.size / 1024))} Ko
                    </p>
                  </div>
                </div>

                {doc.textContent !== undefined ? (
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 p-4 rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                    {doc.textContent}
                  </pre>
                ) : doc.mimeType.startsWith('image/') && doc.dataUrl ? (
                  <img
                    src={doc.dataUrl}
                    alt={doc.name}
                    referrerPolicy="no-referrer"
                    className="max-h-[650px] w-auto mx-auto rounded-lg border border-slate-200 dark:border-slate-800"
                  />
                ) : doc.mimeType.startsWith('audio/') && doc.dataUrl ? (
                  <div className="p-6 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                    <audio controls src={doc.dataUrl} className="w-full" />
                  </div>
                ) : doc.mimeType === 'application/pdf' && doc.dataUrl ? (
                  <iframe
                    title={doc.name}
                    src={doc.dataUrl}
                    className="w-full h-[640px] rounded-lg border border-slate-200 dark:border-slate-800"
                  />
                ) : (
                  <div className="p-6 text-center text-sm text-slate-500">
                    Aperçu direct non pris en charge pour ce format ({doc.mimeType}). Utilisez « Télécharger ».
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
