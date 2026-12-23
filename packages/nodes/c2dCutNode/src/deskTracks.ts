// Turns the cut desk data into timeline tracks (seconds here; the chart gets milliseconds).
// Display only: nothing here changes what an export uses.
import { clipFilmMarks } from "@code2verse/node-shared/c2dCutMarks";
import { clipName, fmtSec, isMasterLocked, regenText, type FinalCutData, type TimelineClip } from "./cutModel";

export type TrackKey = "req" | "v1" | "a1" | "a3";

export type DeskItem = {
  id: string;
  // range: a clip (the only kind that selects); background / point: marks on it (speech, frozen tail, jump cut).
  type: "range" | "background" | "point";
  group: TrackKey;
  start: number; // ms
  end: number; // ms
  className: string;
  title: string;
  callId: string;
  label: string;
  // Sound that plays under the neighbouring picture: before this clip's picture (J) or after it (L), seconds.
  headSec?: number;
  tailSec?: number;
  headBadge?: string;
  tailBadge?: string;
  badge?: string;
};

// Where a clip's picture sits on the desk timeline, and which source second that start shows.
export type ClipPlace = {
  start: number;
  end: number;
  // true: no position from the film report (planned order, or not in the current film).
  planned: boolean;
  // Source time shown at `start` (applied in-point in the film, else the requested in-point).
  sourceIn: number;
};

export type DeskTracks = {
  hasFilm: boolean;
  totalSec: number;
  places: Map<string, ClipPlace>;
  items: DeskItem[];
  tracks: TrackKey[];
};

const MIN_LEN = 0.2;
const len = (cl: TimelineClip) => Math.max(MIN_LEN, cl.outSec - cl.inSec);

