<template>
  <section class="cameraKeyEditor" role="dialog" aria-label="镜头关键点" :style="{ '--cameraColor': color }" @keydown.stop @pointerdown.stop @wheel.stop>
    <header class="keyHeading">
      <i class="keyDiamond" :class="{ pinned: !!pose }" aria-hidden="true" />
      <strong :title="name">{{ name }} · 关键点 {{ time }}</strong>
      <el-button text circle size="small" :disabled="disabled" aria-label="删除关键点" title="删除关键点（Delete）" @click="emit('remove')"><icon-trash :size="15" /></el-button>
      <el-button text circle size="small" aria-label="关闭" title="关闭" @click="emit('close')"><icon-x :size="15" /></el-button>
    </header>
    <div class="keyRows">
      <label v-for="item in shownFields" :key="item.key" class="keyRow" :title="item.title">
        <span>{{ item.label }}</span>
        <el-slider :modelValue="clampSlider(item, values[item.key])" :min="item.min" :max="item.max" :step="1" :showTooltip="false" :disabled="disabled" :aria-label="item.title" @input="value => change(item.key, value, true)" @change="value => change(item.key, value, false)" />
        <el-input-number :modelValue="Math.round(values[item.key] * 10) / 10" :min="item.limit[0]" :max="item.limit[1]" :step="item.step" :precision="item.key === 'focal' ? 0 : 1" :controls="false" size="small" :disabled="disabled" :aria-label="item.title" @change="value => change(item.key, value, false)" />
        <span v-if="item.turns" class="turnButtons">
          <el-button text size="small" :disabled="disabled" :title="`${item.label}反向一整圈`" @click="change(item.key, values[item.key] - 360, false)"><icon-rotate :size="13" /></el-button>
          <el-button text size="small" :disabled="disabled" :title="`${item.label}再转一整圈`" @click="change(item.key, values[item.key] + 360, false)"><icon-rotate-clockwise :size="13" /></el-button>
        </span>
        <i v-else />
      </label>
      <!-- C2D: 机位位置和看向点始终可见可改（世界坐标，米）；未固定时修改位置会自动切为固定机位关键点。 -->
      <template v-if="displayPose">
        <div v-for="row in poseFields" :key="row.key" class="poseRow" role="group" :aria-label="row.label" :title="row.title">
          <span>{{ row.label }}</span>
          <el-input-number v-for="axis in axes" :key="axis" :modelValue="Math.round(displayPose[row.key][axis] * 100) / 100" :min="-10000" :max="10000" :step="0.1" :precision="2" :controls="false" size="small" :disabled="disabled" :aria-label="`${row.label} ${axis}`" :placeholder="axis" @change="value => changePose(row.key, axis, value)" />
          <i>m</i>
        </div>
      </template>
    </div>
    <footer class="keyFooter">
      <small v-if="!pose && displayPose" class="poseHint">改位置或按 0 进相机视角会自动固定机位</small>
      <el-button v-if="pose" text size="small" :disabled="disabled" title="变回按轨迹移动的普通镜头段：轨迹穿过各关键点的机位位置，开头看向第一个关键点的看向点、结尾看向最后一个的；中间关键点不再记机位位置和看向点，动作可能略有变化" @click="emit('unpin')"><icon-pin-filled :size="13" />取消固定机位</el-button>
      <el-button v-else text size="small" :disabled="disabled" title="固定机位：在这段镜头的开头、每个关键点和结尾记下此刻的机位位置和看向点（不算跟踪），之后在取景窗里移动机位只改选中的关键点。这些时刻的画面不变，中间的走法可能略有变化；轨迹和跟踪会去掉。可以撤销" @click="emit('pin')"><icon-pin :size="13" />固定机位</el-button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { ElButton, ElInputNumber, ElSlider } from "element-plus";
import { computed } from "vue";
import { IconPin, IconPinFilled, IconRotate, IconRotateClockwise, IconTrash, IconX } from "@tabler/icons-vue";
import type { ShotKeyValues } from "./cameraDocument";

type Key = keyof ShotKeyValues;
type Field = { key: Key; label: string; title: string; min: number; max: number; limit: [number, number]; step: number; turns?: boolean };
type Point = { x: number; y: number; z: number };
// C2D: pose只在固定机位的关键点上有；sampledPose在普通关键点上给出当前取样出的位置和看向，直接改数会自动转为固定机位。
const props = defineProps<{ name: string; color: string; time: string; values: ShotKeyValues; disabled?: boolean; pose?: { position: Point; target: Point }; sampledPose?: { position: Point; target: Point } }>();
const emit = defineEmits<{ update: [patch: Partial<ShotKeyValues> & { position?: Point; target?: Point }, live: boolean]; remove: []; close: []; pin: []; unpin: [] }>();
const displayPose = computed(() => props.pose ?? props.sampledPose);

