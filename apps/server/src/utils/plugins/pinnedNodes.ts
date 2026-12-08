// C2D: 固定节点。这些节点是 C2D 修改过的内置副本（见 packages/nodes/trumanMap/C2D_FORK.md），
// 只能由我们自己的构建在启动时复制进数据目录（initializePlugins / c2d_studio_ctl.sh 直接复制文件，不经过这里）；
// 插件市场、本地或远程安装、强制安装都不能更新或覆盖它们，也不能卸载。
export const pinnedNodeNames: ReadonlySet<string> = new Set(["trumanMap"]);

export const pinnedNodeMessage = "场景布局板 TrumanMap 已固定为 C2D 修改版，不能通过插件市场或手动安装来更新、覆盖或卸载";

export function isPinnedNode(name: unknown): boolean {
  return typeof name === "string" && pinnedNodeNames.has(name);
}

/** 安装、更新或卸载节点前调用；固定节点直接拒绝（409）。 */
export function assertNodeNotPinned(name: unknown): void {
  if (isPinnedNode(name)) throw Object.assign(new Error(pinnedNodeMessage), { status: 409 });
}
