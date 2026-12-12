import {
  createFounderAccessCookie,
  createPdcSessionCookie,
  ensurePdcTables,
  getPass,
  hasValidFounderAccessCookie,
  INVALID_PDC_LINK_MESSAGE,
  isFounderAccessCode,
  isPassUsable,
  json,
} from "./_shared.js";
import { pdcModes } from "./pdc-service.js";
import { checkFounderAttempts, isSameOrigin } from "../_shared/rate-limit.js";
import { readBoundedBody } from "../_shared/bounded-body.js";

export async function onRequest({ request, env = {} }) {
  if (!["GET", "POST"].includes(request.method)) return json({ ok: false, error: "Method not allowed." }, 405);

  const url = new URL(request.url);
  if (request.method === "GET" && url.searchParams.get("founderPreview") === "1") {
    const validFounderAccess = await hasValidFounderAccessCookie(request, env);
    return json({
      ok: true,
      valid: validFounderAccess,
      founder_preview: validFounderAccess,
      ...(validFounderAccess ? {} : { message: INVALID_PDC_LINK_MESSAGE }),
    });
  }
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);

  if (!isSameOrigin(request)) return json({ ok: false, valid: false, message: "Open MapKAI to verify an access code." }, 403);
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") || "")) {
    return json({ ok: false, valid: false, message: "Send the access code as JSON." }, 415);
  }
  let passCode;
  try {
    const body = JSON.parse(new TextDecoder().decode(await readBoundedBody(request, 4096)));
    passCode = typeof body?.pass === "string" ? body.pass.trim() : "";
    if (!passCode || passCode.length > 256) throw new Error("Invalid access code");
  } catch (error) {
    const status = error?.status === 413 ? 413 : 400;
    return json({ ok: false, valid: false, message: INVALID_PDC_LINK_MESSAGE }, status);
  }

  const limit = await checkFounderAttempts(env.MAPKAI_DB, request);
  if (limit.unavailable) return json({ ok: false, valid: false, message: "Sign-in is temporarily unavailable." }, 503);
  if (!limit.ok) {
    return json({ ok: false, valid: false, message: "Too many sign-in attempts. Please try again later." }, 429, { "Retry-After": String(limit.retryAfter) });
  }

  if (isFounderAccessCode(env, passCode)) {
    const founderCookie = await createFounderAccessCookie(env, request);
    if (!founderCookie) return json({ ok: false, valid: false, message: "Sign-in is temporarily unavailable." }, 503);
    return json(
      { ok: true, valid: true, founder_preview: true },
      200,
      { "Set-Cookie": founderCookie },
    );
  }

  await ensurePdcTables(env.MAPKAI_DB);
  const pass = passCode ? await getPass(env.MAPKAI_DB, passCode) : null;

  if (!isPassUsable(pass)) {
    if (pass?.expires_at && new Date(pass.expires_at).getTime() < Date.now() && pass.status !== "expired") {
      await env.MAPKAI_DB.prepare(
        `UPDATE pdc_access_passes SET status = 'expired' WHERE pass_code = ? AND status != 'used'`,
      ).bind(passCode).run();
    }
    return json({ ok: true, valid: false, message: INVALID_PDC_LINK_MESSAGE });
  }

  const allowedModes = pass.allowed_modes ? pass.allowed_modes.split(",").map((mode) => mode.trim()).filter(Boolean) : ["personal", "company"];
  const sessionCookie = await createPdcSessionCookie(env, request, pass.pass_code);
  if (!sessionCookie) {
    return json({ ok: false, valid: false, message: "PDC session is not configured." }, 500);
  }
  return json(
    {
      ok: true,
      valid: true,
      pass: {
        pdc_type: pass.pdc_type,
        allowed_modes: allowedModes,
        modes: allowedModes.map((modeId) => pdcModes[modeId]).filter(Boolean),
      },
    },
    200,
    { "Set-Cookie": sessionCookie },
  );
}
