<template>
  <section class="unfinishedTab" aria-label="待办">
    <header class="tabHeader">
      <div class="headerText">
        <h3 class="headerTitle">待办（{{ affectingRows.length }} 条）</h3>
        <p class="headerDesc">影响成片、还需要处理或拍板的镜头与环节（含全自动运行中改用保底做法顶上的）。点击任意一条即可切回故事板并定位对应卡片。</p>
      </div>
    </header>

    <transition name="uiSwap" mode="out-in">
      <div v-if="!affectingRows.length && !reminderRows.length" class="emptyBox">
        <icon-circle-check v-if="isAutoProject" class="emptyIcon okIcon" :size="24" aria-hidden="true" />
        <icon-list-check v-else class="emptyIcon" :size="24" aria-hidden="true" />
        <strong class="emptyTitle">{{ isAutoProject ? "当前没有待办" : "该项目还没有待办记录" }}</strong>
        <p class="emptyDesc">
          {{ isAutoProject ? "本次全自动运行的各个环节均已通过，无需保底顶替。" : "使用「全自动」方式运行项目后，需要处理或拍板的镜头都会列在这里。" }}
        </p>
      </div>

      <div v-else ref="listRef" class="listScroll">
        <transition-group v-if="affectingRows.length" name="uiRow" tag="ul" class="sheet">
          <li v-for="group in affectingGroups" :key="group.where" class="uiRow rowGroup">
            <div class="groupInner">
              <h4 class="groupHeader">
                <span>{{ group.where }}</span>
                <span v-if="group.rows.length > 1" class="groupCount">{{ group.rows.length }}</span>
              </h4>
              <transition-group name="uiRow" tag="ul" class="rowList">
                <li v-for="item in group.rows" :key="item.key" class="uiRow todoRow">
                  <div class="rowInner">
                    <button type="button" class="rowMain" :data-locate-where="item.where" @click="locateRow(item.row)">
                      <span class="msgFold" :class="{ long: longKeys.has(item.key), open: openKeys.has(item.key) }">
                        <span :ref="(el) => trackMessage(item.key, el)" class="msgText">{{ item.row.msg_zh || "这一处需要人工复核" }}</span>
                      </span>
                      <span class="rowMeta">
                        <span class="fallbackText">保底：{{ item.row.fallback_zh || "保留当前可用结果" }}</span>
                        <span class="locateLink">在故事板定位 →</span>
                      </span>
                    </button>
                    <button
                      v-if="longKeys.has(item.key)"
                      type="button"
                      class="expandToggle"
                      :class="{ open: openKeys.has(item.key) }"
                      :aria-expanded="openKeys.has(item.key)"
                      :aria-label="openKeys.has(item.key) ? '收起全文' : '展开全文'"
                      :title="openKeys.has(item.key) ? '收起全文' : '展开全文'"
                      @click="toggleMessage(item.key)">
                      <icon-chevron-down :size="15" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              </transition-group>
            </div>
          </li>
        </transition-group>

        <section v-if="reminderRows.length" class="reminderBlock">
          <h4 class="sectionTitle">自动处理与参考件提醒（{{ reminderRows.length }} 条）</h4>
          <transition-group name="uiRow" tag="ul" class="sheet">
            <li v-for="group in reminderGroups" :key="group.where" class="uiRow rowGroup">
              <div class="groupInner">
                <h4 class="groupHeader">
                  <span>{{ group.where }}</span>
                  <span v-if="group.rows.length > 1" class="groupCount">{{ group.rows.length }}</span>
                </h4>
                <transition-group name="uiRow" tag="ul" class="rowList">
                  <li v-for="item in group.rows" :key="item.key" class="uiRow todoRow reminderRow">
                    <div class="rowInner">
                      <button type="button" class="rowMain" @click="locateRow(item.row)">
                        <span class="msgFold" :class="{ long: longKeys.has(item.key), open: openKeys.has(item.key) }">
                          <span :ref="(el) => trackMessage(item.key, el)" class="msgText">{{ item.row.msg_zh || "已自动处理" }}</span>
                        </span>
                        <span class="rowMeta">
                          <span v-if="item.row.fallback_zh" class="fallbackText">处理：{{ item.row.fallback_zh }}</span>
                          <span class="locateLink">在故事板查看 →</span>
                        </span>
                      </button>
                      <button
                        v-if="longKeys.has(item.key)"
                        type="button"
                        class="expandToggle"
                        :class="{ open: openKeys.has(item.key) }"
                        :aria-expanded="openKeys.has(item.key)"
                        :aria-label="openKeys.has(item.key) ? '收起全文' : '展开全文'"
                        :title="openKeys.has(item.key) ? '收起全文' : '展开全文'"
                        @click="toggleMessage(item.key)">
                        <icon-chevron-down :size="15" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                </transition-group>
              </div>
            </li>
          </transition-group>
        </section>
      </div>
    </transition>
  </section>
</template>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, reactive, shallowRef, watch } from "vue";
import { IconChevronDown, IconCircleCheck, IconListCheck } from "@tabler/icons-vue";
import { useStudioRunStore, type UnfinishedRow } from "@/stores/studioRun";

