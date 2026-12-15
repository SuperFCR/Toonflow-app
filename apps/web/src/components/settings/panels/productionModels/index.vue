<template>
  <section class="productionModels">
    <div class="scopeBar">
      <el-select v-model="projectId" :emptyValues="[null, undefined]" filterable aria-label="查看项目" class="projectSelect">
        <el-option label="新项目默认配置" value="" />
        <el-option v-for="project in projects" :key="project.projectId" :value="project.projectId" :label="project.title" />
      </el-select>
      <el-button :loading="loading" @click="refresh++">刷新</el-button>
      <el-tag v-if="data?.archive" type="info" effect="plain">只读存档</el-tag>
    </div>
    <p class="hint">此处只展示短片制作使用的模型。聊天框的模型选择只影响对话。</p>
    <el-alert v-if="error" type="error" :closable="false" :title="error" />
    <template v-else-if="data">
      <el-alert v-if="billingErrors" type="warning" :closable="false"
        :title="t`图片生成有 ${billingErrors} 笔 HTTP 402 记录，请检查对应 API 的计费额度。`" />
      <el-tabs v-model="tab">
        <el-tab-pane label="当前配置" name="plan" />
        <el-tab-pane v-if="projectId" label="实际调用与计费" name="usage" />
      </el-tabs>
      <p v-if="tab === 'usage'" class="hint">按项目累计去重账单记录，含历史模型和失败尝试。用量折算和预估金额不代表实际扣款。</p>
      <section v-for="group in groups" :key="group.id" class="category">
        <h3>{{ group.title }}</h3>
        <template v-if="tab === 'plan'">
          <div v-for="row in planFor(group)" :key="row.role" class="modelRow">
            <span class="role">{{ roles[row.role] }}</span>
            <div class="model">
              <strong>{{ modelName(row) }}</strong>
              <small>{{ row.provider }}</small>
              <small v-if="!row.model && recordedModel(row.role)">本项目记录过 {{ recordedModel(row.role) }}</small>
            </div>
            <span class="mode">{{ modes[row.mode] }}</span>
          </div>
          <p v-if="group.id === 'audio'" class="hint">环境声和配乐可能使用素材库或本地合成，实际来源见调用记录。</p>
          <p v-if="group.id === 'image' && data.imageAlternative" class="hint">
            其他已适配通道 · {{ data.imageAlternative.provider }} / {{ data.imageAlternative.model }}（未选用）
          </p>
          <p v-if="group.id === 'mv'" class="hint">仅音乐项目使用。带时间戳的歌词可直接解析，已有分析结果可复用。</p>
        </template>
        <template v-else>
          <div v-for="(row, i) in usageFor(group)" :key="i" class="modelRow">
            <div class="role">{{ roles[row.role] }}<small>{{ modes[row.mode] }}</small></div>
            <div class="model">
              <strong>{{ modelName(row) }}</strong>
              <small>{{ row.provider }} · {{ row.count }} 笔 <b v-if="row.failed">失败 {{ row.failed }} 笔</b></small>
            </div>
            <div class="amount">
              <span v-if="row.reported != null">{{ row.mode === "subscription" ? "用量折算" : "上报" }} {{ formatUsdAmount(row.reported) }}</span>
              <span v-if="row.estimated != null">预估 {{ formatUsdAmount(row.estimated) }}</span>
              <span v-if="row.unknown">金额未知 {{ row.unknown }} 笔</span>
              <b v-if="row.billingErrors">HTTP 402 × {{ row.billingErrors }}</b>
            </div>
          </div>
          <div v-if="group.id === 'mv' && data.mir" class="hint">
            <p>{{ mirDescription(data.mir) }}</p>
            <p v-if="data.mir.costUsd != null">音乐分析记录费用 {{ formatUsdAmount(data.mir.costUsd) }}</p>
          </div>
          <p v-else-if="!usageFor(group).length" class="hint">该项目暂无调用记录</p>
        </template>
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { useRoute } from "vue-router";
import { t, translate } from "@code2verse/i18n/vue";
import { formatUsdAmount } from "@code2verse/node-shared/c2dCost";
import { useStudioRunStore } from "@/stores/studioRun";
import http from "@/lib/http";

type Model = { role: string; model: string | null; provider: string | null; mode: string };
type Usage = Model & {
  count: number; failed: number; billingErrors: number; unknown: number;
  reported: number | null; estimated: number | null;
};
type Mir = { stemCached?: boolean; lyricsSource?: string; asrCached?: boolean; costUsd?: number };
type Overview = { plan: Model[]; usage: Usage[]; archive: boolean; mir?: Mir; imageAlternative?: Model };
type Group = { id: string; title: string; roles: string[] };

