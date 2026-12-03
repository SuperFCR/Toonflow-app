<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" type="primary" @click.stop="openEditor">✏️ 编辑剧本 / 重跑 01</el-button>
        <el-button v-if="info.pausedAt02a" size="small" type="success" :loading="busy" @click.stop="release02a">
          ✅ 放行 02A
        </el-button>
      </div>
    </template>

    <div class="c2dScriptCard">
      <div class="badgeRow">
        <el-tag size="small" type="primary" effect="dark">{{ channelLabel }}</el-tag>
        <el-tag size="small" :type="info.canonAuditOk !== false ? 'success' : 'warning'">
          {{ info.canonAuditOk !== false ? "G1 门禁 PASS" : "G1 待复核" }}
        </el-tag>
        <el-tag v-if="info.aspectRatio" size="small" type="info">{{ info.aspectRatio }}</el-tag>
        <el-tag v-if="info.pausedAt02a" size="small" type="warning" effect="dark">⏸ 停在 02A</el-tag>
      </div>

      <div class="statsGrid">
        <div class="statItem">
          <span class="statVal">{{ info.linesCount ?? 0 }}</span>
          <span class="statKey">总行数 ({{ info.dialogueCount ?? 0 }} 对白)</span>
        </div>
        <div class="statItem">
          <span class="statVal">{{ info.charactersCount ?? 0 }}</span>
          <span class="statKey">出镜角色</span>
        </div>
        <div class="statItem">
          <span class="statVal">{{ info.voiceOnlyCount ?? 0 }}</span>
          <span class="statKey">画外音 voice_only</span>
        </div>
        <div class="statItem">
          <span class="statVal">{{ info.scenesCount ?? 0 }} / {{ info.propsCount ?? 0 }}</span>
          <span class="statKey">场景 / 道具</span>
        </div>
      </div>

      <div class="excerptBox nowheel">{{ info.sourceExcerpt || "暂无剧本摘要" }}</div>

      <div class="actionRow nodrag nopan" @pointerdown.stop>
        <el-button size="small" text type="primary" @click.stop="openEditor">✏️ 编辑剧本</el-button>
        <el-button v-if="info.pausedAt02a" size="small" type="success" :loading="busy" @click.stop="release02a">放行 02A</el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="dialogVisible" title="Stage 01 剧本编辑与三通道重跑（自动保护 02A 已锁资产）" width="640px" appendToBody>
    <div class="editorBody">
      <div class="editorRow">
        <span>剧目名称</span>
        <el-input v-model="draftTitle" placeholder="输入项目标题" />
      </div>
      <div class="editorRow">
        <span>重跑后停在 02A 审卡 (`--pause-at-02a`)</span>
        <el-switch v-model="draftPause02a" />
      </div>
      <el-input
        v-model="draftText"
        type="textarea"
        :rows="12"
        placeholder="粘贴创意 (Ch1) / 小说章节 (Ch2) / 成品剧本 (Ch3，原台词 100% 逐字守恒)" />
    </div>
    <template #footer>
      <el-button @click="dialogVisible = false">取消</el-button>
      <el-button type="primary" :loading="busy" @click="submitRerun">保存并重跑 Stage 01</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { IconScript } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInput, ElMessage, ElSwitch, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dPost, emitC2dRefresh, getC2dExecutionMode } from "@toonflow/node-shared/c2dClient";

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
  canonAuditOk?: boolean;
  pausedAt02a?: boolean;
  sourceExcerpt?: string;
  sourceText?: string;
};

defineOptions({
  inheritAttrs: false,
  icon: IconScript,
  handles: [
    { id: "scriptOut", type: "source", dataType: "*", label: "剧本与建档输出" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps, outputs } = useNode({ label: "01 剧本建档" });
const info = computed<ScriptData>(() => ((node.data as { c2d?: ScriptData }).c2d ?? {}));
const channelLabel = computed(() => {
  const ch = info.value.channel || "";
  if (ch === "idea" || ch.includes("Ch1")) return "Ch1 创意扩写";
  if (ch === "script" || ch.includes("Ch3")) return "Ch3 剧本守恒";
  return "Ch2 文学改编";
});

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
const draftPause02a = ref(true);
const busy = ref(false);

function openEditor() {
  draftTitle.value = info.value.title || "";
  draftText.value = info.value.sourceText || info.value.sourceExcerpt || "";
  draftPause02a.value = info.value.pausedAt02a ?? true;
  dialogVisible.value = true;
}

async function submitRerun() {
  if (!info.value.projectId) return;
  busy.value = true;
  try {
    await c2dPost("runStage", {
      projectId: info.value.projectId,
      stage: "01",
      title: draftTitle.value,
      scriptText: draftText.value,
      aspectRatio: info.value.aspectRatio || "16:9",
      pauseAt02a: draftPause02a.value,
      executionMode: getC2dExecutionMode(),
      forceOverwrite: true,
    });
    ElMessage.success("已触发 Stage 01 重跑（已自动备份并保护 02A 锁定资产）");
    dialogVisible.value = false;
    emitC2dRefresh(info.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "重跑失败");
  } finally {
    busy.value = false;
  }
}

async function release02a() {
  if (!info.value.projectId) return;
  busy.value = true;
  try {
    await c2dPost("approve02a", { projectId: info.value.projectId });
    ElMessage.success("已解除 02A 暂停门禁，可继续运行下游阶段");
    emitC2dRefresh(info.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "放行失败");
  } finally {
    busy.value = false;
  }
}

nodeTools.register({
  name: "rerunStage01",
  description: "修改此项目的剧本内容并重跑 Stage 01（不会覆盖 02A 已锁定资产）",
  parameters: z.strictObject({
    scriptText: z.string().min(1),
    pauseAt02a: z.boolean().optional(),
  }),
  async execute({ scriptText, pauseAt02a }) {
    if (!info.value.projectId) throw new Error("缺少 projectId");
    const res = await c2dPost("runStage", {
      projectId: info.value.projectId,
      stage: "01",
      scriptText,
      pauseAt02a: pauseAt02a ?? true,
      executionMode: getC2dExecutionMode(),
      forceOverwrite: true,
    });
    emitC2dRefresh(info.value.projectId);
    return res;
  },
});
</script>

<style lang="scss" scoped>
.c2dTopToolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--el-bg-color-overlay) 96%, transparent);
  border: 1px solid var(--el-border-color-light);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16);
}

.c2dScriptCard {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  word-break: break-word;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 4px 2px;

  .badgeRow {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .statsGrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;

    .statItem {
      padding: 5px 8px;
      border-radius: 6px;
      background: var(--el-fill-color-light);
      display: flex;
      flex-direction: column;
      min-width: 0;

      .statVal {
        font-size: 13px;
        font-weight: 600;
        color: var(--el-text-color-primary);
      }

      .statKey {
        font-size: 11px;
        color: var(--el-text-color-secondary);
      }
    }
  }

  .excerptBox {
    max-height: 104px;
    overflow-y: auto;
    padding: 7px 8px;
    border-radius: 6px;
    background: var(--el-fill-color-lighter);
    font-size: 12px;
    line-height: 1.45;
    white-space: pre-wrap;
    color: var(--el-text-color-regular);
  }

  .actionRow {
    display: flex;
    gap: 6px;
    justify-content: flex-end;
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
    font-size: 13px;
  }
}
</style>
