import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7 C5: the revision records of a project (or one segment) with their compare media; read-only.
export default router.get("/", validateFields({
  projectId: z.string().min(1).max(128),
  callId: z.string().max(128).optional(),
}, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
  const callId = typeof req.query.callId === "string" ? req.query.callId : undefined;
  return u.c2d.forwardJson(res, "/api/c2d/revisions", { query: { projectId, callId } });
});
