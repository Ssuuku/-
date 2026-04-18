import type { IsoWeek } from "@/lib/isoWeek";

export type Member = {
  id: string;
  no: number;
  name: string;
};

export type RosterStore = {
  roster: Member[];
  rotationAnchorWeek?: IsoWeek;
  rotationAnchorIndex?: number;
};
