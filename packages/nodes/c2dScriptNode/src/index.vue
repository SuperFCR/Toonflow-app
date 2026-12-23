<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" text :icon="IconPencil" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="openEditor">编辑原文</el-button>
      </div>
    </template>

    <div class="c2dScriptCard">
      <div class="badgeRow">
        <span class="facts">
          <span>{{ channelLabel }}</span>
          <span v-if="info.aspectRatio" class="ratio">{{ info.aspectRatio }}</span>
        </span>
        <span class="states">
          <ui-pill :text="canonAudit.text" :tone="canonAudit.tone" :title="canonAudit.tip" />
          <transition name="uiRise">
            <ui-pill v-if="info.scriptPending" text="已修改 · 待生效" tone="warn" title="原文已保存，重新生成剧本后生效" />
          </transition>
        </span>
      </div>

      <div v-if="info.linesCount || !info.sourceText" class="statsGrid">
        <div class="statItem">
          <ui-number class="statVal" :value="info.linesCount ?? 0" />
          <span class="statKey">总行数（对白 {{ info.dialogueCount ?? 0 }} 行）</span>
        </div>
        <div class="statItem">
          <ui-number class="statVal" :value="info.charactersCount ?? 0" />
          <span class="statKey">出镜角色</span>
        </div>
        <div class="statItem">
          <ui-number class="statVal" :value="info.voiceOnlyCount ?? 0" />
          <span class="statKey">{{ voiceOnlyLabel }}</span>
        </div>
        <div class="statItem">
          <span class="statVal"><ui-number :value="info.scenesCount ?? 0" /> / <ui-number :value="info.propsCount ?? 0" /></span>
          <span class="statKey">场景 / 道具</span>
        </div>
      </div>

      <div v-if="arcSummary" class="arcSummary" :title="arcSummary">
        <strong>{{ arcLabel[c2dLang] }}</strong> {{ arcSummary }}
      </div>
      <div v-if="screenplay.length" class="excerptBox nowheel nodrag">
        <p v-for="(line, i) in screenplay" :key="i" :class="{ scene: line.type === 'STAGE' }">
          <strong v-if="line.speaker">{{ line.speaker }} · </strong>{{ line.text }}
        </p>
      </div>
      <div v-else-if="!info.sourceText && info.sourceExcerpt" class="excerptBox nowheel">{{ info.sourceExcerpt }}</div>

      <div class="actionRow nodrag nopan" @pointerdown.stop>
        <el-button v-if="screenplay.length" size="small" text @click.stop="reading = 'script'">
          {{ c2dLang === "en" ? "View screenplay" : "查看剧本" }}
        </el-button>
        <el-button v-if="info.sourceText" size="small" text @click.stop="reading = 'source'">
          {{ c2dLang === "en" ? "View source" : "查看原文" }}
        </el-button>
        <el-button class="uiInkButton mainAction" size="small" :disabled="readOnly" :title="readOnly ? c2dReadOnlyTip : ''" @click.stop="openEditor">编辑原文</el-button>
      </div>
      <span v-if="readOnly" class="readOnlyText">{{ c2dReadOnlyTip }}</span>
    </div>
  </nodeSkeleton>

  <el-dialog :modelValue="!!reading" :title="readerTitle" width="min(740px, 92vw)" appendToBody destroyOnClose @close="reading = null">
    <div v-if="reading === 'source'" class="sourceReader nowheel nodrag nopan" tabindex="0">{{ info.sourceText }}</div>
    <div v-else class="sourceReader screenplay nowheel nodrag nopan" tabindex="0">
      <template v-for="(line, index) in screenplay" :key="index">
        <h3 v-if="line.sceneId && screenplay[index - 1]?.sceneId !== line.sceneId">{{ sceneLabel(line.sceneId) }}</h3>
        <p :class="{ dialogue: line.speaker, scene: line.type === 'STAGE' }">
          <strong v-if="line.speaker">{{ line.speaker }}</strong>
          <em v-if="line.action">（{{ line.action }}）</em>{{ line.text }}
        </p>
      </template>
    </div>
  </el-dialog>
  <el-dialog v-model="dialogVisible" title="编辑原文" width="640px" appendToBody>
    <div class="editorBody">
      <p class="editorNote">保存原文后，可选择重新生成剧本。确认估价前不会开始制作。</p>
      <div class="editorRow">
        <span>项目名称</span>
        <el-input v-model="draftTitle" placeholder="输入项目名称" :maxlength="120" showWordLimit />
      </div>
      <el-input
        v-model="draftText"
        type="textarea"
        :rows="12"
        placeholder="可粘贴创意梗概、小说章节或完整剧本；完整剧本的对白将原样保留。" />
      <div v-if="readOnly" class="readOnlyText">{{ c2dReadOnlyTip }}</div>
    </div>
    <template #footer>
      <el-button @click="dialogVisible = false">取消</el-button>
      <el-button class="uiInkButton" :loading="busy" :disabled="readOnly || !draftText.trim()" @click="submitSave">保存原文</el-button>
    </template>
  </el-dialog>
  <c2dSpendConfirm ref="spendConfirm" />
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watchEffect } from "vue";
import { IconPencil, IconScript } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInput, ElMessage } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@code2verse/nodes-scaffold/runtime";
import {
  c2dErrorText,
  c2dPost,
  c2dReadOnlyTip,
  emitC2dOpenRunDialog,
  emitC2dRefresh,
  isProjectRunningError,
  useC2dRunState,
} from "@code2verse/node-shared/c2dClient";
import c2dSpendConfirm from "@code2verse/node-shared/c2dSpendConfirm";
import UiNumber from "@code2verse/node-shared/uiNumber";
import UiPill from "@code2verse/node-shared/uiPill";
import { c2dLang } from "@code2verse/node-shared/c2dLang";
import { enumLabel, sceneLabel } from "@code2verse/node-shared/c2dLabels";