const studioRunStore = useStudioRunStore();
const activateCanvasPanel = inject<(() => Promise<boolean>) | undefined>("activateCanvasPanel", undefined);

const isAutoProject = computed(() => {
  const mode = studioRunStore.runSummary?.runMode;
  return mode === "auto" || mode === "ask";
});
const affectingRows = computed(() => studioRunStore.runSummary?.unfinished?.affecting ?? []);
const reminderRows = computed(() => studioRunStore.runSummary?.unfinished?.reminders ?? []);

type KeyedRow = { key: string; where: string; row: UnfinishedRow };

// Rows grouped under where they are, in first-seen order. Keys come from the row itself (not its index), so a row
// that goes away folds closed alone instead of re-keying every row after it.
function groupRows(rows: UnfinishedRow[], prefix: string): { where: string; rows: KeyedRow[] }[] {
  const groups = new Map<string, KeyedRow[]>();
  const seen = new Map<string, number>();
  for (const row of rows) {
    const where = rowWhere(row);
    const base = [prefix, where, row.callId, row.shot, row.sceneId, row.rule, row.msg_zh].map((part) => part ?? "").join("|");
    const repeat = seen.get(base) ?? 0;
    seen.set(base, repeat + 1);
    const list = groups.get(where) ?? [];
    list.push({ key: repeat ? `${base}#${repeat}` : base, where, row });
    groups.set(where, list);
  }
  return [...groups].map(([where, list]) => ({ where, rows: list }));
}

const affectingGroups = computed(() => groupRows(affectingRows.value, "aff"));
const reminderGroups = computed(() => groupRows(reminderRows.value, "rem"));

// Messages longer than two lines fold at two lines with a toggle; measured again when the list width changes.
const openKeys = reactive(new Set<string>());
const longKeys = shallowRef(new Set<string>());
const messageEls = new Map<string, HTMLElement>();
const listRef = shallowRef<HTMLElement>();
let listObserver: ResizeObserver | undefined;

function trackMessage(key: string, el: unknown) {
  if (el instanceof HTMLElement) messageEls.set(key, el);
  else messageEls.delete(key);
}

function measureMessages() {
  const next = new Set<string>();
  for (const [key, el] of messageEls) {
    if (!el.isConnected) continue;
    const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight) || 21;
    if (el.scrollHeight > lineHeight * 2 + 2) next.add(key);
  }
  const current = longKeys.value;
  if (next.size !== current.size || [...next].some((key) => !current.has(key))) longKeys.value = next;
}

function toggleMessage(key: string) {
  if (openKeys.has(key)) openKeys.delete(key);
  else openKeys.add(key);
}

watch(listRef, (el) => {
  listObserver?.disconnect();
  if (!el || typeof ResizeObserver === "undefined") return;
  listObserver ??= new ResizeObserver(() => measureMessages());
  listObserver.observe(el);
}, { flush: "post" });
watch([affectingGroups, reminderGroups], measureMessages, { flush: "post" });
onBeforeUnmount(() => listObserver?.disconnect());

function rowWhere(row: UnfinishedRow): string {
  if (row.where_zh) return row.where_zh;
  if (row.callId) {
    const idx = studioRunStore.projectCallOrder.indexOf(row.callId);
    if (idx >= 0) return `第 ${idx + 1} 段`;
  }
  if (row.sceneId) return `场景 ${row.sceneId}`;
  if (row.shot) return `镜头 ${row.shot}`;
  return "全片";
}

async function locateRow(row: UnfinishedRow) {
  studioRunStore.setActiveTab("canvas");
  await activateCanvasPanel?.().catch(() => false);
  studioRunStore.locateOnCanvas({
    projectId: studioRunStore.activeProjectId,
    shot: row.shot,
    callId: row.callId,
    sceneId: row.sceneId,
    assetId: row.assetId,
    source: row.source,
    fixLayer: row.fixLayer,
  });
}
</script>

