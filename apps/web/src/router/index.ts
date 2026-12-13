import { defineComponent } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import { useHelloStore } from "@/stores/hello";
import { useWorkspaceStore } from "@/stores/workspace";

const shellSlot = defineComponent({ render: () => null });

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: "/hello",
      beforeEnter: async () => await useHelloStore().load() ? { path: "/home", replace: true } : true,
      component: () => import("@/pages/hello/index.vue"),
    },
    {
      path: "/canvas",
      redirect: "/workspace",
    },
    {
      path: "/",
      component: () => import("@/pages/shell/index.vue"),
      children: [
        {
          path: "",
          redirect: "/hello",
        },
        {
          path: "home",
          component: shellSlot,
        },
        {
          path: "workspace",
          beforeEnter: () => !useWorkspaceStore().project ? { path: "/home", replace: true } : true,
          component: shellSlot,
        },
      ],
    },
    {
      path: "/:pathMatch(.*)*",
      redirect: "/",
    },
  ],
});
export default router;
