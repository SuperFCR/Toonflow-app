import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// Builds one shot's whitebox scene for the browser previs desk; large worlds take a while to sample.
export default router.get("/", validateFields({
  projectId: z.string().min(1).max(128),
  shotId: z.string().min(1).max(128),
}, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
  const shotId = typeof req.query.shotId === "string" ? req.query.shotId : undefined;
  return u.c2d.forwardJson(res, "/api/c2d/previsDesk", { query: { projectId, shotId }, timeoutMs: 120000 });
});
