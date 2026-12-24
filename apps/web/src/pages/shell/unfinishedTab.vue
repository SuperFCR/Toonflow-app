<template>
  <section class="unfinishedTab" aria-label="待办">
    <header class="tabHeader">
      <div class="headline">
        <h3 class="total" :class="{ clear: todo && !openCount }">
          <uiNumber class="totalNumber" :value="openCount" /><span>{{ openCount ? "处等你处理" : "没有待办" }}</span>
        </h3>
        <p v-if="summary" class="summary">{{ summary }}</p>
      </div>
      <el-button v-if="canContinue" class="uiInkButton" size="small" round @click="continueRun">继续制作</el-button>
    </header>

    <!-- The film as a control: every segment at its place, the ones that need a person lit. -->
    <div v-if="cells.length" class="strip" role="group" aria-label="全片上的待办位置">
      <button
        v-for="cell in cells"
        :key="cell.callId"
        type="button"
        class="cell"
        :class="[cell.item?.class, { hot: !!cell.item && cell.item.key === hotKey }]"
        :style="{ flexGrow: cell.seconds }"
        :disabled="!cell.item"
        :title="cell.item ? `${cell.item.title}：${cell.item.reason}` : cell.title"
        :aria-label="cell.item?.title ?? cell.title"
        @pointerenter="hotKey = cell.item?.key ?? ''"
        @pointerleave="hotKey = ''"
        @click="cell.item && showRow(cell.item)" />
    </div>

    <uiFold :open="!!filter">
      <div class="filterBar"><span>只看这一场的待办</span><el-button size="small" text round @click="filter = undefined">看全部</el-button></div>
    </uiFold>

    <div ref="scrollRef" class="scroll" tabindex="-1">
      <div v-if="!todo" class="loading" aria-hidden="true"><i v-for="n in 4" :key="n" class="uiSkeleton" /></div>
      <template v-else>
        <transition name="uiRise">
          <div v-if="!openCount" class="allClear">
            <uiStateIcon :state="emptyNote.state" />
            <strong>{{ emptyNote.title }}</strong>
            <p v-for="line in emptyNote.lines" :key="line">{{ line }}</p>
          </div>
        </transition>

        <section v-for="group in groups" :key="group.id" class="group" :class="group.id">
          <component :is="group.folds ? 'button' : 'div'" :type="group.folds ? 'button' : undefined" class="groupHeader" :aria-expanded="group.folds ? group.open : undefined" @click="group.folds && toggleGroup(group.id)">
            <h4>{{ group.title }}</h4>
            <uiNumber class="groupCount" :value="group.items.length" />
            <span class="groupNote">{{ group.note }}</span>
            <el-button v-if="group.id === 'decide' && keepable.length > 1" size="small" text round :disabled="locked || !!busyKey" :title="lockTip" @click="keepAll">全部保留</el-button>
            <icon-chevron-down v-if="group.folds" class="chevron" :class="{ open: group.open }" :size="15" aria-hidden="true" />
          </component>
          <uiFold :open="group.open">
            <transition-group name="uiRow" tag="ul" class="rows">
              <li v-for="item in group.items" :key="item.key" class="uiRow">
                <article :id="rowId(item)" class="row" :class="{ hot: item.key === hotKey, quiet: group.folds }" @pointerenter="hotKey = item.key" @pointerleave="hotKey = ''">
                  <button v-if="!group.folds && item.unit !== 'stage'" type="button" class="thumb" :title="canWatch(item) ? '看这一段' : '在故事板定位'" @click="act(item, canWatch(item) ? 'watch' : 'locate')">
                    <img v-if="item.thumbUrl" :src="toRelativeApiUrl(item.thumbUrl) ?? ''" alt="" loading="lazy" />
                    <icon-photo-off v-else :size="18" stroke="1.5" aria-hidden="true" />
                    <span v-if="canWatch(item)" class="playMark" aria-hidden="true"><icon-player-play-filled :size="14" /></span>
                  </button>
                  <div class="body">
                    <div class="lead">
                      <strong :class="{ uiShimmer: item.state === 'running' }">{{ item.title }}</strong>
                      <span v-if="item.seconds" class="seconds">{{ item.seconds.toFixed(1) }} 秒</span>
                      <span v-if="item.startSec != null" class="seconds">{{ clock(item.startSec) }}</span>
                      <button v-if="item.more.length || item.raw.length" type="button" class="moreToggle" :aria-expanded="openKeys.has(item.key)" @click="toggleRow(item.key)">
                        {{ openKeys.has(item.key) ? "收起" : item.more.length ? "全部原因" : "详情" }}<icon-chevron-down :size="13" :class="{ open: openKeys.has(item.key) }" aria-hidden="true" />
                      </button>
                    </div>
                    <p class="reason">{{ item.reason }}</p>
                    <uiFold :open="openKeys.has(item.key)">
                      <ul v-if="item.more.length" class="more"><li v-for="line in item.more" :key="line">{{ line }}</li></ul>
                      <details v-if="item.raw.length" class="raw"><summary>技术详情</summary><p v-for="line in item.raw" :key="line">{{ line }}</p></details>
                    </uiFold>
                  </div>
                  <div class="actions">
                    <template v-if="item.state === 'running'"><span class="working">正在处理</span></template>
                    <el-button v-else-if="item.state === 'kept'" size="small" text round :loading="busyKey === item.key" :disabled="!!busyKey" @click="decide(item, 'undo')">撤销保留</el-button>
                    <template v-else>
                      <el-button
                        v-for="(action, index) in rowActions(item)"
                        :key="action"
                        size="small"
                        round
                        :text="index > 0 || group.folds"
                        :loading="action === 'keep' && busyKey === item.key"
                        :disabled="isLocked(action) || !!busyKey"
                        :title="isLocked(action) ? lockTip : undefined"
                        @click="act(item, action)">{{ actionLabel(item, action) }}</el-button>
                    </template>
                  </div>
                </article>
              </li>
            </transition-group>
          </uiFold>
        </section>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, reactive, ref, shallowRef, watch } from "vue";