type ScriptData = {
  projectId?: string;
  title?: string;
  channel?: string;
  aspectRatio?: string;
  linesCount?: number;
  dialogueCount?: number;
  charactersCount?: number;
  voiceOnlyCount?: number;
  scenesCount?: number;
  propsCount?: number;
  /** null or missing: the canon audit has not run. */
  canonAuditOk?: boolean | null;
  episodeSpine?: { arc_summary?: string } | null;
  screenplay?: { sceneId?: string; type: string; text: string; speaker?: string; action?: string }[];
  sourceExcerpt?: string;
  sourceText?: string;
  /** D7: a saved text waits for 「从 01 剧本开始重跑」 (graph stage01.scriptPending). */
  scriptPending?: boolean;
};

defineOptions({
  inheritAttrs: false,
  icon: IconScript,
  handles: [
    { id: "scriptOut", type: "source", dataType: "*", label: "剧本（交给资产卡和分镜卡）" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps, outputs } = useNode({ label: "剧本" });
const info = computed<ScriptData>(() => ((node.data as { c2d?: ScriptData }).c2d ?? {}));
const screenplay = computed(() => info.value.screenplay ?? []);
const reading = ref<"source" | "script" | null>(null);
const readerTitle = computed(() => {
  if (reading.value === "script") return info.value.title || (c2dLang.value === "en" ? "Screenplay" : "剧本");
  const count = Array.from(info.value.sourceText || "").length.toLocaleString();
  return c2dLang.value === "en" ? `Source · ${count} characters` : `原文 · 共 ${count} 个字符`;
});
const arcLabel = { zh: "全片弧线", en: "Story arc" };
const arcSummary = computed(() => info.value.episodeSpine?.arc_summary?.trim());
const channelLabel = computed(() => {
  const ch = info.value.channel || "";
  if (ch === "idea" || ch.includes("Ch1")) return "从创意扩写";
  if (ch === "script" || ch.includes("Ch3")) return "成品剧本（台词一字不改）";
  return "小说改编";
});
// 原著核对 (G1 canon audit): true = passed, false = needs a re-check, missing / null = it has not run.
const canonAudit = computed(() => {
  const ok = info.value.canonAuditOk;
  if (ok === true) return { tone: "ok" as const, text: "原著核对通过", tip: "剧本已经和原著核对过，没有发现问题" };
  if (ok === false) return { tone: "warn" as const, text: "原著核对待复查", tip: "和原著核对时发现了要再看一遍的地方" };
  return { tone: "plain" as const, text: "未做原著核对", tip: "该项目暂无原著核对记录" };
});
const voiceOnlyLabel = computed(() => enumLabel("audioMode", "voice_only"));

watchEffect(() => {
  const st = typeof node.style === "object" && node.style ? (node.style as Record<string, unknown>) : {};
  if (!st.width) node.style = { ...st, width: "352px" };
});

watchEffect(() => {
  const nextVal = JSON.stringify({
    projectId: info.value.projectId,
    title: info.value.title,
    channel: info.value.channel,
    linesCount: info.value.linesCount ?? 0,
    scenesCount: info.value.scenesCount ?? 0,
  });
  if (outputs.value.scriptOut?.value !== nextVal) {
    outputs.value = { ...outputs.value, scriptOut: { dataType: "STRING", value: nextVal } };
  }
});

const dialogVisible = ref(false);
const draftTitle = ref("");
const draftText = ref("");
const busy = ref(false);
// D7: read-only while the project runs; running from the script goes through the one run dialog and its estimate.
const { readOnly } = useC2dRunState(() => info.value.projectId);
const spendConfirm = useTemplateRef<InstanceType<typeof c2dSpendConfirm>>("spendConfirm");

function openEditor() {
  if (readOnly.value) return;
  draftTitle.value = info.value.title || "";
  draftText.value = info.value.sourceText || info.value.sourceExcerpt || "";
  dialogVisible.value = true;
}

async function saveScript(projectId: string, scriptText: string, title?: string, signal?: AbortSignal) {
  const outcome = await spendConfirm.value?.runChange(
    { projectId, scriptText, ...(title?.trim() ? { title: title.trim() } : {}) },
    () => !readOnly.value && projectId === info.value.projectId, signal,
  );
  return outcome?.ok;
}

async function submitSave() {
  const projectId = info.value.projectId;
  if (!projectId || readOnly.value || !draftText.value.trim()) return;
  busy.value = true;
  try {
    if (!await saveScript(projectId, draftText.value, draftTitle.value)) return;
    ElMessage.success("剧本已保存。请在弹窗中选择制作方式，确认后才会开始执行。");
    dialogVisible.value = false;
    emitC2dRefresh(projectId);
    emitC2dOpenRunDialog({ projectId, fromStage: "upstream_01" });
  } catch (err) {
    ElMessage.error(isProjectRunningError(err) ? c2dReadOnlyTip : c2dErrorText(err, "保存剧本失败"));
  } finally {
    busy.value = false;
  }
}

nodeTools.register({
  name: "rerunFromScript",
  description:
    "保存此项目的剧本（免费），然后从剧本开始重跑：full=一键出片（一路到成片），previs=先出预演（停在白模，不拍视频）。"
    + "若影响已拍视频，保存前先请用户确认；取消则不保存。保存后另行估价并确认运行。项目运行中（只读）时会拒绝。",
  parameters: z.strictObject({
    scriptText: z.string().min(1),
    title: z.string().max(120).optional(), // same cap as the saveScript route and the sidecar (TITLE_MAX_CHARS)
    target: z.enum(["full", "previs"]),
  }),
  async execute({ scriptText, title, target }, { signal }) {
    const projectId = info.value.projectId;
    if (!projectId) throw new Error("找不到这个作品的信息，请刷新后再试");
    if (readOnly.value) throw new Error(c2dReadOnlyTip);
    if (!spendConfirm.value) throw new Error("确认窗口没有就绪，没有保存也没有运行");
    if (!await saveScript(projectId, scriptText, title, signal)) {
      return { saved: false, started: false, message: "没有保存剧本，也没有开始制作。" };
    }
    emitC2dRefresh(projectId);
    const outcome = await spendConfirm.value.run({
      title: target === "full" ? "确认一键出片（从剧本开始重新生成）" : "确认先出预演（从剧本开始重新生成）",
      actionLabel: target === "full" ? "一键出片" : "先出预演",
      request: { projectId, kind: "run", target, fromStage: "upstream_01" },
      lines: ["剧本已保存。这次从「剧本」开始重新生成，后面的阶段都按新剧本重做；已经花掉的钱不会退。"],
      signal,
      exec: estimateToken => c2dPost<{ ok?: boolean; job?: unknown }>("runStart", {
        projectId,
        target,
        fromStage: "upstream_01",
        confirmSpend: true,
        estimateToken,
      }),
    });
    if (!outcome.ok) return { saved: true, started: false, message: "剧本已保存；用户没有确认，没有开始运行，也没有花钱。" };
    emitC2dRefresh(projectId);
    return { saved: true, started: true, result: outcome.result };
  },
});
</script>

<style lang="scss" scoped>
.c2dTopToolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--uiLine);
  border-radius: var(--uiRadiusPill);
  background: var(--uiCard);
  box-shadow: var(--uiShadowFloat);

  .el-button {
    --el-button-text-color: var(--el-text-color-regular);
    height: 28px;
    padding-inline: 10px;
    border-radius: var(--uiRadiusPill);
    font-weight: 550;

    &:not(.is-disabled):hover { --el-button-text-color: var(--uiInk); }
  }
}

/* 剧本卡：事实用次要色排成一行，状态用胶囊；数字等宽对齐；梗概可读；操作安静，只有一个主按钮。 */
.c2dScriptCard {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 4px;
  overflow-x: hidden;
  overflow-wrap: anywhere;

  .badgeRow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;

    .facts {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 10px;
      min-width: 0;
      color: var(--uiMuted);
      font-size: 12px;
      line-height: 22px;

      .ratio {
        font-family: var(--uiMono);
        font-variant-numeric: tabular-nums;
      }
    }

    .states {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }
  }

  .statsGrid {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px 12px;
    padding-top: 12px;
    border-top: 1px solid var(--uiLine);

    .statItem {
      display: flex;
      flex: none;
      flex-direction: column;
      gap: 2px;
      min-width: 0;

      .statVal {
        color: var(--uiInk);
        font-family: var(--uiMono);
        font-size: 16px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        line-height: 22px;
      }

      .statKey {
        color: var(--uiMuted);
        font-size: 11px;
        line-height: 16px;
        white-space: nowrap;
      }
    }
  }

  .arcSummary {
    display: -webkit-box;
    overflow: hidden;
    color: var(--el-text-color-regular);
    font-size: 13px;
    line-height: 1.6;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;

    strong {
      margin-inline-end: 4px;
      color: var(--uiMuted);
      font-size: 12px;
      font-weight: 550;
    }
  }

  .excerptBox {
    max-height: 112px;
    overflow-y: auto;
    padding: 8px 10px;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--uiInk) 3.5%, transparent);
    color: var(--el-text-color-regular);
    font-size: 12px;
    line-height: 1.6;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    user-select: text;

    p { margin: 0 0 4px; }
    .scene { color: var(--uiInk); font-weight: 600; }
    strong { color: var(--uiInk); font-weight: 550; }
  }

  .actionRow {
    display: flex;
    align-items: center;
    gap: 4px;

    .el-button {
      margin: 0;
      height: 28px;
      padding-inline: 10px;
      border-radius: var(--uiRadiusPill);
    }

    .el-button.is-text {
      --el-button-text-color: var(--uiMuted);

      &:not(.is-disabled):hover { --el-button-text-color: var(--uiInk); }
    }

    .mainAction { margin-inline-start: auto; padding-inline: 14px; }
  }

  .readOnlyText {
    margin-top: -6px;
    color: var(--uiWarn);
    font-size: 12px;
    text-align: end;
  }
}

