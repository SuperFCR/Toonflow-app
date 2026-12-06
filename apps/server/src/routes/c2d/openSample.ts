import u from "@/utils";
import { Router } from "express";
import { z } from "zod";
import { validateFields } from "@/lib/middleware";

const router = Router();

// D7 C6: copies the bundled sample into a new local project (the original stays untouched); copying takes a while.
export default router.post("/", validateFields({
  sampleId: z.string().max(128).optional(),
}), async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  return u.c2d.forwardJson(res, "/api/c2d/openSample", { method: "POST", body: req.body, timeoutMs: 180000 });
});