import { translate } from "@code2verse/i18n/vue";
import { ElMessage } from "element-plus";
import { IconChevronDown, IconPhotoOff, IconPlayerPlayFilled } from "@tabler/icons-vue";
import { c2dErrorText, emitC2dRefresh, toRelativeApiUrl } from "@code2verse/node-shared/c2dClient";
import { decideTodo, openTodo, runTodoAction, todoActionLabels, type C2dTodoAction, type C2dTodoItem } from "@code2verse/node-shared/c2dTodo";
import { lockOn } from "@code2verse/node-shared/uiMotion";
import uiFold from "@code2verse/node-shared/uiFold";
import uiNumber from "@code2verse/node-shared/uiNumber";
import uiStateIcon from "@code2verse/node-shared/uiStateIcon";
import { useStudioRunStore } from "@/stores/studioRun";

type GroupId = "running" | "steps" | "must" | "decide" | "info" | "kept";

const studioRunStore = useStudioRunStore();
const todo = computed(() => studioRunStore.todo);
const openCount = computed(() => todo.value?.counts.open ?? 0);
const scrollRef = ref<HTMLElement>();
const hotKey = ref("");
const busyKey = ref("");
const openKeys = reactive(new Set<string>());
const openGroups = reactive(new Set<GroupId>());
const filter = shallowRef<{ frameId?: string | null; sectionId?: string | null }>();

const locked = computed(() => studioRunStore.projectReadOnly);
const lockTip = computed(() => locked.value ? translate("正在制作，停下来之后可以改") : undefined);
const isLocked = (action: C2dTodoAction) => locked.value && !["watch", "locate", "desk"].includes(action);
const canWatch = (item: C2dTodoItem) => item.actions.includes("watch") && item.startSec != null;
const rowId = (item: C2dTodoItem) => `todo-${item.key.replace(/[^\w-]/g, "-")}`;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

