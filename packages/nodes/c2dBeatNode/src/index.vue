<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true" :topVisible="Boolean(node.selected) && !busy" topWidth="max-content">
    <template #top>
      <div class="c2dTopToolbar nodrag nopan" @pointerdown.stop @mousedown.stop @dblclick.stop>
        <el-button size="small" type="primary" @click.stop="openEdit">✏️ 微调</el-button>
        <el-button size="small" @click.stop="openAnimatic">▶ 预演连播</el-button>
        <el-button size="small" @click.stop="highlightUpstream">🔗 血缘高亮</el-button>
      </div>
    </template>

    <div class="c2dBeatCard">
      <div class="badgeRow">
        <el-tag size="small" type="primary">{{ beat.shotSize }} · {{ beat.cameraMotion }}</el-tag>
        <el-tag size="small" type="info">{{ beat.controlLevel || "L2" }}</el-tag>
        <el-tag v-if="beat.cameraYawDeg" size="small" type="info">🧭 {{ beat.cameraYawDeg }}°</el-tag>
        <el-tag v-if="(beat.audioHandleSec ?? 0) > 0" size="small" type="success">
          L-cut +{{ beat.audioHandleSec }}s
        </el-tag>
        <el-tag v-if="beat.onerTag" size="small" type="warning">🔗 {{ beat.onerTag }}</el-tag>
        <el-tag v-if="beat.masterAudioSync" size="small" type="danger">🎵 锁拍</el-tag>
      </div>

      <video
        v-if="beat.draftMediaUrl && beat.draftMediaUrl.includes('.mp4')"
        :src="beat.draftMediaUrl"
        controls
        preload="metadata"
        class="draftMedia nodrag nopan"
        @pointerdown.stop />
      <img v-else-if="beat.draftMediaUrl" :src="beat.draftMediaUrl" class="draftMedia" />

      <div v-if="beat.cameraPerspective || beat.secondaryMotion" class="goalText">{{ beat.cameraPerspective }} · {{ beat.secondaryMotion }}</div>
      <div v-if="beat.masterAudioBinding?.track_id" class="goalText">母带 {{ beat.masterAudioBinding.track_id }} [{{ beat.masterAudioBinding.audio_t0 }}–{{ beat.masterAudioBinding.audio_t1 }}] {{ beat.masterAudioBinding.lyric_excerpt }}</div>
      <div v-if="beat.transitionFromPrev?.cut_motivation" class="goalText">{{ beat.cutTransition }} · {{ beat.transitionFromPrev.cut_motivation }}</div>
      <div class="goalText">{{ beat.goal || "分镜叙事意图" }}</div>

      <div class="footerRow">
        <span class="metaText">{{ beat.sceneId }} · {{ beat.durationSec }}s</span>
        <div class="footerBtns nodrag nopan" @pointerdown.stop>
          <el-button size="small" text @click.stop="highlightUpstream">🔗 血缘</el-button>
          <el-button size="small" type="primary" plain @click.stop="openEdit">微调</el-button>
        </div>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="editVisible" :title="`微调 02B/03 分镜 · ${beat.shotId}`" width="500px" appendToBody>
    <div class="formGrid">
      <label>景别 (shotSize)</label>
      <el-select v-model="form.shotSize">
        <el-option v-for="s in ['wide', 'full', 'medium', 'ECU', 'CU', 'MCU', 'MS', 'MLS', 'WS', 'EWS', 'OTS', 'POV']" :key="s" :label="s" :value="s" />
      </el-select>
      <label>运镜 (cameraMotion)</label>
      <el-input v-model="form.cameraMotion" />
      <label>控制级 (L1–L4)</label>
      <el-select v-model="form.controlLevel">
        <el-option v-for="lv in ['L1', 'L2', 'L3', 'L4']" :key="lv" :label="lv" :value="lv" />
      </el-select>
      <label>机位朝向 Yaw (°)</label>
      <el-input-number v-model="form.cameraYawDeg" :min="-180" :max="180" :step="5" />
      <label>时长 (秒, 含手柄需 &lt;= 15s)</label>
      <el-input-number v-model="form.durationSec" :min="0.5" :max="15" :step="0.5" />
      <label>L/J-cut 声轨手柄 (秒)</label>
      <el-input-number v-model="form.audioHandleSec" :min="0" :max="5" :step="0.2" />
      <label>镜头叙事描述</label>
      <el-input v-model="form.goal" type="textarea" :rows="3" />
    </div>
    <template #footer>
      <el-button @click="editVisible = false">取消</el-button>
      <el-button type="primary" :loading="busy" @click="savePatch">保存并标记受影响下游</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch, watchEffect } from "vue";
import { useVueFlow } from "@vue-flow/core";
import { IconCamera } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInput, ElInputNumber, ElMessage, ElOption, ElSelect, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dPost, emitC2dRefresh } from "@toonflow/node-shared/c2dClient";

type BeatData = {
  cameraPerspective?: string;
  secondaryMotion?: string;
  cutTransition?: string;
  masterAudioBinding?: { track_id?: string; audio_t0?: number; audio_t1?: number; lyric_excerpt?: string };
  transitionFromPrev?: { cut_motivation?: string };
  propStateVersions?: Record<string, string>;
  projectId?: string;
  shotId?: string;
  sceneId?: string;
  goal?: string;
  shotSize?: string;
  cameraMotion?: string;
  cameraYawDeg?: number;
  durationSec?: number;
  audioHandleSec?: number;
  controlLevel?: string;
  onerTag?: string;
  masterAudioSync?: boolean;
  draftMediaUrl?: string | null;
  upstreamCardIds?: string[];
};

