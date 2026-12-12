function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function cleanText(value, maxLength) {
  return String(value || "").trim().slice(0, maxLength);
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

async function ensureRegistrationsTable(database) {
  if (!database) return;
  try {
    await database.prepare(
      `CREATE TABLE IF NOT EXISTS emba_registrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id TEXT,
        event_title TEXT,
        name TEXT,
        title TEXT,
        email TEXT,
        company TEXT,
        cohort_goal TEXT,
        emailed INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
    ).run();
  } catch {
    // Table may already exist
  }
}

async function saveClubExpression({ env, eventId, eventTitle, name, title, email, company, strategicChallenge, contribution }) {
  if (!env.MAPKAI_DB) {
    return json({
      ok: false,
      saved: false,
      demo: true,
      code: "SERVICE_NOT_CONFIGURED",
      error: "The application service is not configured; this prototype cannot save submissions yet.",
    }, 503);
  }

  const cohortGoal = `Strategic challenge:\n${strategicChallenge}\n\nContribution:\n${contribution}`;
  let insertResult;
  try {
    await ensureRegistrationsTable(env.MAPKAI_DB);
    insertResult = await env.MAPKAI_DB.prepare(
      `INSERT INTO emba_registrations (event_id, event_title, name, title, email, company, cohort_goal, emailed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).bind(
      eventId,
      eventTitle,
      name,
      title,
      email,
      company,
      cohortGoal,
      new Date().toISOString()
    ).run();
    if (insertResult?.success === false) throw new Error("The database did not confirm the insert.");
  } catch (dbErr) {
    console.error("Club application persistence error:", dbErr);
    return json({
      ok: false,
      saved: false,
      code: "SAVE_FAILED",
      error: "The application could not be saved. No receipt was confirmed.",
    }, 503);
  }

  const resendApiKey = env.RESEND_API_KEY || (typeof process !== "undefined" ? process?.env?.RESEND_API_KEY : "");
  let notification = { status: "not_configured" };
  if (resendApiKey) {
    const emailFrom = env.EMAIL_FROM || (typeof process !== "undefined" ? process?.env?.EMAIL_FROM : "") || "MapKAI Executive Academy <admissions@turnpo.com>";
    const adminEmail = env.ADMIN_EMAIL || (typeof process !== "undefined" ? process?.env?.ADMIN_EMAIL : "");
    const safeName = escapeHtml(name);
    const safeTitle = escapeHtml(title);
    const safeCompany = escapeHtml(company);
    const safeEmail = escapeHtml(email);
    const safeChallenge = escapeHtml(strategicChallenge).replace(/\n/g, "<br>");
    const safeContribution = escapeHtml(contribution).replace(/\n/g, "<br>");
    const recipients = adminEmail ? [email, adminEmail] : [email];

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: emailFrom,
          to: recipients,
          subject: `Expression of interest received · fd. The Club`,
          html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#1b1a18;background:#f3eee5"><h1 style="font-family:Georgia,serif">fd. The Club</h1><p>This confirms that an expression of interest was saved. It is not an invitation or confirmation of membership.</p><p><strong>Name:</strong> ${safeName}<br><strong>Job title:</strong> ${safeTitle}<br><strong>Organisation:</strong> ${safeCompany}<br><strong>Work email:</strong> ${safeEmail}</p><p><strong>Strategic challenge:</strong><br>${safeChallenge}</p><p><strong>Contribution:</strong><br>${safeContribution}</p><p style="font-size:12px;color:#615d56">A-Team United concept prototype</p></div>`,
        }),
      });
      if (response.ok) {
        notification = { status: "sent" };
        const savedId = Number(insertResult?.meta?.last_row_id);
        if (Number.isSafeInteger(savedId) && savedId > 0) {
          try {
            await env.MAPKAI_DB.prepare("UPDATE emba_registrations SET emailed = 1 WHERE id = ?").bind(savedId).run();
          } catch (updateErr) {
            console.error("Club notification tracking update error:", updateErr);
          }
        }
      } else {
        notification = { status: "failed" };
        console.error("Club notification provider response:", await response.text());
      }
    } catch (emailErr) {
      notification = { status: "failed" };
      console.error("Club notification send failed:", emailErr);
    }
  }

  return json({
    ok: true,
    saved: true,
    eventId,
    notification,
    message: "Expression of interest saved.",
  });
}

export async function onRequestPost({ request, env = {} }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body." }, 400);
  }

  // Academy sessions are examples. Old clients cannot submit a real booking.
  if (body?.eventId !== "flagship-the-club") {
    return json({
      ok: false, saved: false, emailed: false, demo: true, code: "DEMO_ONLY",
      error: "This classroom demo does not accept registrations. No seat was reserved or email sent.",
    }, 410);
  }
  const eventId = body.eventId;
  const eventTitle = cleanText(body.eventTitle, 240);
  const name = cleanText(body.name, 120);
  const title = cleanText(body.title, 120);
  const email = cleanText(body.email, 180).toLowerCase();
  const company = cleanText(body.company, 180);

  if (!email || !isValidEmail(email)) {
    return json({ ok: false, error: "A valid corporate email is required." }, 400);
  }
  if (!name) {
    return json({ ok: false, error: "Full name is required." }, 400);
  }

  const strategicChallenge = cleanText(body.strategicChallenge, 1200);
  const contribution = cleanText(body.contribution, 1200);
  if (!title || !company || !strategicChallenge || !contribution) {
    return json({ ok: false, saved: false, error: "Job title, organisation, strategic challenge and contribution are required." }, 400);
  }
  return saveClubExpression({
    env,
    eventId,
    eventTitle: eventTitle || "fd. The Club · Expression of Interest",
    name,
    title,
    email,
    company,
    strategicChallenge,
    contribution,
  });
}

export function onRequestGet() {
  return json({ error: "Method not allowed. Use POST to register." }, 405);
}
