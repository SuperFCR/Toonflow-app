import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

export default router.get("/", validateFields({
  projectId: z.string().min(1).max(128).optional(),
}, "query"), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.viewerDetails(res, "productionModels", req.query.projectId as string | undefined);
});
