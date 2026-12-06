import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const keyframe = z.object({ t: z.number(), position: vec3, target: vec3, fov: z.number(), roll: z.number() });

// Smooths the desk keyframes in Python and returns cameras, cutaways and checks; writes nothing.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  shotId: z.string().min(1).max(128),
  keyframes: z.array(keyframe).min(1).max(60),
  interpolation: z.enum(["monotone_cubic", "linear"]),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/previsDeskPreview", { method: "POST", body: req.body });
});
