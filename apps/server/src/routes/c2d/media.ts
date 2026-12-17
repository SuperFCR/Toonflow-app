import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.get("/", validateFields({
  projectId: z.string().min(1).max(128),
  path: z.string().min(1).max(512),
  v: z.string().max(64).optional(),
  download: z.enum(["0", "1", "true", "false"]).optional(),
}, "query"), (req, res) => {
  u.mcpControl.assertOptionalAppOrigin(req);
  const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
  const path = typeof req.query.path === "string" ? req.query.path : undefined;
  const v = typeof req.query.v === "string" ? req.query.v : undefined;
  const download = typeof req.query.download === "string" ? req.query.download : undefined;
  u.c2d.forwardMediaStream(req, res, { projectId, path, v, download });
});