const props = defineProps<{ visible: boolean }>();
const run = useStudioRunStore();
const route = useRoute();
const projects = ref<{ projectId: string; title: string }[]>([]);
const projectId = ref("");
const tab = ref("plan");
const data = shallowRef<Overview>();
const refresh = ref(0);
const error = ref("");
const loading = ref(false);
const groups = computed<Group[]>(() => [
  { id: "execution", title: translate("执行与核验"), roles: ["director", "writer", "storyboard", "review", "probe", "other"] },
  { id: "video", title: translate("视频生成"), roles: ["video"] },
  { id: "audio", title: translate("音频生成"), roles: ["voice", "sound"] },
  { id: "image", title: translate("图片生成"), roles: ["image"] },
  { id: "mv", title: translate("MV 音乐提取"), roles: ["stems", "beat", "lyrics"] },
]);
const roles = computed<Record<string, string>>(() => ({
  director: translate("总导演"), writer: translate("剧本扩写"), storyboard: translate("分镜设计"),
  review: translate("核验"), probe: translate("工具自检"), other: translate("其他执行"),
  video: translate("视频生成模型"), voice: translate("角色声线"), sound: translate("环境声与配乐"),
  image: translate("图像模型"), stems: translate("人声分离"), beat: translate("节拍分析"), lyrics: translate("歌词对齐"),
}));
const modes = computed<Record<string, string>>(() => ({
  subscription: translate("订阅额度"), cli: translate("命令行 · 计费待核实"),
  api: translate("API 按量"), local: translate("本地处理"), auto: translate("自动选择"),
  offline: translate("离线回放"), unknown: translate("未记录"),
}));
const billingErrors = computed(() => data.value?.usage.reduce((sum, row) => sum + (row.role === "image" ? row.billingErrors : 0), 0));
const planFor = (group: Group) => data.value!.plan.filter(row => group.roles.includes(row.role));
const usageFor = (group: Group) => data.value!.usage.filter(row => group.roles.includes(row.role));

function recordedModel(role: string) {
  return data.value?.usage.find(row => row.role === role && row.model && row.model !== "unknown")?.model;
}

function modelName(row: Model) {
  if (row.model && row.model !== "unknown") return row.model;
  return tab.value === "plan" ? translate("使用服务默认模型") : translate("未记录模型名");
}

function mirDescription(mir: Mir) {
  const stem = mir.stemCached ? translate("复用分轨缓存") : translate("分轨结果已保存");
  if (mir.lyricsSource === "timestamped_lyrics_file") return t`${stem} · 使用带时间戳的歌词`;
  const asr = mir.lyricsSource || translate("未记录");
  return mir.asrCached ? t`${stem} · 复用识别缓存（${asr}）` : `${stem} · ${asr}`;
}

watch(() => props.visible, async (open, _, cleanup) => {
  if (!open) return;
  projectId.value = route.path === "/workspace" ? run.activeProjectId : "";
  tab.value = "plan";
  const controller = new AbortController();
  cleanup(() => controller.abort());
  try {
    const res = await http<{ projects: typeof projects.value }>({ method: "GET", url: "api/c2d/projects", signal: controller.signal });
    projects.value = res.projects;
  } catch (err) {
    if (!controller.signal.aborted) error.value = (err as Error).message;
  }
}, { immediate: true });

watch([() => props.visible, projectId, refresh], async ([open, id], old, cleanup) => {
  if (!open) return;
  if (!id) tab.value = "plan";
  if (old[1] !== id || !old[0]) data.value = undefined;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  loading.value = true;
  error.value = "";
  try {
    data.value = await http<Overview>({ method: "GET", url: "api/c2d/productionModels", params: { projectId: id || undefined }, signal: controller.signal });
  } catch (err) {
    if (!controller.signal.aborted) error.value = (err as Error).message;
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}, { immediate: true });
</script>

<style scoped lang="scss">
.productionModels {
  font-size: 13px;
  color: var(--el-text-color-primary);
  .scopeBar { display: flex; align-items: center; gap: 8px; }
  .projectSelect { width: min(310px, 65%); }
  .hint { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.65; margin: 8px 0; }
  .category {
    margin-bottom: 20px;
    h3 { font-size: 14px; margin: 0 0 5px; }
    .modelRow {
      display: grid;
      grid-template-columns: minmax(88px, 1fr) minmax(126px, 2.5fr) minmax(90px, 1.1fr);
      align-items: center;
      gap: 10px;
      padding: 9px 0;
      border-bottom: 1px solid var(--el-border-color-lighter);
      overflow-wrap: anywhere;
      .role { color: var(--el-text-color-regular); }
      .model strong { font-weight: 500; }
      small { display: block; margin-top: 3px; font-size: 12px; color: var(--el-text-color-secondary); }
      .mode { color: var(--el-text-color-regular); text-align: end; }
      .amount { display: grid; text-align: end; gap: 2px; font-size: 12px; font-variant-numeric: tabular-nums; }
      b { color: var(--el-color-danger); font-size: 12px; font-weight: 500; }
    }
  }
  @media (max-width: 530px) {
    .category .modelRow {
      grid-template-columns: 1fr 1.3fr;
      .mode, .amount { grid-column: 1 / -1; text-align: start; }
    }
  }
}
</style>
