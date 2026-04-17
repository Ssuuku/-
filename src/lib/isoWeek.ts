export type IsoWeek = {
  isoWeekYear: number;
  isoWeekNumber: number;
};

function startOfIsoWeek1(isoWeekYear: number): Date {
  // ISO week 1 is the week with Jan 4th in it.
  const jan4 = new Date(Date.UTC(isoWeekYear, 0, 4));
  const day = jan4.getUTCDay() || 7; // 1..7 (Mon..Sun)
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - (day - 1));
  monday.setUTCHours(0, 0, 0, 0);
  return monday;
}

export function getIsoWeek(date: Date): IsoWeek {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  // Thursday of current week decides the ISO week-year.
  const day = d.getUTCDay() || 7; // 1..7
  d.setUTCDate(d.getUTCDate() + (4 - day));

  const isoWeekYear = d.getUTCFullYear();
  const week1 = startOfIsoWeek1(isoWeekYear);
  const diffDays = Math.floor((d.getTime() - week1.getTime()) / 86400000);
  const isoWeekNumber = 1 + Math.floor(diffDays / 7);
  return { isoWeekYear, isoWeekNumber };
}

export function isoWeekKey(w: IsoWeek): string {
  return `${w.isoWeekYear}-W${String(w.isoWeekNumber).padStart(2, "0")}`;
}

export function weeksBetween(anchor: IsoWeek, current: IsoWeek): number {
  // Count weeks by stepping from ISO week 1 anchors; stable enough for rotation.
  // Convert ISO week-year+week to an absolute week index based on week1 Mondays.
  const a = startOfIsoWeek1(anchor.isoWeekYear);
  a.setUTCDate(a.getUTCDate() + (anchor.isoWeekNumber - 1) * 7);
  const c = startOfIsoWeek1(current.isoWeekYear);
  c.setUTCDate(c.getUTCDate() + (current.isoWeekNumber - 1) * 7);
  return Math.round((c.getTime() - a.getTime()) / (7 * 86400000));
}

