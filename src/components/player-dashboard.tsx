'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { SiteShell } from './site-shell';
import { PlayerCard } from './player-card';
import { portraitAccept, preparePortrait } from './prepare-portrait';
import { AttributeBars } from './attribute-bars';
import { BadgeCollection } from './badge-collection';
import { CategoryProgressChart } from './category-progress-chart';
import { DrillProgressChart } from './drill-progress-chart';
import { demoDrillProgress } from './drill-progress-data';
import { Icon } from './icon';
import { getCatalog } from '@/domain/catalog';
import { calculateProgress } from '@/domain/progression';
import { demoSkillHistory } from '@/domain/skill-history';
import type { DemoProfile } from '@/domain/types';
import profileStyles from './live-portal.module.css';
import styles from './portal.module.css';

const baseTabNames = ['Skills', 'Badges', 'Progress'] as const;
type Tab = typeof baseTabNames[number] | 'Notes';
const dateLabel = (date: string) => new Intl.DateTimeFormat('en-US', { month:'short', day:'numeric', year:'numeric', timeZone:'America/New_York' }).format(new Date(`${date}T12:00:00Z`));

async function previewPortrait(file: File): Promise<string> {
  const portrait = await preparePortrait(file);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The photo could not be previewed. Try again.'));
    reader.readAsDataURL(portrait);
  });
}

