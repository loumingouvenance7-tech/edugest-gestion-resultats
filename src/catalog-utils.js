export function subjectsForClass(data,id) {
  const entry=(data.catalog || []).find(c=>String(c.id)===String(id));
  if(!entry) return [];
  const byId=new Map((data.subjects || []).map(s=>[Number(s.id),s]));
  return entry.subjects.map(s=>byId.get(Number(s.id))).filter(Boolean);
}