function rowActions(item: C2dTodoItem): C2dTodoAction[] {
  return item.unit === "film" || item.unit === "stage" || item.actions.includes("locate") ? item.actions : [...item.actions, "locate"];
}
function actionLabel(item: C2dTodoItem, action: C2dTodoAction) {
  return action === "fix" && item.class === "must" ? translate("补上这一段") : translate(todoActionLabels[action]);
}

const inFilter = (item: C2dTodoItem) => !filter.value
  || (filter.value.sectionId ? item.sectionId === filter.value.sectionId : item.frameId === filter.value.frameId);
const groups = computed(() => {
  const items = todo.value?.items.filter(inFilter) ?? [];
  const live = items.filter(item => item.state !== "kept");
  const all: { id: GroupId; title: string; note: string; folds: boolean; items: C2dTodoItem[] }[] = [
    { id: "running", title: translate("正在处理"), note: translate("做完会自动更新"), folds: false, items: live.filter(item => item.state === "running") },
    { id: "steps", title: translate("没做完的步骤"), note: translate("继续制作会从停下的地方接着做"), folds: false, items: live.filter(item => item.class === "must" && item.unit === "stage") },
    { id: "must", title: translate("要补的画面"), note: translate("成片里这些地方还没有真正的画面"), folds: false, items: live.filter(item => item.class === "must" && item.unit !== "stage") },
    { id: "decide", title: translate("要你定的"), note: translate("片子能看，满意就保留，不满意就返修"), folds: false, items: live.filter(item => item.class === "decide") },
    { id: "info", title: translate("制作记录"), note: translate("不影响成片，不用处理"), folds: true, items: live.filter(item => item.class === "info" && item.state !== "running") },
    { id: "kept", title: translate("已保留"), note: translate("你确认过的，可以撤销"), folds: true, items: items.filter(item => item.state === "kept") },
  ];
  return all.filter(group => group.items.length).map(group => ({ ...group, open: !group.folds || openGroups.has(group.id) }));
});
const keepable = computed(() => openTodo(todo.value).filter(item => inFilter(item) && item.actions.includes("keep")));

const cells = computed(() => {
  const byCall = new Map(openTodo(todo.value).flatMap(item => item.callId ? [[item.callId, item] as const] : []));
  const clips = studioRunStore.filmClips.filter(clip => clip.filmStartSec != null && clip.filmEndSec != null);
  const cell = (callId: string, seconds: number, index: number) => ({ callId, seconds, item: byCall.get(callId), title: translate("第 {n} 段", { n: index + 1 }) });
  const order = studioRunStore.projectCallOrder;
  if (clips.length) return clips.map(clip => cell(clip.callId, Math.max(0.4, clip.filmEndSec! - clip.filmStartSec!), order.indexOf(clip.callId)));
  return byCall.size ? order.map((callId, index) => cell(callId, 1, index)) : [];
});

const summary = computed(() => {
  const counts = todo.value?.counts;
  if (!counts || !(counts.open || counts.running)) return "";
  const { missingCount, missingSec } = studioRunStore;
  return [
    missingCount ? translate("成片还缺 {n} 段，共 {sec} 秒", { n: missingCount, sec: missingSec.toFixed(1) }) : counts.must ? translate("{n} 处必须处理", { n: counts.must }) : "",
    counts.decide ? translate("{n} 处能看，等你定", { n: counts.decide }) : "",
    counts.running ? translate("{n} 处正在处理", { n: counts.running }) : "",
  ].filter(Boolean).join(" · ");
});

const runSummary = computed(() => studioRunStore.runSummary?.projectId === studioRunStore.activeProjectId ? studioRunStore.runSummary : null);
const canContinue = computed(() => !locked.value && !studioRunStore.pendingApproval && ["stopped", "failed"].includes(runSummary.value?.state ?? ""));
const continueRun = () => studioRunStore.requestCenterLaunch({ resume: true });