export function PlayerDashboard({ player, trainer = false, allowProfilePreview = false }: {
  player: DemoProfile;
  trainer?: boolean;
  allowProfilePreview?: boolean;
}) {
  const catalog = getCatalog(player.catalogVersion);
  const progress = calculateProgress(catalog, player.highestSteps);
  const [tab, setTab] = useState<Tab>('Skills');
  const [previewDetails, setPreviewDetails] = useState<{ name: string; age: number | null; photoSrc?: string }>({ name: player.displayName, age: null });
  const [previewUpdated, setPreviewUpdated] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const canEditProfile = trainer && allowProfilePreview;
  const tabNames: readonly Tab[] = trainer ? [...baseTabNames, 'Notes'] : baseTabNames;
  const betweenHistory = player.history.filter(row=>row.challengeId==='bh-control-between');
  const improvement = betweenHistory.length > 1 ? Math.max(...betweenHistory.map(row=>row.score)) - betweenHistory[0].score : 0;

  async function savePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get('displayName') ?? '').trim();
    const age = data.get('age');
    const photoInput = form.querySelector<HTMLInputElement>('input[name="photo"]');
    const file = photoInput?.files?.[0];
    setPreviewBusy(true);
    setPreviewError('');
    try {
      const photoSrc = file ? await previewPortrait(file) : previewDetails.photoSrc;
      setPreviewDetails({ name, age: age ? Number(age) : null, photoSrc });
      if (photoInput) photoInput.value = '';
      setPreviewUpdated(true);
    } catch (failure) {
      setPreviewError(failure instanceof Error ? failure.message : 'The photo could not be previewed. Try again.');
    } finally {
      setPreviewBusy(false);
    }
  }

  return <SiteShell portal><main id="main" className={styles.container}>
    <Link className={profileStyles.profileBack} href={trainer ? '/trainer/' : '/family/'}>← Back to roster</Link>
    <div className={styles.pageHeading}><div><span className={styles.eyebrow}>{trainer ? 'TRAINER VIEW / FICTIONAL PROFILE' : 'PARENT VIEW / FICTIONAL PROFILE'}</span><h1 style={canEditProfile ? { overflowWrap: 'anywhere' } : undefined}>{previewDetails.name.toUpperCase()}</h1>{trainer && <p>A clear focus for the next session.</p>}</div></div>
    <div className={styles.dashboard}>
      <aside className={styles.playerAside}>
        <PlayerCard name={previewDetails.name} age={previewDetails.age} photoSrc={previewDetails.photoSrc}/>
        {canEditProfile ? <details className={styles.profileEditor} aria-labelledby="edit-preview-profile">
          <summary id="edit-preview-profile">Edit profile</summary>
          <div className={styles.profileFields}>
            <p className={profileStyles.muted}>Use fictional details and a sample photo. Changes stay on this page.</p>
            <form className={profileStyles.form} onChange={() => { setPreviewUpdated(false); setPreviewError(''); }} onSubmit={savePreview}>
              <label>Player name<input name="displayName" maxLength={80} required pattern={'.*\\S.*'} defaultValue={previewDetails.name} disabled={previewBusy} /></label>
              <label>Age<input name="age" type="number" min={1} max={120} step={1} defaultValue={previewDetails.age ?? undefined} aria-describedby="preview-age-hint" disabled={previewBusy} /></label>
              <p id="preview-age-hint" className={profileStyles.small}>Optional.</p>
              <label>{previewDetails.photoSrc ? 'Replace photo' : 'Upload photo'}
                <input name="photo" type="file" accept={portraitAccept} aria-label="Player photo upload" aria-describedby="preview-photo-hint" disabled={previewBusy} />
              </label>
              <p id="preview-photo-hint" className={profileStyles.small}>Optional. JPEG, PNG, or WebP up to 4 MiB.</p>
              {previewError && <p role="alert" className={profileStyles.error}>{previewError}</p>}
              <div className={profileStyles.actions}>
                <button type="submit" className={profileStyles.primary} disabled={previewBusy}>Save preview</button>
              </div>
              {(previewBusy || previewUpdated) && <p role="status" className={profileStyles.status}>{previewBusy ? 'Preparing photo…' : 'Preview updated.'}</p>}
            </form>
          </div>
        </details> : trainer && <div className={styles.asideNote}><span className={styles.eyebrow}>NEXT FOCUS</span><p>{player.focus}</p><span>Fictional trainer guidance</span></div>}
      </aside>
      <div className={styles.playerDetails}>
        <div className={styles.tabs} role="tablist" aria-label="Player details">{tabNames.map(name=><button type="button" key={name} id={`tab-${name}`} role="tab" aria-selected={tab===name} aria-controls="player-detail-panel" tabIndex={tab===name ? 0 : -1} onClick={()=>setTab(name)} onKeyDown={event=>{
          let next:Tab|undefined;
          if(event.key==='ArrowRight') next=tabNames[(tabNames.indexOf(name)+1)%tabNames.length];
          if(event.key==='ArrowLeft') next=tabNames[(tabNames.indexOf(name)+tabNames.length-1)%tabNames.length];
          if(event.key==='Home') next='Skills';
          if(event.key==='End') next=tabNames[tabNames.length-1];
          if(next){event.preventDefault();setTab(next);document.getElementById(`tab-${next}`)?.focus();}
        }}>{name}</button>)}</div>
        <section role="tabpanel" id="player-detail-panel" aria-labelledby={`tab-${tab}`} tabIndex={0}>
          {tab==='Skills' && <>
            <div className={styles.growthBanner}><Icon name="chart" size={30}/><div><strong>{improvement ? `+${improvement} reps since baseline` : 'Every player starts somewhere.'}</strong><p>{improvement ? 'Between the legs · Fictional progress example' : 'Building a baseline'}</p></div><span>DEMO GROWTH</span></div>
            <AttributeBars catalog={catalog} ageBand={player.ageBand} progress={progress} highestSteps={player.highestSteps} demo trainer={trainer} />
            {trainer && <section className={styles.assessment}><span className={styles.eyebrow}>ASSESSMENT LAYOUT / INACTIVE</span><h2>PREPARE. TEST. TRACK.</h2><p>Warm up, then two attempts. This read-only preview does not save or confirm assessments.</p><fieldset disabled><legend>Attempt layout preview</legend><label>Drill<select defaultValue="bh-control-between"><option value="bh-control-between">Between the legs · 30 seconds</option></select></label><div className={styles.attemptPair}><label>Attempt 1<input type="number" min="0" step="1" placeholder="Unset"/></label><label>Attempt 2<input type="number" min="0" step="1" placeholder="Unset"/></label></div><label>Trainer note<textarea placeholder="Not connected in this preview"/></label></fieldset><div className={styles.assessmentActions}><button disabled><Icon name="lock"/> Upload attempt</button><button disabled>Accept official score <Icon name="lock"/></button></div><p className={styles.muted}>Uploads: one MP4 per attempt, maximum 120 seconds and 100 MiB. In the saved portal, parents and trainers can submit; trainers confirm observed drills in person. Unreviewed videos stay until reviewed or manually removed.</p></section>}
          </>}
          {tab==='Badges' && <>
            <div className={styles.tabIntro}>{trainer && <span className={styles.eyebrow}>EARNED THROUGH THE WORK</span>}<h2>YOUR BADGE COLLECTION.</h2></div>
            <BadgeCollection progress={progress} evaluationDate={player.history.at(-1)?.date} demo/>
          </>}
          {tab==='Progress' && <>
            {trainer ? <DrillProgressChart series={[]} demoSeries={demoDrillProgress(player)} />
              : <CategoryProgressChart points={demoSkillHistory(catalog, player)} demo />}
            <div className={styles.tabIntro}>{trainer && <span className={styles.eyebrow}>THE WORK, OVER TIME</span>}<h2>SCORE HISTORY</h2><p>Fictional raw test scores. These records are not submitted or officially accepted attempts.</p></div>
            {player.history.length>0 && <div className={styles.historyTable}><table><caption>Fictional test scores · Demo history</caption><thead><tr><th>Date</th><th>Drill</th><th>Score</th></tr></thead><tbody>{player.history.map((row,i)=>{const drill=catalog.challenges.find(d=>d.id===row.challengeId)!;return <tr key={`${row.challengeId}-${i}`}><td>{dateLabel(row.date)}</td><td>{drill.title}</td><td>{row.score} {drill.unit}</td></tr>;})}</tbody></table></div>}
            <aside className={styles.trainerNote}><span className={styles.eyebrow}>FROM THE TRAINER / DEMO</span><p>{player.note}</p></aside><div className={styles.schedule}><div><span>Next assessment</span><strong>Not scheduled</strong></div><div><span>Package remaining</span><strong>Not connected</strong></div></div>
          </>}
          {tab==='Notes' && trainer && <section className={styles.trainerNote}>
            <span className={styles.eyebrow}>TRAINER NOTES / FICTIONAL EXAMPLE</span>
            <h2>Player notes</h2><p>{player.note}</p><p><strong>Next focus:</strong> {player.focus}</p>
            <p className={styles.muted}>Read-only preview. Assigned trainers and administrators save private player notes in the signed-in portal.</p>
          </section>}
        </section>
      </div>
    </div>
  </main></SiteShell>;
}
