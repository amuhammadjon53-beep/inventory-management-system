// Sends emails. No extra package needed.
//
// - If RESEND_API_KEY is set, emails are sent with Resend (https://resend.com, free plan available).
//   Also set EMAIL_FROM, e.g. "StockWise <no-reply@yourdomain.com>".
// - Otherwise (development) the email is printed in the server terminal instead.
//
// The last 20 emails are kept in `outbox` so tests can read them.
const outbox = [];

async function sendEmail({ to, subject, text, html }) {
    outbox.push({ to, subject, text, html, at: new Date() });
    if (outbox.length > 20) outbox.shift();

    if (!process.env.RESEND_API_KEY) {
        if (process.env.NODE_ENV !== "test") {
            console.log("\n----- EMAIL (not sent: RESEND_API_KEY is not set) -----");
            console.log("To:      " + to);
            console.log("Subject: " + subject);
            console.log(text);
            console.log("-------------------------------------------------------\n");
        }
        return { sent: false };
    }

    const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            Authorization: "Bearer " + process.env.RESEND_API_KEY,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            from: process.env.EMAIL_FROM || "StockWise <onboarding@resend.dev>",
            to: [to],
            subject,
            text,
            html
        })
    });
    if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`Email provider error ${response.status}: ${detail.slice(0, 200)}`);
    }
    return { sent: true };
}

module.exports = { sendEmail, outbox };