const emptyNote = computed<{ state: "ok" | "running" | "warn" | "idle"; title: string; lines: string[] }>(() => {
  const run = runSummary.value;
  if (locked.value) return { state: "running", title: translate("正在制作"), lines: [translate("需要你处理的地方会自己出现在这里")] };
  if (studioRunStore.pendingApproval) return { state: "warn", title: translate("导演在等你回应"), lines: [translate("请在对话里回应提案")] };
  if (run && canContinue.value) {
    return { state: "warn", title: translate("上次制作停下来了"), lines: run.notDone_zh?.length ? [translate("还没做：{list}", { list: run.notDone_zh.join("、") })] : [] };
  }
  if (studioRunStore.hasFinalMp4) {
    return { state: "ok", title: translate("成片完整，没有要处理的地方"), lines: studioRunStore.filmVerdict ? [studioRunStore.filmVerdict.text] : [] };
  }
  if (run?.runMode) return { state: "ok", title: translate("目前没有要处理的地方"), lines: [] };
  return { state: "idle", title: translate("还没有开始制作"), lines: [translate("开始之后，缺的画面和要你定的地方会列在这里")] };
});

const toggleRow = (key: string) => openKeys.has(key) ? openKeys.delete(key) : openKeys.add(key);
const toggleGroup = (id: GroupId) => openGroups.has(id) ? openGroups.delete(id) : openGroups.add(id);
const rowElement = (item: C2dTodoItem) => document.getElementById(rowId(item));

async function showRow(item: C2dTodoItem) {
  if (!inFilter(item)) filter.value = undefined;
  await nextTick();
  const row = rowElement(item);
  row?.scrollIntoView({ block: "center", behavior: "smooth" });
  setTimeout(() => lockOn(row), 260);
}

function act(item: C2dTodoItem, action: C2dTodoAction) {
  if (action === "keep") void decide(item, "accept");
  else if (action === "continue") continueRun();
  else runTodoAction(studioRunStore.activeProjectId, item, action);
}

/** Free: only records the decision. The sidecar refuses an item that changed since the list was drawn. */
function submit(item: C2dTodoItem, action: "accept" | "undo") {
  return decideTodo(studioRunStore.activeProjectId, item, action, rowElement(item));
}

async function decide(item: C2dTodoItem, action: "accept" | "undo") {
  if (busyKey.value) return;
  busyKey.value = item.key;
  try {
    await submit(item, action);
  } catch (err) {
    ElMessage.error(c2dErrorText(err, translate("没能记下来，请再试一次")));
  } finally {
    busyKey.value = "";
    emitC2dRefresh(studioRunStore.activeProjectId);
  }
}

async function keepAll() {
  const items = keepable.value;
  let kept = 0;
  try {
    for (const item of items) {
      busyKey.value = item.key;
      await submit(item, "accept");
      kept++;
    }
    ElMessage.success(translate("已保留 {n} 处，可以在「已保留」里撤销", { n: kept }));
  } catch (err) {
    ElMessage.error(c2dErrorText(err, translate("保留了 {n} 处，其余的没能记下来", { n: kept })));
  } finally {
    busyKey.value = "";
    emitC2dRefresh(studioRunStore.activeProjectId);
  }
}

// 「待办 N」 anywhere on the page opens this list; a story frame's number narrows it to that frame.
function onOpenTodo(ev: Event) {
  const detail = (ev as CustomEvent<{ projectId?: string; frameId?: string | null; sectionId?: string | null }>).detail ?? {};
  if (detail.projectId && detail.projectId !== studioRunStore.activeProjectId) return;
  filter.value = detail.frameId || detail.sectionId ? { frameId: detail.frameId, sectionId: detail.sectionId } : undefined;
  studioRunStore.setActiveTab("unfinished");
  scrollRef.value?.scrollTo({ top: 0 });
}
onMounted(() => window.addEventListener("c2dOpenTodo", onOpenTodo));
onScopeDispose(() => window.removeEventListener("c2dOpenTodo", onOpenTodo));

