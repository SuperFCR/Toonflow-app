import type { CameraEdit } from "./deskCamera";

// Reads short camera notes in plain Chinese (「再低一点，慢慢推近」, 「第 3 镜拉远半米」) without a model, so the camera moves at
// once and for free. Every word of a clause has to be known: anything else is left to the director.

export type CameraStep = CameraEdit | { kind: "undo" } | { kind: "redo" } | { kind: "reset" } | { kind: "play" } | { kind: "save" };
export type CameraNote = { sceneNo?: number; shotNo?: number; steps: CameraStep[]; unknown: string[] };

const digits: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
/** 「12」, 「十二」, 「二十」, 「半」. */
function numberOf(text: string) {
  if (/^\d/.test(text)) return Number(text);
  if (text === "半") return 0.5;
  const [tens, ones] = text.includes("十") ? text.split("十") : ["", text];
  return (text.includes("十") ? (tens ? digits[tens] ?? 0 : 1) * 10 : 0) + (ones ? digits[ones] ?? 0 : 0);
}
const numeral = "(\\d+(?:\\.\\d+)?|[零一二两三四五六七八九十]+|半)";

const filler = /把|将|请|帮我|麻烦|给我|让|能不能|可不可以|可以|想要|希望|机位|相机|摄像机|摄影机|摄像头|镜头|画面|视角|角度|人物|主体|角色|整个|整体|稍微|微微|略微|轻微|稍稍|一点点|一点儿|一点|一些|点儿|一下|很多|大幅度?|明显|慢慢|缓缓|缓慢|渐渐|逐渐|徐徐|全程|一路|同时|而且|并且|然后|换成|改成|变成|改为|调成|调到|调整|不够|过于|太|有点|这一?个?(?:镜头?|场)?|移动|平移|横移|位置|焦距|焦段|景别|移|挪|走|往|向|朝|再|又|还|要|更|也|就|并|多|点|些|吧|呢|啊|呀|吗|了|的|地|得|着|来|去|到|对|用|拍|放|调|变|做|成|从|在|个|一/g;

/** What a clause asks for, first match first; the matched words are taken out, what is left must be filler. */
const actions: { match: RegExp; step: (found: string, clause: string) => CameraStep }[] = [
  { match: /撤销|撤回|退回上一步|退回|上一步/, step: () => ({ kind: "undo" }) },
  { match: /重做/, step: () => ({ kind: "redo" }) },
  { match: /(回到|恢复|还原)(成|到)?(原来|原样|最初|自动|开始|之前)?/, step: () => ({ kind: "reset" }) },
  { match: /播放|放一遍|看一遍|预览/, step: () => ({ kind: "play" }) },
  { match: /写回预演|写回|应用|就用这个|就这样|保存/, step: () => ({ kind: "save" }) },
  { match: /固定不动|固定|不动|别动|不要动|静止|定住|稳住/, step: () => ({ kind: "still" }) },
  { match: /大特写|特写|中近景|近景|中景|大全景|全景|远景/, step: found => ({ kind: "size", amount: { 大特写: 0.35, 特写: 0.6, 近景: 1, 中近景: 1.3, 中景: 1.8, 全景: 2.6, 大全景: 5, 远景: 7 }[found] }) },
  { match: /仰拍|仰视|低角度|低机位/, step: () => ({ kind: "level", amount: -0.9 }) },
  { match: /俯拍|俯视|俯瞰|高角度|高机位/, step: () => ({ kind: "level", amount: 1.6 }) },
  { match: /平视|平拍|齐眼/, step: () => ({ kind: "level", amount: 0 }) },
  { match: /长焦|放大|拉近焦距|焦距拉长|焦距长|变长/, step: () => ({ kind: "zoom", sign: 1 }) },
  { match: /广角|缩小|焦距拉短|焦距短|变短/, step: () => ({ kind: "zoom", sign: -1 }) },
  { match: /([向往从]?[左右])?(环绕|绕圈|绕)([向往]?[左右])?/, step: found => ({ kind: "orbit", sign: found.includes("左") ? -1 : 1, gradual: true }) },
  { match: /[向往]?[左右](摇|转|看)|(摇|转)[向往到]?[左右]/, step: found => ({ kind: "pan", sign: found.includes("左") ? -1 : 1 }) },
  { match: /上摇|抬头|上仰|[向往]上(摇|看|仰|抬)/, step: () => ({ kind: "tilt", sign: 1 }) },
  { match: /下摇|低头|下俯|[向往]下(摇|看|俯|压)/, step: () => ({ kind: "tilt", sign: -1 }) },
  { match: /[向往]?[左右](倾斜|倾|斜|歪)/, step: found => ({ kind: "roll", sign: found.includes("左") ? -1 : 1 }) },
  { match: /降低|放低|压低|下降|下移|下沉|往下|向下|低/, step: () => ({ kind: "raise", sign: -1 }) },
  { match: /升高|抬高|拔高|上升|上移|往上|向上|升|高/, step: () => ({ kind: "raise", sign: 1 }) },
  { match: /[向往靠]?(左|右)(边|侧|面)?/, step: found => ({ kind: "right", sign: found.includes("左") ? -1 : 1 }) },
  { match: /推近|推进|推上去|推过去|靠近|贴近|拉近|前推|前进|往前|向前|推|近/, step: () => ({ kind: "closer", sign: 1 }) },
  { match: /拉远|拉开|拉出|后拉|后退|退后|往后|向后|推远|离远|退|拉|远/, step: () => ({ kind: "closer", sign: -1 }) },
];

