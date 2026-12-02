import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

router.get("/", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  return u.c2d.forwardJson(res, "/api/c2d/mode");
});

router.post("/", validateFields({
  executionMode: z.enum(["dry", "live"]),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/mode", { method: "POST", body: req.body });
});

export default router;
