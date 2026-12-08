import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// 「准备调机位」 on a Stage 03 V4 previs: starts the free, LLM-free snapshot job (stage03_v4_snapshot) that the camera
// edit needs once; the sidecar answers at once with the job, the work runs in the background.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/previsSnapshot", { method: "POST", body: req.body });
});