const unitAmounts: Record<string, number> = { 厘米: 0.01, 公分: 0.01, cm: 0.01 };

function readClause(clause: string): CameraStep | null {
  let rest = clause;
  let amount: number | undefined;
  const lens = /(\d{2,3})(mm|毫米)/.exec(rest);
  if (lens) return rest.replace(lens[0], "").replace(filler, "") ? null : { kind: "lens", amount: Number(lens[1]) };
  rest = rest.replace(new RegExp(`${numeral}(米|m|厘米|公分|cm|度|°|倍)`), (_all, value: string, unit: string) => {
    amount = numberOf(value) * (unitAmounts[unit] ?? 1);
    return "";
  });
  for (const { match, step } of actions) {
    const found = match.exec(rest);
    if (!found) continue;
    if (rest.replace(found[0], "").replace(filler, "")) return null;
    const read = step(found[0], clause);
    if (!("sign" in read) || !read.sign) return read;
    // 「太近了」, 「有点低」 name what is wrong, so the camera goes the other way.
    if (/太|有点|过于/.test(clause)) read.sign = read.sign === 1 ? -1 : 1;
    if (/慢慢|缓缓|缓慢|渐渐|逐渐|徐徐|全程|一路/.test(clause)) read.gradual = true;
    if (amount !== undefined) read.amount = amount;
    else if (/稍微|微微|略微|轻微|稍稍|一点点/.test(clause)) read.strength = 0.5;
    else if (/很多|大幅|明显|太/.test(clause)) read.strength = 2;
    return read;
  }
  return null;
}

/** null: not a camera note at all (no clause was understood). */
export function readCameraNote(text: string): CameraNote | null {
  const note: CameraNote = { steps: [], unknown: [] };
  const plain = text.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\s+/g, "").toLowerCase()
    .replace(new RegExp(`(?<!这)第?${numeral}场`), (_all, n: string) => { note.sceneNo = numberOf(n); return ""; })
    .replace(new RegExp(`(?<!这)第?${numeral}(个?镜头?|号镜头?)`), (_all, n: string) => { note.shotNo = numberOf(n); return ""; })
    // 「低一点再近一点」, 「推近到特写」: two notes without a comma.
    .replace(/(点|些|米|度|倍)(再|又|并)/g, "$1，$2").replace(/(近|远)到/g, "$1，");
  for (const clause of plain.split(/[，,。；;、！!？?]|\.(?!\d)|然后|并且|同时|接着/).filter(Boolean)) {
    const step = readClause(clause);
    if (step) note.steps.push(step);
    else if (clause.replace(filler, "")) note.unknown.push(clause);
  }
  return note.steps.length ? note : null;
}
