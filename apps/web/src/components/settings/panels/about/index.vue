<template>
  <div class="about">
    <div class="brand">
      <div class="brandMark"><img class="brandLogo" :src="logoUrl" alt="Code2Verse Studio Logo" /></div>
      <div class="brandInfo">
        <h3>Code2Verse Studio</h3>
        <div class="brandMeta">
          <span v-if="currentVersion">v{{ currentVersion }}</span>
        </div>
      </div>
    </div>

    <el-card class="infoCard" shadow="never">
      <div class="licenseInfo">
        <strong>开源许可说明</strong>
        <p>基于开源项目 Toonflow（MIT 许可）。</p>
      </div>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import logoUrl from "@code2verse/assets/logo.svg";

const currentVersion = import.meta.env.appVersion;
</script>

<style lang="scss" scoped>
.about {
  display: flex;
  flex-direction: column;
  gap: 12px;

  .brand {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 4px 0 12px;

    .brandMark {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 60px;
      height: 60px;
      border-radius: calc(var(--ui-radius) * 1.5);
      background: var(--el-fill-color-light);

      .brandLogo {
        width: 42px;
        height: 42px;
        object-fit: contain;

        .dark & {
          filter: invert(1);
        }
      }
    }

    .brandInfo {
      min-width: 0;

      h3 {
        margin: 0 0 8px;
        color: var(--el-text-color-primary);
        font-size: 20px;
        font-weight: 600;
      }

      .brandMeta {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        color: var(--el-text-color-secondary);
        font-size: 12px;
      }
    }
  }

  .infoCard {
    min-width: 0;
    border-radius: calc(var(--ui-radius) * 1);

    :deep(.el-card__body) {
      padding: 14px;
    }

    .licenseInfo {
      display: flex;
      flex-direction: column;
      gap: 6px;

      strong {
        color: var(--el-text-color-primary);
        font-size: 14px;
        font-weight: 600;
      }

      p {
        margin: 0;
        color: var(--el-text-color-secondary);
        font-size: 13px;
        line-height: 1.6;
      }
    }
  }
}
</style>
