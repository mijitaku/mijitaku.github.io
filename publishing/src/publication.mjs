export function validateJob(j) {
  if (!j || j.version !== 1 || !/^[a-f0-9]{32}$/.test(j.revision) || !/^20\d\d-(0[1-9]|1[0-2])$/.test(j.issueId)) throw Error('予約の識別情報が不正です');
  if (!Number.isInteger(j.pages) || j.pages < 1 || j.pages > 300 || !Number.isFinite(Date.parse(j.publishAt))) throw Error('ページ数または日時が不正です');
  if (!['reserved','cancelled','processing','published','failed'].includes(j.status)) throw Error('予約状態が不正です');
  if (!['new','replace'].includes(j.kind)) throw Error('公開方法が不正です');
  if (j.kind === 'replace' && !/^[a-zA-Z0-9_-]+$/.test(j.expectedFolder || '')) throw Error('差し替え対象が不正です');
  return j;
}
export function dueJobs(jobs, now, immediate = '') {
  return jobs.map(validateJob).filter(j => j.status === 'reserved' && (immediate ? j.revision === immediate : Date.parse(j.publishAt) <= now)).sort((a,b)=>a.publishAt.localeCompare(b.publishAt)||a.revision.localeCompare(b.revision));
}
export function publicationPlan(data, job) {
  validateJob(job);
  if (job.status !== 'reserved') throw Error('予約中の号のみ公開できます');
  const folder = `${job.issueId}-${job.revision}`;
  const previous = data.issues.find(i=>i.id===job.issueId);
  if (previous?.folder === folder) return {data,folder,alreadyApplied:true};
  if (job.kind === 'new' && previous) throw Error('この号は既に公開されています');
  if (job.kind === 'replace' && previous?.folder !== job.expectedFolder) throw Error('差し替え元が更新されています。再確認してください');
  const next = structuredClone(data);
  const [year,month] = job.issueId.split('-').map(Number);
  const issue = previous ? {...previous,folder,pages:job.pages} : {id:job.issueId,label:`${year}年${month}月号`,short:`${month}月号`,folder,pages:job.pages,latest:false};
  if (previous) next.issues[next.issues.findIndex(i=>i.id===job.issueId)] = issue;
  else {
    const latest = next.issues.find(i=>i.latest);
    if (!latest || job.issueId > latest.id) { next.issues.forEach(i=>i.latest=false); issue.latest=true; }
    next.issues.unshift(issue);
  }
  return {data:next,folder,previous:previous||null,alreadyApplied:false};
}