<style scoped lang="scss">
.unfinishedTab {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--uiPage);

  .tabHeader {
    padding: 16px 16px 12px;
    flex-shrink: 0;

    .headerTitle {
      margin: 0 0 4px;
      color: var(--uiInk);
      font-size: 14px;
      font-weight: 600;
    }

    .headerDesc {
      margin: 0;
      max-width: 68ch;
      color: var(--uiMuted);
      font-size: 12px;
      line-height: 1.6;
    }
  }

  // 空状态：一枚淡色图标、一句话、一行说明，留在视线中部略偏上。
  .emptyBox {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 32px 24px 64px;
    text-align: center;

    .emptyIcon {
      margin-bottom: 6px;
      color: var(--uiFaint);
      stroke-width: 1.5;

      &.okIcon {
        color: var(--uiOk);
      }
    }

    .emptyTitle {
      color: var(--uiInk);
      font-size: 14px;
      font-weight: 600;
    }

    .emptyDesc {
      margin: 0;
      max-width: 320px;
      color: var(--uiMuted);
      font-size: 12px;
      line-height: 1.6;
    }
  }

  .listScroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 4px 16px 24px;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .sectionTitle {
    margin: 0 0 8px;
    padding-inline: 2px;
    color: var(--uiMuted);
    font-size: 12px;
    font-weight: 550;
  }

  // 一整张内卡：按位置分组，组与组、行与行之间只有一条细线。
  .sheet {
    margin: 0;
    padding: 0;
    list-style: none;
    border-radius: var(--uiRadiusCard);
    background: var(--uiCard);
    box-shadow: var(--uiShadow), 0 0 0 1px var(--uiLine);
    overflow: clip;
  }

  .rowGroup {
    > .groupInner {
      position: relative;
    }

    & + .rowGroup > .groupInner::before {
      content: "";
      position: absolute;
      inset: 0 0 auto;
      height: 1px;
      background: var(--uiLine);
    }

    .groupHeader {
      display: flex;
      align-items: baseline;
      gap: 6px;
      margin: 0;
      padding: 12px 14px 2px;
      color: var(--uiMuted);
      font-size: 12px;
      font-weight: 550;

      .groupCount {
        color: var(--uiFaint);
        font-family: var(--uiMono);
        font-size: 11px;
        font-weight: 400;
        font-variant-numeric: tabular-nums;
      }
    }

    .rowList {
      margin: 0;
      padding: 0 0 4px;
      list-style: none;
    }
  }

  .todoRow {
    & + .todoRow > .rowInner::before {
      content: "";
      position: absolute;
      inset: 0 0 auto;
      inset-inline-start: 14px;
      height: 1px;
      background: var(--uiLine);
    }

    .rowInner {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: start;
      transition: background-color var(--uiFast);

      &:hover {
        background: color-mix(in srgb, var(--uiInk) 4%, transparent);
      }
    }

    .rowMain {
      display: grid;
      gap: 4px;
      min-width: 0;
      padding: 10px 14px;
      border: 0;
      border-radius: var(--ui-radius);
      background: transparent;
      color: var(--uiInk);
      font: inherit;
      text-align: start;
      cursor: pointer;

      &:focus-visible {
        outline: 2px solid var(--uiLive);
        outline-offset: -2px;
      }
    }

    .rowMeta {
      display: flex;
      align-items: baseline;
      gap: 12px;
      min-width: 0;
      font-size: 12px;

      .fallbackText {
        min-width: 0;
        color: var(--uiMuted);
      }

      // 悬停或聚焦时才浮现；触屏没有悬停，常显。
      .locateLink {
        margin-inline-start: auto;
        flex-shrink: 0;
        color: var(--uiLive);
        font-weight: 550;
        white-space: nowrap;
        opacity: 0;
        transition: opacity var(--uiFast);

        @media (hover: none) {
          opacity: 1;
        }
      }
    }

    .rowInner:hover .locateLink,
    .rowInner:focus-within .locateLink {
      opacity: 1;
    }

    // 说明最多两行；更长的折在两行处（末尾淡出），展开时按 grid 行高缓缓打开，不改动排版之外的东西。
    .msgFold {
      display: grid;
      grid-template-rows: auto;
      font-size: 13px;
      line-height: 1.6;

      .msgText {
        min-height: 0;
        overflow: hidden;
        word-break: break-word;
      }

      &.long {
        grid-template-rows: minmax(3.2em, 0fr);
        transition: grid-template-rows var(--uiSlow) var(--uiEase);

        &.open {
          grid-template-rows: minmax(3.2em, 1fr);
        }

        &:not(.open) .msgText {
          mask:
            linear-gradient(#000 0 0) 0 0 / 100% 1.6em no-repeat,
            linear-gradient(to right, #000 calc(100% - 4em), transparent) 0 1.6em / 100% 1.6em no-repeat;

          &:dir(rtl) {
            mask:
              linear-gradient(#000 0 0) 0 0 / 100% 1.6em no-repeat,
              linear-gradient(to left, #000 calc(100% - 4em), transparent) 0 1.6em / 100% 1.6em no-repeat;
          }
        }
      }
    }

    .expandToggle {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      margin: 7px 0 0;
      margin-inline-end: 8px;
      padding: 0;
      border: 0;
      border-radius: var(--ui-radius);
      background: transparent;
      color: var(--uiFaint);
      cursor: pointer;
      transition: background-color var(--uiFast), color var(--uiFast), transform var(--uiFast) var(--uiEase);

      svg {
        stroke-width: 1.75;
        transition: transform var(--uiBase) var(--uiEase);
      }

      &.open svg {
        transform: rotate(180deg);
      }

      &:hover {
        background: color-mix(in srgb, var(--uiInk) 6%, transparent);
        color: var(--uiInk);
      }

      &:active {
        transform: scale(0.97);
      }

      &:focus-visible {
        outline: 2px solid var(--uiLive);
        outline-offset: -2px;
      }
    }

    &.reminderRow .msgText {
      color: var(--el-text-color-regular);
    }
  }
}
</style>