watch(() => studioRunStore.activeProjectId, () => {
  filter.value = undefined;
  openKeys.clear();
  openGroups.clear();
});
</script>

<style scoped lang="scss">
.unfinishedTab {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--uiPage);
  container-type: inline-size;

  .tabHeader {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 18px 18px 14px;

    .headline { flex: 1; min-width: 0; }

    .total {
      display: flex;
      align-items: baseline;
      gap: 8px;
      margin: 0;
      color: var(--uiInk);
      font-size: 14px;
      font-weight: 600;

      .totalNumber { font: 600 30px/1 var(--uiMono); letter-spacing: -0.03em; }
      &.clear .totalNumber { display: none; }
    }

    .summary { margin: 6px 0 0; color: var(--uiMuted); font-size: 12px; line-height: 1.5; }
  }

  .strip {
    display: flex;
    gap: 2px;
    height: 26px;
    margin: 0 18px 14px;

    .cell {
      position: relative;
      flex: 1 1 0;
      min-width: 2px;
      padding: 0;
      border: 0;
      border-radius: var(--ui-radius);
      // 与成片页时间轴同一套颜色，同一段在两页看起来一样。
      background: color-mix(in srgb, var(--uiLive) 26%, var(--uiShell));
      transition: background-color var(--uiFast), transform var(--uiBase) var(--uiEase);

      &:not(:disabled) { cursor: pointer; }
      &.must {
        background:
          repeating-linear-gradient(-45deg, color-mix(in srgb, var(--uiBad) 62%, transparent) 0 2px, transparent 2px 6px),
          color-mix(in srgb, var(--uiBad) 26%, var(--uiShell));
      }
      &.decide { background: color-mix(in srgb, var(--uiWarn) 55%, var(--uiShell)); }
      &.hot { transform: scaleY(1.32); }
      &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 2px; }
    }
  }

  .filterBar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0 18px 10px;
    padding: 4px 4px 4px 12px;
    border-radius: var(--uiRadiusPill);
    background: color-mix(in srgb, var(--uiLive) 10%, transparent);
    color: var(--uiLive);
    font-size: 12px;
  }

  .scroll {
    flex: 1;
    min-height: 0;
    padding: 0 18px 28px;
    outline: 0;
    overflow-y: auto;
  }

  .loading {
    display: grid;
    gap: 18px;
    padding-top: 12px;

    i { height: 12px; }
  }

  .allClear {
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 56px 24px 48px;
    text-align: center;

    strong { color: var(--uiInk); font-size: 14px; }
    p { max-width: 42ch; margin: 0; color: var(--uiMuted); font-size: 12px; line-height: 1.6; }
  }

  .group {
    & + .group { margin-top: 18px; }
    &.must .groupCount { color: var(--uiBad); }
    &.decide .groupCount { color: var(--uiWarn); }

    // 组标题钉在顶上：滚到下面也知道是哪一组，「全部保留」一直够得着。
    .groupHeader {
      position: sticky;
      top: 0;
      z-index: 1;
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      min-height: 32px;
      padding: 0;
      border: 0;
      background: var(--uiPage);
      color: var(--uiMuted);
      font: inherit;
      font-size: 12px;
      text-align: start;

      // 展开时与列表的上边线重合；钉住后行从它下面滚过，有一条边。
      &:not([aria-expanded="false"]) { box-shadow: 0 1px 0 var(--uiLine); }

      h4 { flex: none; margin: 0; color: var(--uiInk); font-size: 12px; font-weight: 600; }
      .groupCount { font-family: var(--uiMono); }
      .groupNote { flex: 1; min-width: 0; overflow: hidden; color: var(--uiFaint); text-overflow: ellipsis; white-space: nowrap; }
    }

    button.groupHeader {
      cursor: pointer;

      &:hover h4 { color: var(--uiLive); }
      &:focus-visible { border-radius: var(--ui-radius); outline: 2px solid var(--uiLive); }
    }
  }

  // 宽窗格放得下几列排几列；每行自己做容器，缩略图和按钮按行宽排。
  // 列宽下限高于窄行断点 480px，分出来的每一列都按宽行排。
  .rows {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(540px, 100%), 1fr));
    column-gap: 24px;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--uiLine);
    list-style: none;

    > li { container-type: inline-size; }
  }

  .row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: auto 1fr;
    gap: 8px 14px;
    padding: 14px 10px 12px 0;
    border-bottom: 1px solid var(--uiLine);
    transition: background-color var(--uiFast);

    &.hot { background: color-mix(in srgb, var(--uiLive) 6%, transparent); }
    &:not(:has(> .thumb)) { grid-template-columns: minmax(0, 1fr); }
    &.quiet { padding-block: 10px 6px; }
  }

  .thumb {
    position: relative;
    display: grid;
    grid-row: span 2;
    place-items: center;
    width: clamp(84px, 20cqw, 176px);
    aspect-ratio: 16 / 9;
    padding: 0;
    border: 0;
    border-radius: 6px;
    overflow: hidden;
    background: color-mix(in srgb, var(--uiInk) 7%, transparent);
    color: var(--uiFaint);
    cursor: pointer;

    img { width: 100%; height: 100%; object-fit: cover; transition: scale var(--uiSlow) var(--uiEase); }

    .playMark {
      position: absolute;
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: rgb(8 14 26 / 72%);
      color: #fff;
      opacity: 0;
      scale: 0.8;
      transition: opacity var(--uiFast), scale var(--uiBase) var(--uiEase);
    }

    &:hover img { scale: 1.05; }
    &:hover .playMark,
    &:focus-visible .playMark { opacity: 1; scale: 1; }
    &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 2px; }
  }

  .body { min-width: 0; }

  .lead {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 10px;
    color: var(--uiInk);
    font-size: 13px;

    .seconds { color: var(--uiMuted); font: 12px/1 var(--uiMono); }
  }

  .reason { margin: 4px 0 0; color: var(--el-text-color-regular); font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }

  .more {
    margin: 6px 0 0;
    padding-inline-start: 1.1em;
    color: var(--uiMuted);
    font-size: 12px;
    line-height: 1.7;
  }

  .raw {
    margin-top: 6px;
    color: var(--uiFaint);
    font-size: 11px;
    line-height: 1.6;

    summary { width: fit-content; cursor: pointer; }
    p { margin: 4px 0 0; font-family: var(--uiMono); overflow-wrap: anywhere; }
  }

  // 最后一列：有缩略图时在它右边，没有时就是唯一一列。
  .actions {
    display: flex;
    grid-column: -2;
    flex-wrap: wrap;
    align-items: center;
    align-self: start;
    gap: 4px;

    .el-button { margin: 0; }
    .working { color: var(--uiLive); font-size: 12px; }
  }

  // 「全部原因」放在标题行末：标题行总有空位，不会为它多占一行，展开的就是下面这句。
  .moreToggle {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 0 4px;
    border: 0;
    border-radius: var(--ui-radius);
    background: none;
    color: var(--uiMuted);
    font: inherit;
    font-size: 12px;
    white-space: nowrap;
    cursor: pointer;

    &:hover { color: var(--uiInk); }
    &:focus-visible { outline: 2px solid var(--uiLive); }
  }

  .chevron,
  .moreToggle svg {
    flex: none;
    transition: transform var(--uiBase) var(--uiEase);

    &.open { transform: rotate(180deg); }
  }

  // 窄行：按钮占满整行，四个按钮排得下一行。
  @container (width < 480px) {
    .row { column-gap: 10px; }
    .thumb { grid-row: auto; }
    .actions { grid-column: 1 / -1; }
  }
}
</style>
