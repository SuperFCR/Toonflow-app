import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const keyframe = z.object({ t: z.number(), position: vec3, target: vec3, fov: z.number(), roll: z.number() });

// Starts the free, LLM-free previs redo job; the sidecar recomputes the impact first, hence the longer timeout.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  shotId: z.string().min(1).max(128),
  action: z.enum(["save", "clear"]),
  keyframes: z.array(keyframe).max(60).optional(),
  interpolation: z.enum(["monotone_cubic", "linear"]).optional(),
  patchFileSha: z.string().min(1).max(128),
  impactToken: z.string().min(1).max(128),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/previsApply", { method: "POST", body: req.body, timeoutMs: 120000 });
});
