import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const keyframe = z.object({ t: z.number(), position: vec3, target: vec3, fov: z.number(), roll: z.number() });

// Read-only: which segments a fix touches, what it costs and which steps call an LLM. Plans the Stage 03 apply without
// writing. reshoot / swap / reedit work with the segment alone (callId); previs / camera / replan need the shot.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  shotId: z.string().min(1).max(128).optional(),
  callId: z.string().min(1).max(128).optional(),
  mode: z.enum(["previs", "camera", "replan", "reshoot", "swap", "reedit"]),
  takeId: z.string().max(256).optional(),
  category: z.enum(["camera", "people", "quality", "edit"]).optional(),
  keyframes: z.array(keyframe).max(60).optional(),
  interpolation: z.enum(["monotone_cubic", "linear"]).optional(),
  clear: z.boolean().optional(),
  note: z.string().max(500).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/fixImpact", { method: "POST", body: req.body, timeoutMs: 120000 });
});
