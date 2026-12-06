import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const keyframe = z.object({ t: z.number(), position: vec3, target: vec3, fov: z.number(), roll: z.number() });

// Starts the paid fix job (re-shoot and re-export); the sidecar refuses without executionMode "live" and confirmSpend true.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  shotId: z.string().min(1).max(128),
  mode: z.enum(["camera", "replan", "reshoot"]),
  impactToken: z.string().min(1).max(128),
  patchFileSha: z.string().max(128).optional(),
  keyframes: z.array(keyframe).max(60).optional(),
  interpolation: z.enum(["monotone_cubic", "linear"]).optional(),
  note: z.string().max(500).optional(),
  reason: z.string().max(2000).optional(),
  failureType: z.enum(["action", "character", "camera", "artifact", "other"]).optional(),
  executionMode: z.enum(["dry", "live"]),
  confirmSpend: z.boolean(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/fixRun", { method: "POST", body: req.body, timeoutMs: 120000 });
});