.sourceReader {
  max-height: 65vh;
  overflow-y: auto;
  padding: 0 12px 12px;
  color: var(--uiInk);
  font-size: 15px;
  line-height: 1.9;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  user-select: text;

  &:focus-visible { outline: 2px solid var(--uiLive); outline-offset: 2px; border-radius: var(--ui-radius); }

  &.screenplay {
    white-space: normal;

    h3 {
      margin: 24px 0 4px;
      color: var(--uiMuted);
      font-size: 13px;
      font-weight: 600;
      line-height: 20px;

      &:first-child { margin-top: 0; }
    }

    p { margin: 0 0 10px; white-space: pre-line; }
    .scene { font-weight: 600; }

    .dialogue {
      margin-inline-start: 6%;
      padding-inline-start: 12px;
      border-inline-start: 2px solid var(--uiLine);

      strong { display: block; color: var(--uiInk); font-size: 13px; font-weight: 600; }
      em { color: var(--uiMuted); }
    }
  }
}

.editorBody {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .editorRow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    color: var(--el-text-color-regular);
    font-size: 13px;
    font-weight: 550;
    white-space: nowrap;
  }

  .editorNote {
    margin: 0;
    color: var(--uiMuted);
    font-size: 12px;
    line-height: 1.6;
  }

  .readOnlyText {
    color: var(--uiWarn);
    font-size: 12px;
  }
}
</style>