defineOptions({
  inheritAttrs: false,
  icon: IconCamera,
  handles: [
    { id: "assetIn", type: "target", dataType: "*", label: "02A 资产引用" },
    { id: "beatOut", type: "source", dataType: "*", label: "04 视频调用输入" },
  ] satisfies NodeHandle[],
});

const { id: currentNodeId, node, nodeProps, outputs } = useNode({ label: "02B 分镜卡" });
const flow = useVueFlow();
const localPatch = ref<Partial<BeatData>>({});
watch(() => (node.data as { c2d?: BeatData }).c2d, () => {
  localPatch.value = {};
});
const beat = computed<BeatData>(() => ({ ...((node.data as { c2d?: BeatData }).c2d ?? {}), ...localPatch.value }));

watchEffect(() => {
  const st = typeof node.style === "object" && node.style ? (node.style as Record<string, unknown>) : {};
  if (!st.width) node.style = { ...st, width: "320px" };
});

watchEffect(() => {
  const nextVal = JSON.stringify({
    shotId: beat.value.shotId,
    sceneId: beat.value.sceneId,
    shotSize: beat.value.shotSize,
    cameraMotion: beat.value.cameraMotion,
    cameraYawDeg: beat.value.cameraYawDeg ?? 0,
    durationSec: beat.value.durationSec,
    controlLevel: beat.value.controlLevel,
    goal: beat.value.goal,
  });
  if (outputs.value.beatOut?.value !== nextVal) {
    outputs.value = { ...outputs.value, beatOut: { dataType: "STRING", value: nextVal } };
  }
});

const editVisible = ref(false);
const busy = ref(false);
const form = reactive({
  shotSize: "MS",
  cameraMotion: "static",
  controlLevel: "L2",
  cameraYawDeg: 0,
  durationSec: 4.0,
  audioHandleSec: 0.0,
  goal: "",
});

function openEdit() {
  form.shotSize = beat.value.shotSize || "MS";
  form.cameraMotion = beat.value.cameraMotion || "static";
  form.controlLevel = beat.value.controlLevel || "L2";
  form.cameraYawDeg = beat.value.cameraYawDeg ?? 0;
  form.durationSec = beat.value.durationSec ?? 4.0;
  form.audioHandleSec = beat.value.audioHandleSec ?? 0.0;
  form.goal = beat.value.goal || "";
  editVisible.value = true;
}

function openAnimatic() {
  window.dispatchEvent(new CustomEvent("c2dOpenAnimatic", { detail: { shotId: beat.value.shotId } }));
}

function highlightUpstream() {
  const wantedIds = new Set<string>([
    currentNodeId,
    "c2d_script_01",
    ...(beat.value.upstreamCardIds ?? []).map(c => `c2d_02a_${c}`),
  ]);
  const matchedIds: string[] = [];
  for (const n of flow.nodes.value) {
    const hit = wantedIds.has(n.id);
    n.selected = hit;
    if (hit) matchedIds.push(n.id);
  }
  if (matchedIds.length) {
    void flow.fitView({ nodes: matchedIds, padding: 0.2, maxZoom: 0.95, duration: 260 });
  }
  ElMessage.info(`已聚焦 ${beat.value.shotId} 关联的 ${Math.max(0, matchedIds.length - 1)} 个上游 02A 资产`);
}

async function savePatch() {
  if (!beat.value.projectId || !beat.value.shotId) return;
  busy.value = true;
  try {
    const patch = { ...form };
    await c2dPost("patchShot", {
      projectId: beat.value.projectId,
      shotId: beat.value.shotId,
      patch,
    });
    localPatch.value = { ...localPatch.value, ...patch };
    ElMessage.success(`分镜 ${beat.value.shotId} 已更新并向下游传播脏标记`);
    editVisible.value = false;
    emitC2dRefresh(beat.value.projectId);
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : "保存分镜失败");
  } finally {
    busy.value = false;
  }
}

nodeTools.register({
  name: "patchBeat",
  description: "局部修改此 02B/03 分镜节点的景别、运镜、机位Yaw角、时长、L-cut 手柄或 L1-L4 控制级",
  parameters: z.strictObject({
    shotSize: z.string().optional(),
    cameraMotion: z.string().optional(),
    controlLevel: z.enum(["L1", "L2", "L3", "L4"]).optional(),
    cameraYawDeg: z.number().min(-360).max(360).optional(),
    durationSec: z.number().optional(),
    audioHandleSec: z.number().optional(),
    goal: z.string().optional(),
  }),
  async execute(patch) {
    if (!beat.value.projectId || !beat.value.shotId) throw new Error("缺少分镜上下文");
    const res = await c2dPost("patchShot", {
      projectId: beat.value.projectId,
      shotId: beat.value.shotId,
      patch,
    });
    localPatch.value = { ...localPatch.value, ...patch };
    emitC2dRefresh(beat.value.projectId);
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

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.c2dBeatCard {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  word-break: break-word;
  display: flex;
  flex-direction: column;
  gap: 7px;

  .badgeRow {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .draftMedia {
    width: 100%;
    max-height: 140px;
    object-fit: cover;
    border-radius: 6px;
    background: #0f172a;
  }

  .goalText {
    font-size: 12px;
    line-height: 1.45;
    color: var(--el-text-color-regular);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .footerRow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;

    .metaText {
      font-size: 11px;
      color: var(--el-text-color-secondary);
    }

    .footerBtns {
      display: flex;
      gap: 4px;
      align-items: center;

      :deep(.el-button + .el-button) {
        margin-left: 0;
      }
    }
  }
}

.formGrid {
  display: grid;
  grid-template-columns: 165px 1fr;
  gap: 10px;
  align-items: center;
  font-size: 13px;
}
</style>
