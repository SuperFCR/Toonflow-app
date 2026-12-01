<template>
  <nodeSkeleton v-bind="nodeProps" :previewReady="true">
    <div class="c2dBeatCard nodrag nopan nowheel" @pointerdown.stop @dblclick.stop>
      <div class="badgeRow">
        <el-tag size="small" type="primary">{{ beat.shotSize }} · {{ beat.cameraMotion }}</el-tag>
        <el-tag size="small" type="info">{{ beat.controlLevel || "L2" }}</el-tag>
        <el-tag v-if="(beat.audioHandleSec ?? 0) > 0" size="small" type="success">
          L-cut +{{ beat.audioHandleSec }}s
        </el-tag>
        <el-tag v-if="beat.onerTag" size="small" type="warning">🔗 {{ beat.onerTag }}</el-tag>
        <el-tag v-if="beat.masterAudioSync" size="small" type="danger">🎵 母带锁拍</el-tag>
      </div>

      <video v-if="beat.draftMediaUrl && beat.draftMediaUrl.includes('.mp4')" :src="beat.draftMediaUrl" controls preload="metadata" class="draftMedia" />
      <img v-else-if="beat.draftMediaUrl" :src="beat.draftMediaUrl" class="draftMedia" />

      <div class="goalText">{{ beat.goal || "分镜叙事意图" }}</div>

      <div class="footerRow">
        <span class="metaText">{{ beat.sceneId }} · {{ beat.durationSec }}s</span>
        <el-button size="small" type="primary" plain @click.stop="openEdit">微调分镜 / 控制级</el-button>
      </div>
    </div>
  </nodeSkeleton>

  <el-dialog v-model="editVisible" :title="`微调 02B/03 分镜 · ${beat.shotId}`" width="480px" appendToBody>
    <div class="formGrid">
      <label>景别 (shotSize)</label>
      <el-select v-model="form.shotSize">
        <el-option v-for="s in ['ECU', 'CU', 'MCU', 'MS', 'MLS', 'WS', 'EWS']" :key="s" :label="s" :value="s" />
      </el-select>
      <label>运镜 (cameraMotion)</label>
      <el-input v-model="form.cameraMotion" />
      <label>控制级 (L1–L4)</label>
      <el-select v-model="form.controlLevel">
        <el-option v-for="lv in ['L1', 'L2', 'L3', 'L4']" :key="lv" :label="lv" :value="lv" />
      </el-select>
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
import { computed, reactive, ref, watch } from "vue";
import { IconCamera } from "@tabler/icons-vue";
import { ElButton, ElDialog, ElInput, ElInputNumber, ElMessage, ElOption, ElSelect, ElTag } from "element-plus";
import { nodeSkeleton, nodeTools, useNode, z, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { c2dPost, emitC2dRefresh } from "@toonflow/node-shared/c2dClient";

type BeatData = {
  projectId?: string;
  shotId?: string;
  sceneId?: string;
  goal?: string;
  shotSize?: string;
  cameraMotion?: string;
  durationSec?: number;
  audioHandleSec?: number;
  controlLevel?: string;
  onerTag?: string;
  masterAudioSync?: boolean;
  draftMediaUrl?: string | null;
};

defineOptions({
  inheritAttrs: false,
  icon: IconCamera,
  handles: [
    { id: "assetIn", type: "target", dataType: "*", label: "02A 资产引用" },
    { id: "beatOut", type: "source", dataType: "*", label: "04 视频调用输入" },
  ] satisfies NodeHandle[],
});

const { node, nodeProps } = useNode({ label: "02B 分镜卡" });
const localPatch = ref<Partial<BeatData>>({});
watch(() => (node.data as { c2d?: BeatData }).c2d, () => {
  localPatch.value = {};
});
const beat = computed<BeatData>(() => ({ ...((node.data as { c2d?: BeatData }).c2d ?? {}), ...localPatch.value }));

const editVisible = ref(false);
const busy = ref(false);
const form = reactive({
  shotSize: "MS",
  cameraMotion: "static",
  controlLevel: "L2",
  durationSec: 4.0,
  audioHandleSec: 0.0,
  goal: "",
});

function openEdit() {
  form.shotSize = beat.value.shotSize || "MS";
  form.cameraMotion = beat.value.cameraMotion || "static";
  form.controlLevel = beat.value.controlLevel || "L2";
  form.durationSec = beat.value.durationSec ?? 4.0;
  form.audioHandleSec = beat.value.audioHandleSec ?? 0.0;
  form.goal = beat.value.goal || "";
  editVisible.value = true;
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
  description: "局部修改此 02B/03 分镜节点的景别、时长、L-cut 手柄或 L1-L4 控制级",
  parameters: z.strictObject({
    shotSize: z.string().optional(),
    cameraMotion: z.string().optional(),
    controlLevel: z.enum(["L1", "L2", "L3", "L4"]).optional(),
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
.c2dBeatCard {
  width: 310px;
  display: flex;
  flex-direction: column;
  gap: 8px;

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
    background: #1f2937;
  }

  .goalText {
    font-size: 12px;
    line-height: 1.5;
    color: var(--el-text-color-regular);
  }

  .footerRow {
    display: flex;
    align-items: center;
    justify-content: space-between;

    .metaText {
      font-size: 11px;
      color: var(--el-text-color-secondary);
    }
  }
}

.formGrid {
  display: grid;
  grid-template-columns: 150px 1fr;
  gap: 10px;
  align-items: center;
  font-size: 13px;
}
</style>
