import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.get("/", validateFields({
  projectId: z.string().max(128).optional(),
  after: z.string().max(32).optional(),
}, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  res.set("Cache-Control", "no-store");
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
  const after = typeof req.query.after === "string" ? req.query.after : undefined;
  return u.c2d.forwardJson(res, "/api/c2d/runSummary", {
    query: { projectId, after },
  });
});
