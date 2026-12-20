const MAILPIT_URL = process.env.MAILPIT_URL || 'http://localhost:8025';

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function messageMatchesRecipient(msg, targetEmail) {
  const target = normalizeEmail(targetEmail);
  const recipients = Array.isArray(msg.To) ? msg.To : [];
  return recipients.some((r) => normalizeEmail(r?.Address) === target);
}

/**
 * Poll Mailpit `/api/v1/messages` + `/api/v1/message/:id` until a matching message arrives.
 */
export async function waitForEmail({
  to,
  subjectIncludes,
  textIncludes,
  afterTimestamp,
  timeoutMs = 25000,
  pollIntervalMs = 500,
}) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const listRes = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=50`);
    if (listRes.ok) {
      const payload = await listRes.json();
      const messages = Array.isArray(payload.messages) ? payload.messages : [];

      for (const summary of messages) {
        if (afterTimestamp && summary.Created) {
          const createdMs = Date.parse(summary.Created);
          if (Number.isFinite(createdMs) && createdMs < afterTimestamp - 2000) {
            continue;
          }
        }
        if (to && !messageMatchesRecipient(summary, to)) {
          continue;
        }
        if (
          subjectIncludes &&
          !String(summary.Subject || '')
            .toLowerCase()
            .includes(subjectIncludes.toLowerCase())
        ) {
          continue;
        }

        const detailRes = await fetch(`${MAILPIT_URL}/api/v1/message/${summary.ID}`);
        if (!detailRes.ok) continue;
        const detail = await detailRes.json();
        const text = String(detail.Text || '');
        const html = String(detail.HTML || '');
        const combined = `${text}\n${html}`;

        if (textIncludes && !combined.toLowerCase().includes(textIncludes.toLowerCase())) {
          continue;
        }

        return {
          id: detail.ID || summary.ID,
          subject: detail.Subject || summary.Subject || '',
          text,
          html,
          created: detail.Created || summary.Created,
          to: detail.To || summary.To || [],
        };
      }
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error(
    `Timed out waiting for Mailpit email (to=${to || '*'}, subjectIncludes=${subjectIncludes || '*'}, textIncludes=${textIncludes || '*'})`,
  );
}

/**
 * Extract the `/verify-email#token=...` link from a verification email.
 */
export function extractVerificationLink(message) {
  const body = `${message?.text || ''}\n${message?.html || ''}`;
  const match = body.match(/https?:\/\/[^\s"'<>]+\/verify-email(?:#|\?)token=[^\s"'<>]+/i);
  if (!match) {
    throw new Error(`Verification link not found in email "${message?.subject || ''}"`);
  }
  return match[0].replace(/&amp;/g, '&');
}
