import { ModuleId, UniversityDatabase } from './types';

export interface SearchHit {
  id: string;
  module: ModuleId;
  category: string;
  title: string;
  subtitle: string;
  targetId: string;
}

export function runGlobalSearch(db: UniversityDatabase, query: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const hits: SearchHit[] = [];

  for (const y of db.years) {
    if (`${y.label} ${y.levelLabel}`.toLowerCase().includes(q)) {
      hits.push({
        id: `y_${y.id}`,
        module: 'years',
        category: 'Année universitaire',
        title: y.label,
        subtitle: y.levelLabel,
        targetId: y.id,
      });
    }
  }

  for (const s of db.subjects) {
    if (`${s.code} ${s.name} ${s.syllabusNotes ?? ''}`.toLowerCase().includes(q)) {
      hits.push({
        id: `sub_${s.id}`,
        module: 'subjects',
        category: 'Matière',
        title: `${s.code} · ${s.name}`,
        subtitle: `${s.credits} crédits · Coeff. ${s.coefficient}`,
        targetId: s.id,
      });
    }
  }

  for (const c of db.chapters) {
    if (`${c.title} ${c.description ?? ''}`.toLowerCase().includes(q)) {
      const sub = db.subjects.find((s) => s.id === c.subjectId);
      hits.push({
        id: `ch_${c.id}`,
        module: 'subjects',
        category: 'Chapitre',
        title: c.title,
        subtitle: sub ? `${sub.name} · Maîtrise : ${c.mastery.replace('_', ' ')}` : c.mastery,
        targetId: c.subjectId,
      });
    }
  }

  for (const p of db.professors) {
    if (`${p.name} ${p.department} ${p.email ?? ''} ${p.teachingStyleNotes ?? ''}`.toLowerCase().includes(q)) {
      hits.push({
        id: `prof_${p.id}`,
        module: 'professors',
        category: 'Professeur',
        title: `${p.title} ${p.name}`.trim(),
        subtitle: `${p.department}${p.office ? ` · Bureau ${p.office}` : ''}`,
        targetId: p.id,
      });
    }
  }

  for (const sess of db.sessions) {
    if (`${sess.personalNotes} ${sess.announcements} ${sess.personalSummary}`.toLowerCase().includes(q)) {
      const sub = db.subjects.find((s) => s.id === sess.subjectId);
      hits.push({
        id: `sess_${sess.id}`,
        module: 'sessions',
        category: 'Séance de cours',
        title: `${sub?.name ?? 'Cours'} — ${sess.date}`,
        subtitle: sess.personalSummary || sess.personalNotes.slice(0, 70),
        targetId: sess.id,
      });
    }
  }

  for (const act of db.activities) {
    if (`${act.title} ${act.description ?? ''}`.toLowerCase().includes(q)) {
      const sub = db.subjects.find((s) => s.id === act.subjectId);
      hits.push({
        id: `act_${act.id}`,
        module: 'activities',
        category: 'Activité / Évaluation',
        title: act.title,
        subtitle: `${sub?.name ?? ''} · Échéance ${act.dueDate}`,
        targetId: act.id,
      });
    }
  }

  for (const doc of db.documents) {
    if (`${doc.name} ${doc.tags.join(' ')} ${doc.textContent ?? ''}`.toLowerCase().includes(q)) {
      hits.push({
        id: `doc_${doc.id}`,
        module: 'documents',
        category: 'Document',
        title: doc.name,
        subtitle: `${doc.mimeType} · ${Math.max(1, Math.round(doc.size / 1024))} Ko`,
        targetId: doc.id,
      });
    }
  }

  for (const proj of db.projects) {
    if (`${proj.title} ${proj.description}`.toLowerCase().includes(q)) {
      hits.push({
        id: `proj_${proj.id}`,
        module: 'projects',
        category: 'Projet de groupe',
        title: proj.title,
        subtitle: `Échéance ${proj.dueDate} · ${proj.members.length} membres`,
        targetId: proj.id,
      });
    }
  }

  for (const pres of db.presentations) {
    if (`${pres.title} ${pres.outline}`.toLowerCase().includes(q)) {
      hits.push({
        id: `pres_${pres.id}`,
        module: 'presentations',
        category: 'Exposé',
        title: pres.title,
        subtitle: `Date ${pres.date} · ${pres.durationMinutes} min`,
        targetId: pres.id,
      });
    }
  }

  for (const qItem of db.questions) {
    if (`${qItem.question} ${qItem.answer}`.toLowerCase().includes(q)) {
      hits.push({
        id: `q_${qItem.id}`,
        module: 'flashcards',
        category: 'Flashcard / Question',
        title: qItem.question.slice(0, 75),
        subtitle: qItem.kind.toUpperCase(),
        targetId: qItem.id,
      });
    }
  }

  for (const j of db.journal) {
    if (`${j.title} ${j.content} ${j.tags.join(' ')}`.toLowerCase().includes(q)) {
      hits.push({
        id: `jour_${j.id}`,
        module: 'journal',
        category: 'Journal universitaire',
        title: j.title,
        subtitle: j.date,
        targetId: j.id,
      });
    }
  }

  return hits.slice(0, 40);
}