// `opened`: the clips as last compiled (film facts); `edited`: the same clips with the in/out being edited.
export function buildDeskTracks(cut: FinalCutData, opened: TimelineClip[], edited: TimelineClip[]): DeskTracks {
  const facts = new Map(opened.map(c => [c.callId, c]));
  const fact = (cl: TimelineClip) => facts.get(cl.callId) ?? cl;
  const hasFilm = cut.filmDurationSec != null && opened.some(c => c.inFilm && c.filmStartSec != null && c.filmEndSec != null);
  const places = new Map<string, ClipPlace>();

  let cursor = 0;
  if (hasFilm) {
    for (const cl of edited) {
      const f = fact(cl);
      if (f.inFilm && f.filmStartSec != null && f.filmEndSec != null) {
        places.set(cl.callId, { start: f.filmStartSec, end: f.filmEndSec, planned: false, sourceIn: f.appliedInSec ?? f.inSec });
        cursor = Math.max(cursor, f.filmEndSec);
      }
    }
    cursor = Math.max(cursor, cut.filmDurationSec ?? 0);
  }
  // Without a film every clip is placed in plan order; with one, clips the film lacks go after its end.
  for (const cl of edited) {
    if (places.has(cl.callId)) continue;
    places.set(cl.callId, { start: cursor, end: cursor + len(cl), planned: true, sourceIn: cl.inSec });
    cursor += len(cl);
  }
  const totalSec = Math.max(cursor, cut.filmDurationSec ?? 0, MIN_LEN);

  const items: DeskItem[] = [];
  const ms = (s: number) => Math.round(s * 1000);
  // 「第 N 段」 in the desk's (film) order; the raw call id stays out of the labels.
  const name = (cl: TimelineClip) => clipName(cl.callId, edited);

  // Requested cut (being edited), drawn from where the clip starts so its length compares with the picture.
  if (hasFilm) {
    for (const cl of edited) {
      const p = places.get(cl.callId)!;
      const f = fact(cl);
      const differs = f.appliedInSec != null && f.appliedOutSec != null
        ? Math.abs(f.appliedInSec - cl.inSec) >= 0.02 || Math.abs(f.appliedOutSec - cl.outSec) >= 0.02
        : false;
      items.push({
        id: `req:${cl.callId}`, type: "range", group: "req", start: ms(p.start), end: ms(p.start + len(cl)),
        className: `deskItem req${differs ? " differs" : ""}`, callId: cl.callId,
        label: `${fmtSec(cl.inSec)}–${fmtSec(cl.outSec)} 秒`,
        title: `${name(cl)}要求的切点 ${fmtSec(cl.inSec)}–${fmtSec(cl.outSec)} 秒（共 ${fmtSec(len(cl))} 秒）`
          + (differs ? `；成片实际 ${fmtSec(f.appliedInSec)}–${fmtSec(f.appliedOutSec)} 秒` : ""),
      });
    }
  }

  // V1 picture.
  for (const cl of edited) {
    const p = places.get(cl.callId)!;
    const f = fact(cl);
    const flags = [
      p.planned ? "planned" : "",
      hasFilm && !f.inFilm ? "notInFilm" : "",
      f.missing || !(f.videoRel || f.exportOffListFile) ? "noTake" : "",
      f.exportChangesTake ? "newTake" : "",
      f.filmTakeUnresolved ? "missingTake" : "",
      f.flaggedForRegen ? "regen" : "",
    ].filter(Boolean);
    const state = hasFilm && !f.inFilm ? "不在当前成片里" : p.planned ? "计划位置" : `成片 ${fmtSec(p.start)}–${fmtSec(p.end)} 秒`;
    items.push({
      id: `v1:${cl.callId}`, type: "range", group: "v1", start: ms(p.start), end: ms(p.end),
      className: ["deskItem", "v1", ...flags].join(" "), callId: cl.callId,
      label: name(cl),
      title: `${name(cl)} · ${state}`
        + (f.missing ? " · 缺画面" : "")
        + (f.exportChangesTake ? " · 下次导出换成另一条" : "")
        + (f.filmTakeUnresolved ? " · 成片用的那一条在这台电脑上找不到" : "")
        + (f.flaggedForRegen ? ` · ${regenText(f)}` : ""),
      badge: f.appliedTransition?.mode === "dissolve" ? "叠化" : undefined,
    });
  }

  // A1 sound: the picture span, moved by the film's L/J joins (or 02B's planned handle without a film).
  const audio = new Map<string, { start: number; end: number; head: number; tail: number; tailBadge: string; headBadge: string }>();
  for (const cl of edited) {
    const p = places.get(cl.callId)!;
    audio.set(cl.callId, { start: p.start, end: p.end, head: 0, tail: 0, tailBadge: "", headBadge: "" });
  }
  if (hasFilm) {
    const filmOrder = edited.filter(c => !places.get(c.callId)!.planned).sort((a, b) => places.get(a.callId)!.start - places.get(b.callId)!.start);
    filmOrder.forEach((cl, i) => {
      const tr = fact(cl).appliedTransition;
      const ov = tr?.actualOverlapSec ?? 0;
      if (!tr || ov <= 0) return;
      if (tr.mode === "j_cut") {
        const a = audio.get(cl.callId)!;
        a.start -= ov;
        a.head = ov;
        a.headBadge = `声音提前 ${fmtSec(ov)}s`;
      } else if (tr.mode === "l_cut") {
        const fromId = tr.fromCallId || filmOrder[i - 1]?.callId;
        const a = fromId ? audio.get(fromId) : undefined;
        if (a && !places.get(fromId!)!.planned) {
          a.end += ov;
          a.tail = ov;
          a.tailBadge = `声音延后 ${fmtSec(ov)}s`;
        }
      }
    });
  } else {
    edited.forEach((cl, i) => {
      if (cl.audioHandleSec > 0 && edited[i + 1]) {
        const a = audio.get(cl.callId)!;
        a.end += cl.audioHandleSec;
        a.tail = cl.audioHandleSec;
        a.tailBadge = `计划声音延后 ${fmtSec(cl.audioHandleSec)}s`;
      }
    });
  }
  for (const cl of edited) {
    const a = audio.get(cl.callId)!;
    const p = places.get(cl.callId)!;
    const moved = [a.headBadge && `声音比画面早 ${fmtSec(a.head)} 秒进（声音提前进）`, a.tailBadge && `声音拖到下一段画面里 ${fmtSec(a.tail)} 秒（${hasFilm ? "声音延后切" : "分镜计划的声音延后"}）`].filter(Boolean);
    items.push({
      id: `a1:${cl.callId}`, type: "range", group: "a1", start: ms(a.start), end: ms(a.end),
      className: ["deskItem", "a1", p.planned ? "planned" : ""].filter(Boolean).join(" "),
      callId: cl.callId, label: `${name(cl)}的声音`,
      title: `${name(cl)}的声音 ${fmtSec(a.start)}–${fmtSec(a.end)} 秒${moved.length ? ` · ${moved.join(" · ")}` : ""}`,
      headSec: a.head || undefined, tailSec: a.tail || undefined,
      headBadge: a.headBadge || undefined, tailBadge: a.tailBadge || undefined,
    });
  }

  // Marks of the export take where the desk shows the clip: speech bands under the sound, jump cuts between source
  // pieces and the frozen tail on the picture. A film position shows them only while the film still uses that take.
  for (const cl of edited) {
    const p = places.get(cl.callId)!;
    const f = fact(cl);
    if (!p.planned && !f.filmTakeKept) continue;
    const at = p.planned ? { inSec: cl.inSec, outSec: cl.outSec, appliedInSec: null, appliedOutSec: null } : {};
    const marks = clipFilmMarks({ ...f, ...at, filmStartSec: p.start, filmEndSec: p.end });
    const mark = (id: string, type: "background" | "point", group: TrackKey, className: string, start: number, end: number, title = "") =>
      items.push({ id, type, group, start: ms(start), end: ms(end), className, title, callId: cl.callId, label: "" });
    marks.speech.forEach(([a, b], i) => mark(`sp:${cl.callId}:${i}`, "background", "a1", "speech", a, b));
    marks.joins.forEach((t, i) => mark(`jump:${cl.callId}:${i}`, "point", "v1", "jump", t, t, `${name(cl)}：跳帧，这里剪掉了中间一段原片`));
    if (marks.freeze) mark(`freeze:${cl.callId}`, "background", "v1", "freeze", ...marks.freeze);
  }

  // A3 song master: the clips stage 05 locked to it.
  const locked = edited.filter(cl => isMasterLocked(fact(cl)));
  for (const cl of locked) {
    const p = places.get(cl.callId)!;
    items.push({
      id: `a3:${cl.callId}`, type: "range", group: "a3", start: ms(p.start), end: ms(p.end),
      className: "deskItem a3", callId: cl.callId, label: "跟歌曲对齐",
      title: `${name(cl)}跟歌曲对齐，改切点导出时不会生效`,
    });
  }

  const tracks: TrackKey[] = [...(hasFilm ? ["req" as const] : []), "v1", "a1"];
  if (locked.length || cut.tracks?.masterTracks?.length) tracks.push("a3");
  return { hasFilm, totalSec, places, items, tracks };
}
