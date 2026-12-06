import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7 A1: the script card saves the script (free: writes the project source text only, runs nothing); re-running from 01
// then goes through the run dialog like every other run.
export default router.post("/", validateFields({
  projectId: z.string().min(1).max(128),
  scriptText: z.string().min(1).max(200000),
  title: z.string().max(120).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/saveScript", { method: "POST", body: req.body });
});