// ACT: 滑块管常用范围，右边的数字框能填更大的角度；翻滚、俯仰一键整圈，翻跟头、转圈不用一点点拖。
const fields: Field[] = [
  { key: "focal", label: "焦段", title: "这一刻的焦段（毫米），小是广角、大是长焦；取景窗里滚轮也能调", min: 12, max: 200, limit: [12, 200], step: 1 },
  { key: "pan", label: "转向", title: "这一刻镜头相对原朝向向左右转多少度", min: -180, max: 180, limit: [-1440, 1440], step: 5, turns: true },
  { key: "tilt", label: "俯仰", title: "这一刻镜头抬头或低头多少度，超过90°就是翻跟头", min: -90, max: 90, limit: [-1440, 1440], step: 5, turns: true },
  { key: "roll", label: "翻滚", title: "这一刻画面绕镜头转多少度，360°就是整圈翻滚", min: -180, max: 180, limit: [-1440, 1440], step: 5, turns: true },
];
const shownFields = computed(() => props.pose ? fields.filter(item => item.key === "focal" || item.key === "roll") : fields);
const axes = ["x", "y", "z"] as const;
const poseFields = [
  { key: "position", label: "机位位置", title: "这一刻机位在场景里的位置（米）：x左右、y高度、z前后" },
  { key: "target", label: "看向", title: "这一刻镜头看向的点（米）：x左右、y高度、z前后；镜头朝向由它决定" },
] as const;
function changePose(key: "position" | "target", axis: "x" | "y" | "z", value: number | undefined | null) {
  const current = displayPose.value;
  if (!current || value === undefined || value === null || !Number.isFinite(value)) return;
  emit("update", { [key]: { ...current[key], [axis]: Math.min(10000, Math.max(-10000, value)) } }, false);
}
function clampSlider(item: Field, value: number) { return Math.min(item.max, Math.max(item.min, value)); }
function change(key: Key, value: number | number[] | undefined | null, live: boolean) {
  const next = Array.isArray(value) ? value[0] : value;
  const field = fields.find(item => item.key === key)!;
  if (next !== undefined && next !== null && Number.isFinite(next)) emit("update", { [key]: Math.min(field.limit[1], Math.max(field.limit[0], next)) }, live);
}
</script>

<style scoped lang="scss">
.cameraKeyEditor {
  position: absolute; z-index: 12; width: 320px; padding: 10px 12px 8px; border: 1px solid var(--el-border-color-lighter); border-radius: 12px;
  background: var(--el-bg-color-overlay); box-shadow: var(--el-box-shadow-light); color: var(--el-text-color-primary); font-size: 12px;
  .keyHeading { display: flex; align-items: center; gap: 6px; margin-bottom: 4px;
    strong { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
    .el-button + .el-button { margin-left: 0; }
  }
  .keyDiamond { width: 9px; height: 9px; flex-shrink: 0; transform: rotate(45deg); border-radius: 2px; background: var(--cameraColor);
    &.pinned { background: radial-gradient(circle, var(--el-bg-color-overlay) 0 1.5px, var(--cameraColor) 2px); }
  }
  .keyRows { display: grid; gap: 2px; }
  .keyRow { display: grid; grid-template-columns: 30px minmax(0, 1fr) 58px 48px; align-items: center; gap: 6px; min-height: 30px;
    > span:first-child { color: var(--el-text-color-regular); }
    .el-slider { --el-slider-height: 4px; --el-slider-button-size: 12px; --el-slider-main-bg-color: var(--cameraColor); height: 28px; margin-inline: 6px; }
    .el-input-number { width: 100%; }
    .turnButtons { display: flex; .el-button { width: 22px; padding: 0; margin: 0; } }
  }
  .poseRow { display: grid; grid-template-columns: 52px repeat(3, minmax(0, 1fr)) 10px; align-items: center; gap: 4px; min-height: 30px;
    > span:first-child { color: var(--el-text-color-regular); }
    > i { color: var(--el-text-color-secondary); font-style: normal; }
    .el-input-number { width: 100%; }
  }
  .keyFooter { display: flex; align-items: center; justify-content: flex-end; gap: 6px; margin-top: 4px; padding-top: 4px; border-top: 1px solid var(--el-border-color-lighter);
    .poseHint { margin-right: auto; color: var(--el-text-color-secondary); font-size: 11px; }
    .el-button { gap: 4px; }
  }
}
</style>
